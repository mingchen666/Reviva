import { computed, onScopeDispose, ref, watch } from 'vue'
import { HISTORY_PAGE_SIZE, mergeMessagePage } from '../utils/tutorMessages.js'

export function useTutorHistory({ store, goal, enabled }) {
  const messages = ref([])
  const hasMore = ref(false)
  const loading = ref(false)
  const loadingOlder = ref(false)
  const error = ref('')
  const olderError = ref('')
  const key = computed(() => `${store.sessionId}:${goal.value?.id || ''}:${goal.value?.conversation_id || ''}`)
  let revision = 0, loaded = false, beforeId = '', latestTask

  function refreshLatest() {
    if (!goal.value) return Promise.resolve()
    if (latestTask) return latestTask
    const version = revision
    const client = store.api
    const goalId = goal.value.id
    const conversationId = goal.value.conversation_id
    const contextKey = key.value
    const firstLoad = !loaded
    loading.value = firstLoad
    error.value = ''
    const task = Promise.resolve().then(async () => {
      try {
        const page = await client.getMessages(goalId, { conversationId, limit: HISTORY_PAGE_SIZE })
        if (version !== revision || client !== store.api || contextKey !== key.value) return
        messages.value = firstLoad ? page.messages : mergeMessagePage(messages.value, page.messages)
        if (firstLoad) { hasMore.value = page.hasMore; beforeId = page.beforeId }
        loaded = true
      } catch (e) {
        if (version === revision && contextKey === key.value) error.value = e.message || '对话加载失败，请重试。'
      } finally {
        if (version === revision) { loading.value = false; latestTask = null }
      }
    })
    latestTask = task
    return task
  }

  async function loadOlder() {
    if (!loaded || !hasMore.value || loadingOlder.value) return
    const version = revision
    const client = store.api
    const goalId = goal.value.id
    const conversationId = goal.value.conversation_id
    const contextKey = key.value
    loadingOlder.value = true
    olderError.value = ''
    try {
      const page = await client.getMessages(goalId, { conversationId, beforeId, limit: HISTORY_PAGE_SIZE })
      if (version !== revision || client !== store.api || contextKey !== key.value) return
      messages.value = mergeMessagePage(messages.value, page.messages, true)
      hasMore.value = page.hasMore
      beforeId = page.beforeId
    } catch (e) {
      if (version === revision && contextKey === key.value) olderError.value = e.message || '更早的消息加载失败，请重试。'
    } finally { if (version === revision) loadingOlder.value = false }
  }

  function reset() {
    ++revision
    latestTask = null
    loaded = false; beforeId = ''
    messages.value = []
    hasMore.value = false; loading.value = false; loadingOlder.value = false
    error.value = ''; olderError.value = ''
  }
  // 分页合并无法表达删除，服务端确认删除后直接从本地列表移除。
  function removeMessage(id) {
    messages.value = messages.value.filter(message => message.id !== id)
  }
  // 重试被拒绝时，本地可能已经去掉了仍然保存着的后续消息，需要从已保存的最新一页重新加载。
  function reload() {
    reset()
    return enabled.value ? refreshLatest() : Promise.resolve()
  }

  watch(key, () => {
    reset()
    if (enabled.value) refreshLatest()
  }, { immediate: true })
  watch(enabled, open => { if (open && !loaded) refreshLatest() })
  onScopeDispose(() => { ++revision })
  return { key, messages, hasMore, loading, loadingOlder, error, olderError, refreshLatest, loadOlder, removeMessage, reload }
}
