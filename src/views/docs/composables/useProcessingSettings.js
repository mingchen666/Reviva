import { t } from '@/i18n'
import { ref, computed } from 'vue'

const defaultProcessingSettings = {
  version: 1,
  pdfEngine: 'auto',
  uploadAction: 'ask',
  defaultOcrProvider: 'auto',
  missingPythonFallback: 'ocr_provider',
  largePdfMode: 'adaptive',
  allowFullDocumentOcr: true,
  allowPaddleFullDocumentForPageRanges: true,
  mediaAction: 'ask',
  mediaPreset: 'subtitle_first',
  mediaPreferredLanguage: 'auto',
  mediaProviderId: 'auto',
  mediaModelRef: '',
  mediaPreferSubtitle: true,
  mediaExtractKeyframes: false,
  mediaKeyframeLimit: 12,
}

export function useProcessingSettings({ router, msg, mediaStore }) {
  const api = () => window.electronAPI

  const processingSettings = ref({ ...defaultProcessingSettings })
  const ocrProviders = ref([])
  const pdfEnvironment = ref(null)
  const installingPdfLocalParser = ref(false)
  const pdfLocalParserInstallResult = ref(null)

  function normalizeProcessingSettings(value = {}) {
    return {
      ...defaultProcessingSettings,
      ...(value && typeof value === 'object' ? value : {}),
      allowFullDocumentOcr: value?.allowFullDocumentOcr !== false,
      allowPaddleFullDocumentForPageRanges: value?.allowPaddleFullDocumentForPageRanges !== false,
    }
  }

  async function loadProcessingSettings() {
    try {
      const result = await api()?.pdf?.getSettings?.()
      processingSettings.value = normalizeProcessingSettings(result?.data || {})
    } catch (e) {
      console.warn('[Docs] load PDF settings failed:', e)
    }
  }

  async function loadOcrProviders() {
    try {
      const result = await (api()?.wiki?.listOcrProviders?.() || api()?.listOcrProviders?.())
      ocrProviders.value = result?.success ? (result.data || []) : []
    } catch (e) {
      console.warn('[Docs] load OCR providers failed:', e)
      ocrProviders.value = []
    }
  }

  async function loadPdfEnvironment() {
    try {
      pdfEnvironment.value = await api()?.pdf?.checkEnvironment?.()
    } catch (e) {
      console.warn('[Docs] load PDF environment failed:', e)
      pdfEnvironment.value = { success: false, code: 'PDF_ENV_CHECK_FAILED', message: e.message }
    }
  }

  async function saveProcessingSettings(close) {
    try {
      const next = normalizeProcessingSettings(processingSettings.value)
      const result = await api()?.pdf?.setSettings?.(next)
      if (!result?.success) throw new Error(result?.error || result?.message || t('knowledge.docs.composables.use-processing-settings.could-not-save-processing-settings'))
      if (String(result.data?.mediaProviderId || 'auto') !== String(next.mediaProviderId || 'auto')) {
        throw new Error(t('knowledge.docs.composables.use-processing-settings.could-not-save-the-speech-to-text-service-selection-tr'))
      }
      if (String(result.data?.defaultOcrProvider || 'auto') !== String(next.defaultOcrProvider || 'auto')) {
        throw new Error(t('knowledge.docs.composables.use-processing-settings.could-not-save-the-ocr-provider-selection-try-again'))
      }
      processingSettings.value = normalizeProcessingSettings(result.data)
      close?.()
      msg.success(t('knowledge.docs.composables.use-processing-settings.processing-settings-saved'))
    } catch (error) {
      msg.error(error?.message || t('knowledge.docs.composables.use-processing-settings.could-not-save-processing-settings'))
    }
  }

  async function installPdfLocalParser() {
    if (installingPdfLocalParser.value) return
    installingPdfLocalParser.value = true
    pdfLocalParserInstallResult.value = null
    try {
      const result = await api()?.pdf?.installLocalParser?.()
      pdfLocalParserInstallResult.value = result || { success: false, error: t('knowledge.docs.composables.use-processing-settings.the-installer-returned-no-response') }
      await loadPdfEnvironment()
    } catch (e) {
      pdfLocalParserInstallResult.value = { success: false, error: e.message || t('knowledge.docs.composables.use-processing-settings.installation-failed') }
    } finally {
      installingPdfLocalParser.value = false
    }
  }

  function isOcrProviderEnabled(provider) {
    if (!provider || provider.enabled === undefined) return true
    return provider?.enabled === true || provider?.enabled === 1 || provider?.enabled === '1' || provider?.enabled === 'true'
  }

  function isSupportedPdfOcrProvider(provider) {
    return ['mineru', 'paddleocr'].includes(String(provider?.type || '').toLowerCase())
  }

  function isConfiguredPdfOcrProvider(provider) {
    const type = String(provider?.type || '').toLowerCase()
    return !!String(provider?.base_url || '').trim()
      && (type === 'paddleocr' || !!String(provider?.api_key_ref || '').trim())
  }

  const enabledOcrProviders = computed(() => ocrProviders.value.filter(provider =>
    isOcrProviderEnabled(provider)
    && isSupportedPdfOcrProvider(provider)
    && isConfiguredPdfOcrProvider(provider)
  ))

  const supportedOcrProviders = computed(() => ocrProviders.value.filter(provider => isSupportedPdfOcrProvider(provider)))

  const configuredOcrProviders = computed(() => supportedOcrProviders.value.filter(provider =>
    isConfiguredPdfOcrProvider(provider)
  ))

  function autoOcrProvider() {
    return enabledOcrProviders.value[0] || null
  }

  function selectedEnabledOcrProvider() {
    const selected = processingSettings.value.defaultOcrProvider
    if (!selected || selected === 'auto') return null
    return enabledOcrProviders.value.find(provider => provider.id === selected) || null
  }

  const effectiveOcrProvider = computed(() => {
    return selectedEnabledOcrProvider() || autoOcrProvider()
  })

  const ocrProviderStatusText = computed(() => {
    const provider = effectiveOcrProvider.value
    if (!enabledOcrProviders.value.length) {
      if (configuredOcrProviders.value.length) return t('knowledge.docs.composables.use-processing-settings.ocr-provider-saved-but-not-enabled')
      if (supportedOcrProviders.value.length) return t('knowledge.docs.composables.use-processing-settings.ocr-provider-is-not-fully-configured-complete-the-url')
      return t('knowledge.docs.composables.use-processing-settings.no-mineru-or-paddleocr-intelligent-document-processing')
    }
    const selected = processingSettings.value.defaultOcrProvider
    if (selected && selected !== 'auto' && !selectedEnabledOcrProvider()) {
      return provider ? t('knowledge.docs.composables.use-processing-settings.the-selected-option-is-unavailable-using-value-instead', { value1: (provider.name || provider.type) }) : t('knowledge.docs.composables.use-processing-settings.the-selected-provider-is-unavailable')
    }
    return t('knowledge.docs.composables.use-processing-settings.current-value', { value1: (provider.name || provider.type) })
  })

  const pdfEnvironmentStatusText = computed(() => {
    if (!pdfEnvironment.value) return t('knowledge.docs.composables.use-processing-settings.local-text-layer-environment-not-checked')
    if (pdfEnvironment.value.success) {
      const version = pdfEnvironment.value.pymupdfVersion ? `PyMuPDF ${pdfEnvironment.value.pymupdfVersion}` : (pdfEnvironment.value.parser || 'PyMuPDF')
      return t('knowledge.docs.composables.use-processing-settings.fast-local-parsing-is-available-value-value', { value1: (version), value2: (pdfEnvironment.value.via || 'python') })
    }
    if (pdfEnvironment.value.code === 'PYTHON_NOT_FOUND') return t('knowledge.docs.composables.use-processing-settings.python-not-found-you-can-use-an-ocr-provider-to-proces')
    if (pdfEnvironment.value.code === 'PYMUPDF_NOT_INSTALLED' || pdfEnvironment.value.code === 'PYPDF_NOT_INSTALLED') {
      const version = pdfEnvironment.value.pythonVersion ? `Python ${pdfEnvironment.value.pythonVersion}` : 'Python'
      return t('knowledge.docs.composables.use-processing-settings.found-value-but-pymupdf-is-missing-install-it-automati', { value1: (version) })
    }
    return pdfEnvironment.value.message || t('knowledge.docs.composables.use-processing-settings.fast-local-parsing-is-unavailable-you-can-use-an-ocr-p')
  })

  const selectedMediaSpeechProvider = computed(() => {
    const requestedId = String(processingSettings.value.mediaProviderId || 'auto').trim() || 'auto'
    if (requestedId !== 'auto') {
      return mediaStore.configuredSpeechProviders.find(provider => provider.id === requestedId) || {
        id: requestedId,
        name: t('knowledge.docs.composables.use-processing-settings.selected-speech-service'),
        model: '',
        modelName: '',
        unavailable: true,
        active: false,
      }
    }
    return mediaStore.defaultSpeechProvider
  })

  function openOcrSettings() {
    router.push('/settings/ocr')
  }

  function openSpeechSettings() {
    router.push('/settings/speech-models')
  }

  return {
    defaultProcessingSettings,
    processingSettings,
    ocrProviders,
    pdfEnvironment,
    installingPdfLocalParser,
    pdfLocalParserInstallResult,
    enabledOcrProviders,
    supportedOcrProviders,
    configuredOcrProviders,
    effectiveOcrProvider,
    ocrProviderStatusText,
    pdfEnvironmentStatusText,
    selectedMediaSpeechProvider,
    normalizeProcessingSettings,
    loadProcessingSettings,
    loadOcrProviders,
    loadPdfEnvironment,
    saveProcessingSettings,
    installPdfLocalParser,
    openOcrSettings,
    openSpeechSettings,
  }
}
