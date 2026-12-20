import { computed, ref, watch } from 'vue'
import { sourceRef } from '../../../utils/learningSourceRefs.js'

export function useGoalSources(store, enabled) {
  const sourceOptions = ref([])
  const sourcesBusy = ref(false)
  const sourcesError = ref('')
  const importingSources = ref(false)
  const canImportDocuments = computed(() => typeof store.api.importSourceDocuments === 'function')
  const canReadChapters = computed(() => typeof store.api.sourceChapters === 'function')
  let revision = 0

  async function refreshSources() {
    const current = ++revision
    const session = store.sessionId
    sourcesBusy.value = true
    sourcesError.value = ''
    try {
      const options = await store.api.listSourceOptions()
      if (current === revision && session === store.sessionId) sourceOptions.value = options
    } catch (error) {
      if (current === revision && session === store.sessionId) sourcesError.value = error.message || '资料状态加载失败，请重试。'
    } finally {
      if (current === revision) sourcesBusy.value = false
    }
  }

  async function importDocuments(remaining) {
    if (importingSources.value) return { documents: [], errors: [] }
    const session = store.sessionId
    const client = store.api
    importingSources.value = true
    try {
      const result = await client.importSourceDocuments(remaining)
      if (session !== store.sessionId || client !== store.api) throw new Error('学习空间数据已切换，请重新选择资料。')
      if (result.documents.length) refreshSources()
      return result
    } finally {
      importingSources.value = false
    }
  }

  async function loadChapters(source, request) {
    const session = store.sessionId
    const client = store.api
    const { learningScope, ...ref } = sourceRef(source)
    const result = await client.sourceChapters(ref, JSON.parse(JSON.stringify(request)))
    if (session !== store.sessionId || client !== store.api) throw new Error('学习空间数据已切换，请重新选择资料。')
    return result
  }

  watch([enabled, () => store.sessionId], ([active], _, onCleanup) => {
    sourceOptions.value = []
    sourcesError.value = ''
    if (!active) return
    refreshSources()
    const timer = setInterval(() => { if (!sourcesBusy.value) refreshSources() }, 5000)
    onCleanup(() => {
      ++revision
      sourcesBusy.value = false
      clearInterval(timer)
    })
  }, { immediate: true })

  return {
    sourceOptions, sourcesBusy, sourcesError, refreshSources, importingSources, canImportDocuments, importDocuments, canReadChapters, loadChapters,
    loadKnowledgeBases: sourceId => store.api.listKnowledgeBases(sourceId),
  }
}
