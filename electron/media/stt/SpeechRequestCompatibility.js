export const SPEECH_STREAM_FALLBACK_WARNING = '当前接口不支持流式返回，本次已改用普通识别。'

export function isSpeechStreamingUnsupported(status, payload = {}) {
  if (![400, 406, 422, 501].includes(status)) return false
  const error = payload?.error
  const parameter = String(error?.param || payload?.param || '').toLowerCase()
  const streamingParameters = ['stream', 'streaming', 'x-dashscope-sse']
  if (parameter && !streamingParameters.includes(parameter)) return false
  const detail = payload?.detail
  const message = [
    typeof payload === 'string' ? payload : '',
    typeof error === 'string' ? error : error?.message,
    error?.code, payload?.message, payload?.code,
    typeof detail === 'string' ? detail : detail ? JSON.stringify(detail) : '',
  ].filter(Boolean).join(' ')
  const namesStreaming = streamingParameters.includes(parameter)
    || /(?:^|[^\w-])streaming(?=$|[^\w-])|(?:^|[^\w-])sse(?=$|[^\w-])|x-dashscope-sse|流式|['"`]stream['"`]|(?:parameter|argument|field|option|header)\s*[:=]?\s*stream\b|^stream\s+(?:is\s+)?(?:not|unsupported|must)/i.test(message)
  const rejectsStreaming = /unsupported|not\s+(?:supported|implemented|available|allowed|permitted)|does(?:\s+not|n't)\s+support|(?:unknown|unrecognized|unexpected|extra)\s+(?:parameter|argument|field|option|header|input)s?|extra_forbidden|不支持|未实现|不允许/i.test(message)
    || /(?:stream(?:ing)?|流式)[^.!。\n]{0,40}(?:must|should|只能|必须)[^.!。\n]{0,16}(?:false|关闭)/i.test(message)
  return namesStreaming && rejectsStreaming
}

// 只对明确的流式能力拒绝回退一次；已开始读取的流异常由调用方原样处理。
export async function requestSpeechWithCompatibility({ streaming = false, send, signal }) {
  signal?.throwIfAborted()
  const result = await send(streaming)
  if (!streaming || !isSpeechStreamingUnsupported(result.response.status, result.payload)) {
    return { ...result, compatibilityWarnings: [] }
  }
  signal?.throwIfAborted()
  const fallback = await send(false)
  return { ...fallback, compatibilityWarnings: [SPEECH_STREAM_FALLBACK_WARNING] }
}
