export function isSupportedOcrProvider(provider) {
  return typeof provider?.type === 'string' && ['mineru', 'paddleocr'].includes(provider.type.toLowerCase())
}

export function isOcrProviderEnabled(provider) {
  return !!provider && [undefined, true, 1, '1', 'true'].includes(provider.enabled)
}

// Older configurations kept the token in config instead of api_key_ref.
export function ocrApiKey(provider, config = provider?.config || {}) {
  return [provider?.api_key_ref, config.apiKey, config.api_key, config.token]
    .find(value => typeof value === 'string' && value.trim())?.trim() || ''
}

export function isOcrServiceUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export function paddleEndpointType(value) {
  const url = String(value || '').trim()
  let pathname
  try { pathname = new URL(url).pathname } catch { pathname = url.split(/[?#]/, 1)[0] }
  if (/\/jobs\/?$/i.test(pathname)) return 'jobs'
  if (/\/layout-parsing\/?$/i.test(pathname)) return 'layout-parsing'
  return 'unsupported'
}

export function isOcrProviderConfigured(provider) {
  if (!isSupportedOcrProvider(provider) || !String(provider.base_url || '').trim()) return false
  if (provider.mode !== 'local' && !isOcrServiceUrl(provider.base_url)) return false
  return provider.type.toLowerCase() === 'paddleocr'
    ? paddleEndpointType(provider.base_url) !== 'unsupported'
    : !!ocrApiKey(provider)
}

export function isUsableOcrProvider(provider) {
  return isOcrProviderEnabled(provider) && isOcrProviderConfigured(provider)
}

// Older saves can leave duplicates and empty placeholders. Keep the same ID as the running service.
export function storedOcrProvider(providers, type) {
  const matches = providers.filter(item => isSupportedOcrProvider(item) && item.type.toLowerCase() === type)
  return matches.find(isUsableOcrProvider) || matches.find(isOcrProviderConfigured) || matches[0]
}
