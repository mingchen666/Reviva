import { MEDIA_ERROR_CODES, MediaError } from '../core/MediaErrors.js'

export function isSpeechEventStream(response) {
  return /text\/event-stream/i.test(response.headers?.get('content-type') || '')
}

/** 读取真实 SSE 响应；录后流式与实时音频上传是两个独立维度。 */
export async function readSpeechStream(response, { format = 'transcription', onPartial, signal } = {}) {
  if (!response.body) throw new MediaError(MEDIA_ERROR_CODES.PROVIDER_RESPONSE_INVALID, '语音服务没有返回响应流')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const sentences = new Map()
  let buffer = '', text = '', eventName = '', eventData = []
  let last = {}, usage = {}, terminal = false, done = false
  let hasTextDeltas = false
  const invalid = message => new MediaError(MEDIA_ERROR_CODES.PROVIDER_RESPONSE_INVALID, message, { stage: 'stt', retryable: true })

  function dispatch() {
    if (!eventData.length) { eventName = ''; return }
    const data = eventData.join('\n')
    eventData = []
    if (data.trim() === '[DONE]') { terminal = done = true; eventName = ''; return }
    let payload
    try { payload = JSON.parse(data) } catch { throw invalid('语音服务返回了无效的流式消息') }
    if (eventName === 'error' || payload.type === 'error' || payload.error || (payload.code && !payload.output && !payload.choices)) {
      throw invalid(payload.error?.message || payload.message || String(payload.error || payload.code || '流式识别失败'))
    }
    const previous = text
    const type = payload.type || eventName
    last = payload
    usage = payload.usage || usage
    if (format === 'chat') {
      for (const choice of payload.choices || []) {
        if (typeof choice.delta?.content === 'string') text += choice.delta.content
        if (choice.finish_reason) terminal = true
      }
    } else if (format === 'dashscope') {
      const output = payload.output?.output || payload.output || {}
      usage = output.usage || usage
      for (const sentence of output.sentences || (output.sentence ? [output.sentence] : [])) {
        if (sentence.heartbeat) continue
        sentences.set(String(sentence.sentence_id ?? sentence.begin_time ?? 'current'), sentence)
      }
      if (typeof output.text === 'string') text = output.text
      else text = [...sentences.values()].map(sentence => sentence.text || '').join('')
    } else {
      if (/^(?:transcript|transcription)\.text\.delta$/.test(type)) {
        if (payload.delta) hasTextDeltas = true
        text += payload.delta || ''
      }
      else if (/^(?:transcript|transcription)\.text\.done$/.test(type)) { text = payload.text ?? text; terminal = done = true }
      else if (/^(?:transcript|transcription)\.text\.segment$/.test(type)) {
        sentences.set(String(payload.id ?? payload.segment_id ?? sentences.size), payload)
        if (!hasTextDeltas) text = [...sentences.values()].map(segment => segment.text || '').join('')
      } else if (typeof payload.text === 'string') text = payload.text
    }
    if (text.length > 2 * 1024 * 1024) throw invalid('语音识别文字超过处理上限')
    if (text !== previous) onPartial?.({ text })
    eventName = ''
  }

  function line(value) {
    if (!value) { dispatch(); return }
    if (value.startsWith(':')) return
    const colon = value.indexOf(':')
    const name = colon < 0 ? value : value.slice(0, colon)
    const content = colon < 0 ? '' : value.slice(colon + 1).replace(/^ /, '')
    if (name === 'data') eventData.push(content)
    else if (name === 'event') eventName = content
  }

  function consume(final = false) {
    let offset = 0
    for (let index = 0; index < buffer.length; index++) {
      const char = buffer[index]
      if (char !== '\r' && char !== '\n') continue
      if (char === '\r' && index === buffer.length - 1 && !final) break
      line(buffer.slice(offset, index))
      if (char === '\r' && buffer[index + 1] === '\n') index++
      offset = index + 1
      if (done) break
    }
    buffer = buffer.slice(offset)
    if (buffer.length > 1024 * 1024) throw invalid('语音服务返回了过大的流式消息')
    if (final && !done) { if (buffer) line(buffer); buffer = ''; dispatch() }
  }

  const abort = () => { reader.cancel(signal.reason).catch(() => {}) }
  signal?.addEventListener('abort', abort, { once: true })
  try {
    while (!done) {
      signal?.throwIfAborted()
      const chunk = await reader.read()
      signal?.throwIfAborted()
      buffer += decoder.decode(chunk.value, { stream: !chunk.done })
      consume(chunk.done)
      if (chunk.done) break
    }
    if (format !== 'dashscope' && !terminal) throw invalid('流式识别提前结束，可保留已识别文字后重试')
  } catch (error) {
    if (signal?.aborted) throw signal.reason
    if (error instanceof MediaError) throw error
    throw invalid('流式识别连接中断，可保留已识别文字后重试')
  } finally {
    signal?.removeEventListener('abort', abort)
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  if (format === 'chat') return { ...last, choices: [{ message: { content: text } }], usage }
  if (format === 'dashscope') return { ...last, output: { ...last.output, text, sentences: [...sentences.values()] }, usage }
  return { ...last, text, usage, language: last.language || last.languages?.[0]?.code || '', segments: sentences.size ? [...sentences.values()] : (last.segments || []) }
}
