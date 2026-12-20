import { t } from '@/i18n'

const providerKeys = Object.freeze({
  openai: 'openai',
  siliconflow: 'siliconflow',
  bailian: 'bailian',
  gemini: 'gemini',
})

const apiFormatKeys = Object.freeze({
  openai_images: 'openai',
  dashscope: 'dashscope',
  gemini_native: 'gemini',
})

const knownErrorKeys = Object.freeze({
  '服务商 ID 已存在': 'providerIdExists',
  '服务商不存在': 'providerMissing',
  '模型 ID 已存在': 'modelIdExists',
  '模型不存在': 'modelMissing',
  '该模型不支持生图': 'generationUnsupported',
  '该模型不支持编辑': 'editUnsupported',
  'API 不可用': 'apiUnavailable',
  '获取失败': 'fetchFailed',
})

export const imageCopy = (key, params) => t(`settings.imageModels.${key}`, params)

export function imageProviderName(provider) {
  const id = typeof provider === 'string' ? provider : provider?.id
  const key = providerKeys[id]
  return key ? imageCopy(`providers.${key}.name`) : (provider?.name || id || '')
}

export function imageProviderDescription(provider) {
  const key = providerKeys[provider?.id]
  return key ? imageCopy(`providers.${key}.description`) : (provider?.desc || provider?.baseUrl || '')
}

export function imageApiFormatOptions(formats) {
  return formats.map(format => {
    const key = apiFormatKeys[format.value]
    return key
      ? { value: format.value, label: imageCopy(`formats.${key}.label`), description: imageCopy(`formats.${key}.description`) }
      : { value: format.value, label: format.label, description: format.desc }
  })
}

export function imageErrorMessage(error, fallback = '') {
  const key = knownErrorKeys[error]
  return key ? imageCopy(`errors.${key}`) : error || (fallback ? imageCopy(fallback) : '')
}
