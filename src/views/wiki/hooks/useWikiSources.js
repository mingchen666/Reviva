import { t } from '@/i18n'
import { onBeforeUnmount, ref, watch } from 'vue'

export function useWikiSources({ wikiStore, msg, selectedWiki, armWikiPoller, showInspectorDrawer, reviewInspectorTab, revision }) {
  const showSourcePicker = ref(false)
  const showSourceDelete = ref(false)
  const showDocumentProcessingSettings = ref(false)
  const showMediaDetail = ref(false)
  const mediaDetailItem = ref(null)
  const sourceError = ref('')
  const sourceDeleteError = ref('')
  const sourceAdding = ref(false)
  const sourceDeleteTarget = ref(null)
  const deletingSourceId = ref('')
  const reparseSourceId = ref('')
  const ocrSourceId = ref('')
  let webJobUpdatedHandler = null
  let disposed = false

  const wikiWebSettings = ref(null)
  const wikiWebProviders = ref([])
  const wikiWebJobs = ref([])
  const wikiWebSubmitting = ref(false)
  const wikiPdfSettings = ref({ pdfEngine: 'auto', uploadAction: 'ask', defaultOcrProvider: 'auto', missingPythonFallback: 'ocr_provider', largePdfMode: 'adaptive', allowFullDocumentOcr: true, allowPaddleFullDocumentForPageRanges: true, mediaAction: 'manual' })

  async function loadWikiWebSettings() {
    const result = await window.electronAPI?.webImport?.getSettings?.()
    if (result?.success) { wikiWebSettings.value = result.data; wikiWebProviders.value = result.providers || [] }
  }

  async function loadWikiWebJobs() {
    if (!wikiStore.currentWikiId) { wikiWebJobs.value = []; return }
    const version = revision.value
    const wikiId = wikiStore.currentWikiId
    const result = await window.electronAPI?.webImport?.listJobs?.({ targetType: 'wiki', targetRef: wikiId, limit: 20 })
    if (version !== revision.value || wikiId !== wikiStore.currentWikiId) return
    wikiWebJobs.value = result?.success ? (result.data || []) : []
  }

  function openWikiWebSettings() {
    showSourcePicker.value = false
    showDocumentProcessingSettings.value = true
  }

  async function saveWikiWebSettings(patch, close) {
    const result = await window.electronAPI?.webImport?.saveSettings?.(patch)
    if (result?.success) { wikiWebSettings.value = result.data; wikiWebProviders.value = result.providers || []; close?.() }
  }

  async function addUrlSource(url) {
    if (!wikiStore.currentWikiId || wikiWebSubmitting.value) return
    wikiWebSubmitting.value = true
    sourceError.value = ''
    try {
      const result = await window.electronAPI?.webImport?.createJob?.({ targetType: 'wiki', targetRef: wikiStore.currentWikiId, url, includeHtml: false })
      if (!result?.success) throw new Error(result?.error || t('knowledge.wiki.hooks.use-wiki-sources.could-not-create-the-web-import-task'))
      armWikiPoller()
      await loadWikiWebJobs()
      msg.success(t('knowledge.wiki.hooks.use-wiki-sources.web-source-added-to-the-background-queue'))
    } catch (err) { sourceError.value = err.message; msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-sources.could-not-add-web-source')) }
    finally { wikiWebSubmitting.value = false }
  }

  async function retryWikiWebJob(id) { await window.electronAPI?.webImport?.retryJob?.(id); await loadWikiWebJobs() }
  async function deleteWikiWebJob(id) { await window.electronAPI?.webImport?.deleteJob?.(id); await loadWikiWebJobs() }
  async function clearWikiWebJobs() { await window.electronAPI?.webImport?.clearFinishedJobs?.({ targetType: 'wiki', targetRef: wikiStore.currentWikiId }); await loadWikiWebJobs() }
  function openWikiWebSource() {
    showSourcePicker.value = false
    reviewInspectorTab.value = 'status'
    showInspectorDrawer.value = true
  }

  function openSourcePicker() {
    if (!selectedWiki.value) return
    sourceError.value = ''
    showSourcePicker.value = true
    loadWikiWebSettings()
    loadWikiWebJobs()
  }

  async function addDocSource(filePath) {
    sourceError.value = ''
    sourceAdding.value = true
    try {
      const result = await wikiStore.addSource({ filePath })
      armWikiPoller()
      showSourcePicker.value = false
      msg.success(result?.duplicate ? t('knowledge.wiki.hooks.use-wiki-sources.source-already-exists') : t('knowledge.wiki.hooks.use-wiki-sources.source-added-to-the-parsing-queue'))
    } catch (err) {
      sourceError.value = err.message
      msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-sources.could-not-add-source'))
    } finally {
      sourceAdding.value = false
    }
  }

  async function addNoteSource(noteId) {
    sourceError.value = ''
    sourceAdding.value = true
    try {
      const result = await wikiStore.addNoteSource(noteId)
      armWikiPoller()
      showSourcePicker.value = false
      msg.success(result?.duplicate ? t('knowledge.wiki.hooks.use-wiki-sources.note-source-already-exists') : t('knowledge.wiki.hooks.use-wiki-sources.note-source-added'))
    } catch (err) {
      sourceError.value = err.message
      msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-sources.could-not-add-note-source'))
    } finally {
      sourceAdding.value = false
    }
  }

  async function reparseSource(sourceId) {
    if (!sourceId || reparseSourceId.value) return
    reparseSourceId.value = sourceId
    try {
      await wikiStore.reparseSource(sourceId)
      armWikiPoller()
      msg.success(t('knowledge.wiki.hooks.use-wiki-sources.source-added-to-the-reprocessing-queue'))
    } catch (err) {
      msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-sources.could-not-reprocess-source'))
    } finally {
      reparseSourceId.value = ''
    }
  }

  function openWikiMedia(source) {
    const media = source?.meta?.media || {}
    if (!media.media_id) {
      msg.error(t('knowledge.wiki.hooks.use-wiki-sources.this-wiki-source-is-missing-its-mediaid'))
      return
    }
    mediaDetailItem.value = {
      mediaId: media.media_id,
      mediaType: media.media_type || 'video',
      name: source.title || t('knowledge.wiki.hooks.use-wiki-sources.media-transcript'),
      path: source.original_path || '',
      remoteMediaReference: true,
      wikiSourceId: source.id,
    }
    showMediaDetail.value = true
  }

  async function reanalyzeWikiMedia(item) {
    if (!item?.mediaId) return
    const result = await window.electronAPI?.media?.analyze?.(item.mediaId, {
      presetId: 'subtitle_first',
      providerId: 'auto',
      preferSubtitle: true,
    })
    if (!result?.success) {
      msg.error(result?.message || t('knowledge.wiki.hooks.use-wiki-sources.could-not-create-the-media-reprocessing-task'))
      return
    }
    msg.success(t('knowledge.wiki.hooks.use-wiki-sources.media-added-to-the-reprocessing-queue-refresh-wiki-sou'))
  }

  async function runOcr(sourceId) {
    if (!sourceId || ocrSourceId.value) return
    ocrSourceId.value = sourceId
    try {
      await wikiStore.runOcr(sourceId)
      armWikiPoller()
      msg.success(t('knowledge.wiki.hooks.use-wiki-sources.ocr-processing-added-to-the-background-queue'))
    } catch (err) {
      msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-sources.ocr-processing-failed'))
    } finally {
      ocrSourceId.value = ''
    }
  }

  function openDeleteSource(source) {
    if (!source) return
    sourceDeleteTarget.value = source
    sourceDeleteError.value = ''
    showSourceDelete.value = true
  }

  async function confirmDeleteSource() {
    const source = sourceDeleteTarget.value
    if (!source?.id || deletingSourceId.value) return
    deletingSourceId.value = source.id
    sourceDeleteError.value = ''
    try {
      await wikiStore.deleteSource(source.id)
      showSourceDelete.value = false
      sourceDeleteTarget.value = null
      msg.success(t('knowledge.wiki.hooks.use-wiki-sources.source-removed-from-wiki'))
    } catch (err) {
      sourceDeleteError.value = err.message || t('knowledge.wiki.hooks.use-wiki-sources.could-not-remove-source')
      msg.error(sourceDeleteError.value)
    } finally {
      deletingSourceId.value = ''
    }
  }

  function bindWebJobUpdates() {
    if (disposed || webJobUpdatedHandler) return
    webJobUpdatedHandler = window.electronAPI?.webImport?.onJobUpdated?.((job) => {
      if (job?.target_type !== 'wiki' || job.target_ref !== wikiStore.currentWikiId) return
      const index = wikiWebJobs.value.findIndex(item => item.id === job.id)
      if (index >= 0) wikiWebJobs.value[index] = job
      else wikiWebJobs.value.unshift(job)
      if (['succeeded', 'partial'].includes(job.status)) {
        armWikiPoller()
        void wikiStore.refreshCurrentWiki()
      }
    })
  }
  watch(() => wikiStore.currentWikiId, () => {
    wikiWebJobs.value = []
    if (showSourcePicker.value) loadWikiWebJobs()
  }, { flush: 'sync' })
  onBeforeUnmount(() => {
    disposed = true
    window.electronAPI?.webImport?.removeJobUpdatedListener?.(webJobUpdatedHandler)
  })

  return {
    showSourcePicker, showSourceDelete, showDocumentProcessingSettings, showMediaDetail, mediaDetailItem,
    sourceError, sourceDeleteError, sourceAdding, sourceDeleteTarget, deletingSourceId, reparseSourceId, ocrSourceId,
    wikiWebSettings, wikiWebProviders, wikiWebJobs, wikiWebSubmitting, wikiPdfSettings,
    loadWikiWebSettings, loadWikiWebJobs, bindWebJobUpdates, openWikiWebSettings, saveWikiWebSettings,
    addUrlSource, retryWikiWebJob, deleteWikiWebJob, clearWikiWebJobs, openWikiWebSource, openSourcePicker,
    addDocSource, addNoteSource, reparseSource, openWikiMedia, reanalyzeWikiMedia, runOcr, openDeleteSource, confirmDeleteSource,
  }
}
