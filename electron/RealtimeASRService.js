import WebSocket from 'ws'
import crypto from 'node:crypto'
import { getAliyunRealtimeProtocol, getSpeechInputMode } from '../src/utils/speechInputMode.js'

const sessions = new Map()

export function realtimeAsrEndpoint(config) {
  if (!config?.apiKey?.trim()) throw new Error('请先配置百炼 API Key')
  if (!/^[a-z0-9-]+$/i.test(config.workspaceId || '')) throw new Error('请先配置有效的百炼 Workspace ID')
  if (getSpeechInputMode('aliyun_bailian_asr', config.model) !== 'realtime') throw new Error('此模型尚未适配实时语音输入')
  const region = config.region || 'cn-beijing'
  if (!['cn-beijing', 'ap-southeast-1'].includes(region)) throw new Error('暂不支持该百炼地域')
  const protocol = getAliyunRealtimeProtocol(config.model)
  const base = `wss://${config.workspaceId}.${region}.maas.aliyuncs.com/api-ws/v1`
  return protocol === 'qwen' ? `${base}/realtime?model=${encodeURIComponent(config.model)}` : `${base}/inference`
}

export function createRealtimeASRSession(config, sender, { WebSocketClass = WebSocket, startTimeoutMs = 15000, finishTimeoutMs = 10000 } = {}) {
  const endpoint = realtimeAsrEndpoint(config)
  const protocol = getAliyunRealtimeProtocol(config.model)
  const taskId = crypto.randomUUID()
  const sessionId = config.sessionId
  const sentences = new Map()
  let fallbackSentence = 0
  let socket = null
  let ready = false
  let closed = false
  let completed = false
  let failure = null
  let startPromise = null
  let startResolve, startReject, finishResolve, finishReject
  let finishPromise = null
  let startTimer, finishTimer

  function text() { return [...sentences.values()].map(sentence => sentence.text).join('') }
  function emit(channel, data = {}) { if (!sender.isDestroyed()) sender.send(channel, { sessionId, taskId, ...data }) }
  function clearTimers() { clearTimeout(startTimer); clearTimeout(finishTimer) }
  function closeSocket() {
    closed = true
    clearTimers()
    if (!socket) return
    socket.removeAllListeners()
    // ws 可在握手期间异步产生关闭错误；此监听只负责吸收已取消连接的后续错误。
    socket.on('error', () => {})
    try { if (socket.readyState === WebSocketClass.OPEN) socket.close(); else socket.terminate() } catch { /* already closed */ }
  }
  function fail(error, notify = true) {
    if (closed) return
    failure = error instanceof Error ? error : new Error(String(error))
    if (notify) emit('realtimeASR:error', { message: failure.message })
    startReject?.(failure)
    finishReject?.(failure)
    startResolve = startReject = finishResolve = finishReject = null
    closeSocket()
  }
  function sendJson(payload) { socket.send(JSON.stringify(payload)) }
  function markReady() {
    if (closed || ready) return
    ready = true
    clearTimeout(startTimer)
    emit('realtimeASR:started')
    startResolve?.()
    startResolve = startReject = null
  }
  function partial(id, value, isFinal) {
    const key = String(id ?? `sentence-${fallbackSentence}`)
    const previous = sentences.get(key)
    if (previous?.final && !isFinal) return
    sentences.set(key, { text: String(value || ''), final: isFinal })
    if (id == null && isFinal) fallbackSentence++
    emit('realtimeASR:partial', { sentenceId: key, text: String(value || ''), fullText: text(), isFinal })
  }
  function complete() {
    if (closed) return
    if (!ready) { fail(new Error('实时服务在录音开始前结束了会话')); return }
    completed = true
    emit('realtimeASR:complete', { text: text() })
    finishResolve?.(text())
    finishResolve = finishReject = null
    closeSocket()
  }
  function onMessage(data, binary) {
    if (closed || binary) return
    let message
    try { message = JSON.parse(data.toString()) } catch { fail(new Error('实时语音服务返回了无效消息')); return }
    if (protocol === 'qwen') {
      if (message.type === 'session.updated') markReady()
      else if (message.type === 'conversation.item.input_audio_transcription.text') {
        partial(message.item_id, (message.text || '') + (message.stash || ''), false)
      } else if (message.type === 'conversation.item.input_audio_transcription.completed') {
        partial(message.item_id, message.transcript, true)
      } else if (message.type === 'session.finished') complete()
      else if (message.type === 'error' || message.type === 'conversation.item.input_audio_transcription.failed') {
        fail(new Error(message.error?.message || '百炼实时语音识别失败'))
      }
      return
    }
    if (message.header?.task_id && message.header.task_id !== taskId) return
    switch (message.header?.event) {
      case 'task-started': markReady(); break
      case 'result-generated': {
        const sentence = message.payload?.output?.sentence
        if (sentence && !sentence.heartbeat) partial(sentence.sentence_id ?? sentence.begin_time, sentence.text, sentence.sentence_end === true)
        break
      }
      case 'task-finished': complete(); break
      case 'task-failed': fail(new Error(message.header.error_message || '百炼实时语音识别失败')); break
    }
  }

  return {
    taskId, sessionId, sender,
    connect() {
      if (startPromise) return startPromise
      startPromise = new Promise((resolve, reject) => {
        startResolve = resolve
        startReject = reject
        startTimer = setTimeout(() => fail(new Error('连接实时语音服务超时，请检查网络与模型配置')), startTimeoutMs)
        try {
          socket = new WebSocketClass(endpoint, { headers: { Authorization: `Bearer ${config.apiKey}` }, handshakeTimeout: 10000 })
          socket.on('open', () => {
            if (closed) return
            try {
              const custom = config.customParams && typeof config.customParams === 'object' ? config.customParams : {}
              if (protocol === 'qwen') {
                const transcription = { ...(custom.input_audio_transcription || {}) }
                if (config.language && config.language !== 'auto') transcription.language = config.language
                sendJson({ event_id: crypto.randomUUID(), type: 'session.update', session: {
                  ...custom, input_audio_format: 'pcm', sample_rate: 16000,
                  input_audio_transcription: transcription,
                  turn_detection: custom.turn_detection || { type: 'server_vad', threshold: 0.2, silence_duration_ms: 800 },
                } })
              } else {
                sendJson({ header: { action: 'run-task', task_id: taskId, streaming: 'duplex' }, payload: {
                  task_group: 'audio', task: 'asr', function: 'recognition', model: config.model,
                  parameters: { ...custom, format: 'pcm', sample_rate: 16000,
                    ...((config.language && config.language !== 'auto') ? { language_hints: [config.language] } : {}),
                  }, input: {},
                } })
              }
            } catch (error) { fail(error) }
          })
          socket.on('message', onMessage)
          socket.on('error', error => fail(new Error(`实时语音连接失败：${error.message}`)))
          socket.on('close', () => {
            if (!closed) {
              emit('realtimeASR:closed')
              fail(new Error('实时语音连接意外断开，请检查网络后重试'))
            }
          })
        } catch (error) { fail(error) }
      })
      return startPromise
    },
    sendAudio(buffer) {
      if (closed || !ready) return
      try {
        if (socket.bufferedAmount > 8 * 1024 * 1024) throw new Error('网络发送过慢，实时语音已停止，请检查连接')
        if (protocol === 'qwen') sendJson({ type: 'input_audio_buffer.append', event_id: crypto.randomUUID(), audio: buffer.toString('base64') })
        else socket.send(buffer)
      } catch (error) { fail(error) }
    },
    finish() {
      if (failure) return Promise.reject(failure)
      if (completed) return Promise.resolve(text())
      if (finishPromise) return finishPromise
      if (closed || !ready) return Promise.reject(new Error('实时语音会话尚未就绪或已关闭'))
      finishPromise = new Promise((resolve, reject) => {
        finishResolve = resolve
        finishReject = reject
        finishTimer = setTimeout(() => fail(new Error('等待最后一句识别结果超时，可保留已识别文字')), finishTimeoutMs)
        try {
          if (protocol === 'qwen') sendJson({ type: 'session.finish', event_id: crypto.randomUUID() })
          else sendJson({ header: { action: 'finish-task', task_id: taskId, streaming: 'duplex' }, payload: { input: {} } })
        } catch (error) { fail(error) }
      })
      return finishPromise
    },
    destroy() { if (!closed) fail(new Error('实时语音已取消'), false) },
  }
}

export function registerRealtimeASRHandlers(ipcMain, dependencies = {}) {
  ipcMain.handle('realtimeASR:start', async (event, config) => {
    let session
    try {
      if (!config?.sessionId || typeof config.sessionId !== 'string' || config.sessionId.length > 100) throw new Error('无效的语音会话标识')
      const previous = sessions.get(event.sender)
      sessions.delete(event.sender)
      previous?.destroy()
      session = createRealtimeASRSession(config, event.sender, dependencies)
      sessions.set(event.sender, session)
      await session.connect()
      return { ok: true, taskId: session.taskId, sessionId: session.sessionId }
    } catch (error) {
      if (session && sessions.get(event.sender) === session) sessions.delete(event.sender)
      return { ok: false, error: error.message }
    }
  })
  ipcMain.on('realtimeASR:sendAudio', (event, payload) => {
    const session = sessions.get(event.sender)
    const bytes = payload?.arrayBuffer
    if (!session || session.sessionId !== payload?.sessionId || event.sender.isDestroyed()) return
    if (!bytes?.byteLength || bytes.byteLength > 1024 * 1024) return
    session.sendAudio(Buffer.from(bytes))
  })
  ipcMain.handle('realtimeASR:stop', async (event, sessionId) => {
    const session = sessions.get(event.sender)
    if (!session || session.sessionId !== sessionId) return { ok: false, error: '语音会话已失效' }
    try { return { ok: true, text: await session.finish() } }
    catch (error) { return { ok: false, error: error.message } }
    finally { if (sessions.get(event.sender) === session) sessions.delete(event.sender) }
  })
  ipcMain.handle('realtimeASR:cancel', async (event, sessionId) => {
    const session = sessions.get(event.sender)
    if (session?.sessionId === sessionId) { sessions.delete(event.sender); session.destroy() }
    return { ok: true }
  })
}

export function cleanupRealtimeASRForSender(sender) {
  sessions.get(sender)?.destroy()
  sessions.delete(sender)
}
