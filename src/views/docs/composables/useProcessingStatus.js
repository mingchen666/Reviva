import { t } from '@/i18n'
const AUDIO_PARSE_EXTS = new Set(['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus'])
const VIDEO_PARSE_EXTS = new Set(['mp4', 'webm', 'avi', 'mov', 'mkv', 'm4v'])
const MEDIA_PARSE_EXTS = new Set([...AUDIO_PARSE_EXTS, ...VIDEO_PARSE_EXTS])

export function useProcessingStatus({ items, selectedFile, processingSettings }) {
  function extOfFile(item = {}) {
    return String(item.ext || item.name?.split('.').pop() || '').toLowerCase()
  }

  function isRemoteMediaReference(item = {}) {
    return !item?.isDirectory && String(item.name || '').toLowerCase().endsWith('.media.md')
  }

  function pdfProcessingStatusFromResult(result) {
    if (!result) return { kind: 'pdf', state: 'unknown', tone: 'pending', label: t('knowledge.docs.composables.use-processing-status.not-checked'), detail: t('knowledge.docs.composables.use-processing-status.pdf-cache-status-has-not-been-read') }
    if (!result.success) {
      if (result.code === 'PDF_TEXT_DEPENDENCY_MISSING' || result.code === 'PYMUPDF_NOT_INSTALLED') {
        return { kind: 'pdf', state: 'local_missing', tone: 'warning', label: t('knowledge.docs.composables.use-processing-status.local-library-missing'), detail: result.message || t('knowledge.docs.composables.use-processing-status.pymupdf-missing') }
      }
      return { kind: 'pdf', state: 'error', tone: 'error', label: t('knowledge.docs.composables.use-processing-status.unexpected-status'), detail: result.message || result.error || t('knowledge.docs.composables.use-processing-status.could-not-read-pdf-status') }
    }
    if (result.ocrManifestCount > 0 || result.processingStatus === 'ocr_ready' || (result.mode === 'ocr' && result.ocrProfileKey)) {
      return { kind: 'pdf', state: 'ocr_ready', tone: 'ready', label: t('knowledge.docs.composables.use-processing-status.intelligent-processing-complete'), detail: t('knowledge.docs.composables.use-processing-status.created-value-ocr-layout-caches', { value1: (result.ocrManifestCount || 1) }) }
    }
    const mode = result.pdfTextMode || ''
    if (mode === 'text') return { kind: 'pdf', state: 'text_ready', tone: 'ready', label: t('knowledge.docs.composables.use-processing-status.text-is-readable'), detail: t('knowledge.docs.composables.use-processing-status.value-pages-text-layer-available', { value1: (result.pageCount || 0) }) }
    if (mode === 'text_with_partial_gaps') return { kind: 'pdf', state: 'partial', tone: 'warning', label: t('knowledge.docs.composables.use-processing-status.some-pages-need-ocr'), detail: t('knowledge.docs.composables.use-processing-status.text-layer-cache-exists-ocr-is-recommended-for-some-pa') }
    if (mode === 'mixed_needs_ocr') return { kind: 'pdf', state: 'mixed', tone: 'warning', label: t('knowledge.docs.composables.use-processing-status.mixed-pdf'), detail: t('knowledge.docs.composables.use-processing-status.some-pages-have-no-extractable-text') }
    if (mode === 'scanned_or_image') return { kind: 'pdf', state: 'needs_ocr', tone: 'warning', label: t('knowledge.docs.composables.use-processing-status.ocr-required'), detail: t('knowledge.docs.composables.use-processing-status.scanned-or-image-based-pdf') }
    return { kind: 'pdf', state: 'pending', tone: 'pending', label: t('knowledge.docs.composables.use-processing-status.not-processed'), detail: t('knowledge.docs.composables.use-processing-status.no-pdf-processing-cache-created-yet') }
  }

  function mediaStatusFromMetadata(result, item = {}) {
    const kind = result?.media?.mediaType || item.mediaType || (AUDIO_PARSE_EXTS.has(extOfFile(item)) ? 'audio' : 'video')
    if (!result?.success) return { kind, state: 'error', tone: 'error', label: t('knowledge.docs.composables.use-processing-status.unexpected-status'), detail: result?.message || t('knowledge.docs.composables.use-processing-status.could-not-read-media-status') }
    const active = result.activeRun
    if (active?.status === 'queued') return { kind, state: 'queued', tone: 'pending', label: t('knowledge.docs.composables.use-processing-status.queued'), detail: active.message || t('knowledge.docs.composables.use-processing-status.waiting-for-media-processing-task') }
    if (active?.status === 'running') return { kind, state: 'running', tone: 'running', label: t('knowledge.docs.composables.use-processing-status.processing-value', { value1: (active.progress || 0) }), detail: active.message || active.stage || t('knowledge.docs.composables.use-processing-status.processing-media') }
    if (!result.run && result.latestRun?.status === 'failed') return { kind, state: 'error', tone: 'error', label: t('knowledge.docs.composables.use-processing-status.processing-failed'), detail: result.latestRun.errorMessage || t('knowledge.docs.composables.use-processing-status.media-processing-failed-right-click-to-try-again') }
    if (!result.run && result.latestRun?.status === 'cancelled') return { kind, state: 'pending', tone: 'pending', label: t('knowledge.docs.composables.use-processing-status.canceled'), detail: t('knowledge.docs.composables.use-processing-status.media-processing-canceled-right-click-to-reprocess') }
    if (!result.run) return { kind, state: 'pending', tone: 'pending', label: t('knowledge.docs.composables.use-processing-status.not-processed'), detail: t('knowledge.docs.composables.use-processing-status.media-registered-right-click-to-start-processing') }
    if (result.media?.contentAvailability === 'transcript_ready') {
      const hasTimeline = result.artifacts?.some(a => a.type === 'segments' && (a.status === 'ready' || a.status === 'partial'))
      return { kind, state: 'ready', tone: 'ready', label: t('knowledge.docs.composables.use-processing-status.transcript-is-available'), detail: `${hasTimeline ? t('knowledge.docs.composables.use-processing-status.timestamped-transcript-generated') : t('knowledge.docs.composables.use-processing-status.plain-transcript-generated-the-provider-did-not-return')}${result.media.durationMs ? t('knowledge.docs.composables.use-processing-status.value-sec', { value1: (Math.round(result.media.durationMs / 1000)) }) : ''}` }
    }
    if (result.media?.contentAvailability === 'visual_only') return { kind, state: 'partial', tone: 'warning', label: t('knowledge.docs.composables.use-processing-status.visual-content-available'), detail: result.availableModes?.includes('frames') ? t('knowledge.docs.composables.use-processing-status.video-keyframes-generated-no-transcript-is-available-y') : t('knowledge.docs.composables.use-processing-status.no-usable-audio-track-found-media-information-was-pres') }
    return { kind, state: 'partial', tone: 'warning', label: t('knowledge.docs.composables.use-processing-status.partially-available'), detail: result.run?.warnings?.[0] || t('knowledge.docs.composables.use-processing-status.media-information-loaded-no-subtitles-or-transcript-ar') }
  }

  function mediaProcessingStatusFor(item) {
    const ext = extOfFile(item)
    if (!MEDIA_PARSE_EXTS.has(ext) && !isRemoteMediaReference(item)) return null
    const kind = item.mediaType || (AUDIO_PARSE_EXTS.has(ext) ? 'audio' : 'video')
    return { kind, state: 'pending', tone: 'pending', label: t('knowledge.docs.composables.use-processing-status.not-processed'), detail: isRemoteMediaReference(item) ? t('knowledge.docs.composables.use-processing-status.reading-remote-media-reference') : t('knowledge.docs.composables.use-processing-status.right-click-to-start-subtitle-first-processing') }
  }

  function baseProcessingStatusFor(item) {
    if (item?.isDirectory) return null
    const ext = extOfFile(item)
    if (ext === 'pdf') return { kind: 'pdf', state: 'pending', tone: 'pending', label: t('knowledge.docs.composables.use-processing-status.not-processed'), detail: t('knowledge.docs.composables.use-processing-status.no-pdf-processing-cache-created-yet') }
    return mediaProcessingStatusFor(item)
  }

  function isPdfItem(item) {
    return !item?.isDirectory && extOfFile(item) === 'pdf'
  }

  function isMediaItem(item) {
    return !item?.isDirectory && (MEDIA_PARSE_EXTS.has(extOfFile(item)) || isRemoteMediaReference(item))
  }

  function currentProcessingStatusFor(item) {
    if (!item) return null
    const current = items.value.find(entry => entry.path === item.path)
    if (current?.processingStatus) return current.processingStatus
    if (selectedFile.value?.path === item.path && selectedFile.value.processingStatus) return selectedFile.value.processingStatus
    return item.processingStatus || baseProcessingStatusFor(item)
  }

  function isLocalFastPdfStrategy() {
    return (processingSettings.value.pdfEngine || 'auto') === 'local_fast'
  }

  function applyProcessingStatus(filePath, status) {
    const idx = items.value.findIndex(item => item.path === filePath)
    if (idx >= 0) items.value[idx] = { ...items.value[idx], processingStatus: status }
    if (selectedFile.value?.path === filePath) selectedFile.value = { ...selectedFile.value, processingStatus: status }
  }

  function applyMediaState(filePath, patch = {}) {
    const idx = items.value.findIndex(item => item.path === filePath)
    if (idx >= 0) items.value[idx] = { ...items.value[idx], ...patch }
    if (selectedFile.value?.path === filePath) selectedFile.value = { ...selectedFile.value, ...patch }
  }

  return {
    AUDIO_PARSE_EXTS,
    VIDEO_PARSE_EXTS,
    MEDIA_PARSE_EXTS,
    extOfFile,
    isRemoteMediaReference,
    pdfProcessingStatusFromResult,
    mediaStatusFromMetadata,
    mediaProcessingStatusFor,
    baseProcessingStatusFor,
    isPdfItem,
    isMediaItem,
    currentProcessingStatusFor,
    isLocalFastPdfStrategy,
    applyProcessingStatus,
    applyMediaState,
  }
}
