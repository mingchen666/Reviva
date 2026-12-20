import { getAliyunAsrModelCapability } from '../constants/aliyunAsrModels.js'

// 当前客户端实际实现的输入方式，不使用用户勾选的能力声明决定协议。
export function getSpeechInputMode(providerId, modelId) {
  if (!modelId) return 'unavailable'
  if (providerId === 'aliyun_bailian_asr') {
    const capability = getAliyunAsrModelCapability(modelId)
    if (capability?.inputModes.includes('realtime_stream')) return 'realtime'
    if (capability?.inputModes.includes('local_file')) return 'batch'
    return 'unavailable'
  }
  return ['local_asr', 'openai_whisper_compatible', 'siliconflow_asr'].includes(providerId) ? 'batch' : 'unavailable'
}

export function speechInputModeLabel(providerId, modelId, streaming = false) {
  const mode = getSpeechInputMode(providerId, modelId)
  return mode === 'realtime' ? '实时转写' : mode === 'batch' ? (streaming ? '录后流式出字' : '录完识别') : '仅文件链接 / 未适配麦克风'
}

export function getAliyunRealtimeProtocol(modelId) {
  return String(modelId).toLowerCase().startsWith('qwen3-asr-') ? 'qwen' : 'inference'
}

export function normalizeSpeechTransportCapabilities(providerId, modelId, capabilities = {}) {
  return {
    ...capabilities,
    realtime: getSpeechInputMode(providerId, modelId) === 'realtime',
    streaming: capabilities.streaming === true,
  }
}
