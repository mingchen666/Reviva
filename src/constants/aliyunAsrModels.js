const MB = 1024 * 1024
const GB = 1024 * 1024 * 1024
const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

export const ALIYUN_ASR_PROTOCOLS = Object.freeze({
  ASYNC_FILE_URLS: 'async_file_urls',
  ASYNC_FILE_URL: 'async_file_url',
  QWEN_FLASH_CHAT: 'qwen_flash_chat',
  QWEN_AUDIO_FLASH: 'qwen_audio_flash',
  FUN_ASR_FLASH: 'fun_asr_flash',
  REALTIME_WSS: 'realtime_wss',
})

export const ALIYUN_ASR_MODEL_CAPABILITIES = Object.freeze([
  Object.freeze({
    id: 'qwen-audio-3.1-asr-flash',
    name: 'Qwen-Audio-3.1-ASR-Flash',
    description: '推荐 · 短音频转写，支持本地录音与录后流式出字',
    descriptionKey: 'knowledge.docs.media-models.recommended-short-audio-transcription-with-local-recor',
    recommended: true,
    preset: true,
    protocol: ALIYUN_ASR_PROTOCOLS.QWEN_AUDIO_FLASH,
    inputModes: Object.freeze(['local_file', 'public_url']),
    maxFileBytes: 2 * GB,
    maxDurationMs: 5 * MINUTE,
    supportsDiarization: true,
    diarizationRecommendedMaxDurationMs: 0,
  }),
  Object.freeze({
    id: 'qwen-audio-3.1-asr-flash-streaming',
    name: 'Qwen-Audio-3.1-ASR-Flash-Streaming',
    description: '推荐 · 边说边转写，支持多语言与方言，使用实时音频流',
    descriptionKey: 'knowledge.docs.media-models.recommended-real-time-multilingual-and-dialect-transcr',
    recommended: true,
    preset: true,
    protocol: ALIYUN_ASR_PROTOCOLS.REALTIME_WSS,
    inputModes: Object.freeze(['realtime_stream']),
    maxFileBytes: 0,
    maxDurationMs: 0,
    supportsDiarization: false,
    diarizationRecommendedMaxDurationMs: 0,
  }),
  Object.freeze({
    id: 'qwen-audio-3.1-asr-flash-filetrans',
    name: 'Qwen-Audio-3.1-ASR-Flash-Filetrans',
    description: '推荐 · 长音视频异步转写，需要公网文件直链；支持时间戳与说话人分离',
    descriptionKey: 'knowledge.docs.media-models.recommended-async-long-form-transcription-via-a-public',
    recommended: true,
    preset: true,
    protocol: ALIYUN_ASR_PROTOCOLS.ASYNC_FILE_URLS,
    inputModes: Object.freeze(['public_url']),
    maxFileBytes: 2 * GB,
    maxDurationMs: 12 * HOUR,
    supportsDiarization: true,
    diarizationRecommendedMaxDurationMs: 2 * HOUR,
  }),
  Object.freeze({
    id: 'fun-asr',
    name: 'Fun-ASR',
    description: '长音视频转写，支持时间戳与说话人分离',
    descriptionKey: 'knowledge.docs.media-models.long-form-audio-video-transcription-with-timestamps-an',
    recommended: false,
    preset: false,
    protocol: ALIYUN_ASR_PROTOCOLS.ASYNC_FILE_URLS,
    inputModes: Object.freeze(['public_url']),
    maxFileBytes: 2 * GB,
    maxDurationMs: 12 * HOUR,
    supportsDiarization: true,
    diarizationRecommendedMaxDurationMs: 2 * HOUR,
  }),
  Object.freeze({
    id: 'qwen3-asr-flash-filetrans',
    name: 'Qwen3-ASR-Flash-Filetrans',
    description: '长音频异步转写，支持句级和字级时间戳',
    descriptionKey: 'knowledge.docs.media-models.async-long-form-audio-transcription-with-sentence-and',
    recommended: false,
    preset: false,
    protocol: ALIYUN_ASR_PROTOCOLS.ASYNC_FILE_URL,
    inputModes: Object.freeze(['public_url']),
    maxFileBytes: 2 * GB,
    maxDurationMs: 12 * HOUR,
    supportsDiarization: false,
    diarizationRecommendedMaxDurationMs: 0,
  }),
  Object.freeze({
    id: 'paraformer-v2',
    name: 'Paraformer V2',
    description: '稳定转写，支持时间戳与说话人分离',
    descriptionKey: 'knowledge.docs.media-models.reliable-transcription-with-timestamps-and-speaker-dia',
    recommended: false,
    preset: false,
    protocol: ALIYUN_ASR_PROTOCOLS.ASYNC_FILE_URLS,
    inputModes: Object.freeze(['public_url']),
    maxFileBytes: 2 * GB,
    maxDurationMs: 12 * HOUR,
    supportsDiarization: true,
    diarizationRecommendedMaxDurationMs: 2 * HOUR,
  }),
  Object.freeze({
    id: 'qwen3-asr-flash',
    name: 'Qwen3-ASR-Flash',
    description: '短音频同步转写，支持公网 URL 或本地 Base64 输入',
    descriptionKey: 'knowledge.docs.media-models.synchronous-short-audio-transcription-via-a-public-url',
    recommended: false,
    preset: false,
    protocol: ALIYUN_ASR_PROTOCOLS.QWEN_FLASH_CHAT,
    inputModes: Object.freeze(['local_file', 'public_url']),
    maxFileBytes: 10 * MB,
    maxDurationMs: 5 * MINUTE,
    supportsDiarization: false,
    diarizationRecommendedMaxDurationMs: 0,
  }),
  Object.freeze({
    id: 'fun-asr-flash-2026-06-15',
    name: 'Fun-ASR-Flash 2026-06-15',
    description: '日期快照短音频同步模型',
    descriptionKey: 'knowledge.docs.media-models.date-stamped-synchronous-short-audio-model',
    recommended: false,
    preset: false,
    protocol: ALIYUN_ASR_PROTOCOLS.FUN_ASR_FLASH,
    inputModes: Object.freeze(['local_file', 'public_url']),
    maxFileBytes: 2 * GB,
    maxLocalFileBytes: 10 * MB,
    maxDurationMs: 5 * MINUTE,
    supportsDiarization: false,
    diarizationRecommendedMaxDurationMs: 0,
  }),

  Object.freeze({
    id: 'paraformer-realtime-v2',
    name: 'Paraformer-Realtime-V2',
    description: '实时语音识别，WSS 协议边说边返回文字',
    descriptionKey: 'knowledge.docs.media-models.real-time-speech-recognition-with-text-streamed-over-w',
    recommended: false,
    preset: false,
    protocol: ALIYUN_ASR_PROTOCOLS.REALTIME_WSS,
    inputModes: Object.freeze(['realtime_stream']),
    maxFileBytes: 0,
    maxDurationMs: 60 * MINUTE,
    supportsDiarization: false,
    diarizationRecommendedMaxDurationMs: 0,
  }),
  Object.freeze({
    id: 'qwen-audio-3.0-asr-flash-streaming',
    name: 'Qwen-Audio-3.0-ASR-Flash-Streaming',
    description: '推荐 · 实时多语言转写，支持热词和上下文提示',
    descriptionKey: 'knowledge.docs.media-models.recommended-real-time-multilingual-transcription-with',
    recommended: true,
    preset: false,
    protocol: ALIYUN_ASR_PROTOCOLS.REALTIME_WSS,
    inputModes: Object.freeze(['realtime_stream']),
    maxFileBytes: 0,
    maxDurationMs: 0,
    supportsDiarization: false,
    diarizationRecommendedMaxDurationMs: 0,
  }),
  Object.freeze({
    id: 'paraformer-realtime-v1',
    name: 'Paraformer-Realtime-V1',
    description: '实时语音识别，16kHz，中英日韩等',
    descriptionKey: 'knowledge.docs.media-models.real-time-speech-recognition-at-16-khz-including-chine',
    recommended: false,
    preset: false,
    protocol: ALIYUN_ASR_PROTOCOLS.REALTIME_WSS,
    inputModes: Object.freeze(['realtime_stream']),
    maxFileBytes: 0,
    maxDurationMs: 0,
    supportsDiarization: false,
    diarizationRecommendedMaxDurationMs: 0,
  }),
  Object.freeze({
    id: 'fun-asr-realtime',
    name: 'Fun-ASR-Realtime',
    description: '实时语音识别，支持各种音频格式',
    descriptionKey: 'knowledge.docs.media-models.real-time-speech-recognition-with-support-for-multiple',
    recommended: false,
    preset: false,
    protocol: ALIYUN_ASR_PROTOCOLS.REALTIME_WSS,
    inputModes: Object.freeze(['realtime_stream']),
    maxFileBytes: 0,
    maxDurationMs: 0,
    supportsDiarization: false,
    diarizationRecommendedMaxDurationMs: 0,
  }),
  Object.freeze({
    id: 'qwen3-asr-flash-realtime',
    name: 'Qwen3-ASR-Flash-Realtime',
    description: '实时转写，支持情感识别，8/16kHz',
    descriptionKey: 'knowledge.docs.media-models.real-time-transcription-with-emotion-detection-at-8-16',
    recommended: false,
    preset: false,
    protocol: ALIYUN_ASR_PROTOCOLS.REALTIME_WSS,
    inputModes: Object.freeze(['realtime_stream']),
    maxFileBytes: 0,
    maxDurationMs: 0,
    supportsDiarization: false,
    diarizationRecommendedMaxDurationMs: 0,
  }),
  Object.freeze({
    id: 'gummy-realtime-v1',
    name: 'Gummy-Realtime-V1',
    description: '实时转写，中英及方言（待废弃）',
    descriptionKey: 'knowledge.docs.media-models.real-time-chinese-english-and-dialect-transcription-de',
    recommended: false,
    preset: false,
    protocol: ALIYUN_ASR_PROTOCOLS.REALTIME_WSS,
    inputModes: Object.freeze(['realtime_stream']),
    maxFileBytes: 0,
    maxDurationMs: 60 * MINUTE,
    supportsDiarization: false,
    diarizationRecommendedMaxDurationMs: 0,
  }),
])
const MODEL_BY_ID = new Map(ALIYUN_ASR_MODEL_CAPABILITIES.map(model => [model.id, model]))

export const ALIYUN_ASR_PRESET_MODELS = Object.freeze(
  ALIYUN_ASR_MODEL_CAPABILITIES.filter(model => model.preset),
)

export function getAliyunAsrModelCapability(modelId) {
  return MODEL_BY_ID.get(String(modelId || '').trim().toLowerCase()) || null
}

// 返回百炼模型的调用类型标签，用于在 UI 上区分“异步文件 / 短音频 / 实时”。
// 实时模型由现有的“实时”能力徽标覆盖，这里返回空避免重复。
export function getAliyunAsrModelTypeLabel(modelId, translate) {
  const cap = getAliyunAsrModelCapability(modelId)
  if (!cap) return ''
  switch (cap.protocol) {
    case ALIYUN_ASR_PROTOCOLS.ASYNC_FILE_URLS:
    case ALIYUN_ASR_PROTOCOLS.ASYNC_FILE_URL:
      return translate ? translate('knowledge.docs.media-models.async-file') : '异步文件'
    case ALIYUN_ASR_PROTOCOLS.QWEN_FLASH_CHAT:
    case ALIYUN_ASR_PROTOCOLS.QWEN_AUDIO_FLASH:
    case ALIYUN_ASR_PROTOCOLS.FUN_ASR_FLASH:
      return translate ? translate('knowledge.docs.media-models.short-audio') : '短音频'
    case ALIYUN_ASR_PROTOCOLS.REALTIME_WSS:
      return ''
    default:
      return ''
  }
}

export function formatAliyunAsrLimit(capability, translate) {
  const message = (key, params, fallback) => translate ? translate(`knowledge.docs.media-models.${key}`, params) : fallback
  if (!capability) return message('custom-model-capabilities-have-not-been-verified', null, '自定义模型能力未验证')
  if (capability.inputModes?.includes('realtime_stream')) {
    return capability.maxDurationMs
      ? message('continuous-audio-stream-up-to-value-min', { value1: Math.round(capability.maxDurationMs / MINUTE) }, `连续音频流 · 最长 ${Math.round(capability.maxDurationMs / MINUTE)} 分钟`)
      : message('continuous-audio-stream', null, '连续音频流')
  }
  const size = capability.maxFileBytes >= GB
    ? `${Math.round(capability.maxFileBytes / GB)} GB`
    : `${Math.round(capability.maxFileBytes / MB)} MB`
  const duration = capability.maxDurationMs >= HOUR
    ? message('value-hours', { value1: Math.round(capability.maxDurationMs / HOUR) }, `${Math.round(capability.maxDurationMs / HOUR)} 小时`)
    : message('value-minutes', { value1: Math.round(capability.maxDurationMs / MINUTE) }, `${Math.round(capability.maxDurationMs / MINUTE)} 分钟`)
  return message('max-value-duration-value', { value1: size, value2: duration }, `最大 ${size} · 最长 ${duration}`)
}
