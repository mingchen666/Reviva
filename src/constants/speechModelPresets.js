import { ALIYUN_ASR_PRESET_MODELS, getAliyunAsrModelCapability } from './aliyunAsrModels.js'

// Curated against official model/API documentation on 2026-12-02.
// Local deployments still need their own /models response or model identifier.
export const SPEECH_PRESETS_VERSION = 2
export const SPEECH_MODEL_PRESETS = Object.freeze({
  local_asr: Object.freeze([
    { id: 'whisper-1', name: 'Whisper 兼容模型', description: '兼容占位名称；请按本地服务实际部署的模型修改，或获取模型列表。', enabled: true, timestamps: 'segment' },
  ]),
  openai_whisper_compatible: Object.freeze([
    { id: 'gpt-transcribe', name: 'GPT Transcribe', description: '优先推荐 · 通用录音转写，支持录后流式出字。兼容网关需确认已提供此模型。', enabled: true, streaming: true, timestamps: 'none' },
    { id: 'whisper-1', name: 'Whisper-1 · 兼容备选', description: '仅作兼容服务备选；OpenAI 官方已公告于 2027-02-26 停用，不建议作为新的默认模型。', enabled: false, timestamps: 'segment' },
  ]),
  siliconflow_asr: Object.freeze([
    { id: 'XingChenAGI/XingChenASR-V3.2', name: 'XingChenASR V3.2', description: '推荐 · 中文、英文与方言通用转写，适合日常语音输入；录完识别。', enabled: true, timestamps: 'none' },
    { id: 'XingChenAGI/XingChenASR-V3.2-Ultra', name: 'XingChenASR V3.2 Ultra', description: '语义整理备选，适合口述成文；可能整理口语与方言表达，逐字记录优先使用 V3.2。', enabled: false, timestamps: 'none' },
    { id: 'XingChenAGI/XingChenASR-Diarize-V3.0', name: 'XingChenASR Diarize V3.0', description: '多说话人录音识别备选；当前接入读取转写文本，暂不展示结构化说话人结果。', enabled: false, timestamps: 'none' },
  ]),
  aliyun_bailian_asr: Object.freeze(ALIYUN_ASR_PRESET_MODELS.map(model => ({
    id: model.id, name: model.name, description: model.description, descriptionKey: model.descriptionKey,
    enabled: model.inputModes.includes('local_file') || model.inputModes.includes('realtime_stream'),
    streaming: ['qwen_flash_chat', 'qwen_audio_flash'].includes(model.protocol),
    realtime: model.inputModes.includes('realtime_stream'),
    timestamps: model.supportsDiarization ? 'segment' : 'none',
  }))),
})

export function getSpeechModelPreset(providerId, modelId) {
  return SPEECH_MODEL_PRESETS[providerId]?.find(model => model.id === modelId)
    || (providerId === 'aliyun_bailian_asr' ? getAliyunAsrModelCapability(modelId) : null)
    || null
}
