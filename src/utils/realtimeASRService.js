/** 会话事件独立订阅，清理时只移除本次监听。 */
export function createRealtimeSession(config, callbacks) {
  const api = window.electronAPI?.realtimeASR
  if (!api) throw new Error('实时语音识别需要桌面端环境')
  let disposed = false
  let ended = false
  let text = ''
  const off = []
  const belongs = data => !disposed && data?.sessionId === config.sessionId
  off.push(api.onPartial(data => {
    if (!belongs(data)) return
    text = data.fullText || ''
    callbacks.onPartial?.(data.text, text, data.isFinal)
  }))
  off.push(api.onComplete(data => {
    if (!belongs(data)) return
    ended = true
    text = data.text || text
    callbacks.onComplete?.(text)
  }))
  off.push(api.onError(data => {
    if (!belongs(data)) return
    ended = true
    callbacks.onError?.(new Error(data.message || '实时语音识别失败'))
  }))
  off.push(api.onClosed(data => {
    if (!belongs(data) || ended) return
    ended = true
    callbacks.onError?.(new Error('实时语音连接已断开，可保留已识别文字后重新录音'))
  }))
  return {
    async start() {
      const result = await api.start(config)
      if (disposed) return
      if (!result?.ok) throw new Error(result?.error || '无法建立实时语音连接')
    },
    sendAudio(bytes) { if (!disposed && !ended) api.sendAudio(bytes, config.sessionId) },
    async stop() {
      const result = await api.stop(config.sessionId)
      if (!result?.ok) throw new Error(result?.error || '实时语音识别未完成')
      ended = true
      return result.text ?? text
    },
    async cancel() {
      disposed = true
      await api.cancel(config.sessionId)
    },
    cleanup() {
      disposed = true
      for (const unsubscribe of off.splice(0)) if (typeof unsubscribe === 'function') unsubscribe()
    },
  }
}
