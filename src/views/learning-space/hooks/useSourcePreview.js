import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'

// Keep the current excerpt readable until navigation succeeds. Every move,
// including going back, revalidates the goal-bound source through the API.
export function useSourcePreview({ store, goal }) {
  const preview = shallowRef(null)
  const busy = ref(false)
  const error = ref('')
  const previousRequests = ref([])
  const key = computed(() => `${store.sessionId}:${goal.value?.id || ''}`)
  let revision = 0
  let lastAttempt = null

  function close() {
    ++revision
    preview.value = null
    busy.value = false
    error.value = ''
    previousRequests.value = []
    lastAttempt = null
  }

  async function load(request, direction = 'open') {
    const goalId = goal.value?.id
    if (!goalId || (direction !== 'open' && busy.value)) return
    const client = store.api
    const context = key.value
    const version = ++revision
    const plain = JSON.parse(JSON.stringify(request))
    const previous = preview.value
    if (direction === 'open') {
      previousRequests.value = []
      preview.value = { goalId, request: plain, chunks: [] }
    }
    lastAttempt = { request: plain, direction }
    busy.value = true
    error.value = ''
    const active = () => version === revision && context === key.value && client === store.api
    try {
      const result = await client.readSource(goalId, plain)
      if (!active()) return
      if (direction === 'next' && previous) previousRequests.value.push(previous.request)
      if (direction === 'back') previousRequests.value.pop()
      preview.value = { ...result, goalId, request: plain }
      lastAttempt = null
    } catch (cause) {
      if (active()) {
        const prefix = direction === 'open' ? '' : `${direction === 'next' ? '下一段' : '上一段'}读取失败，当前片段已保留。`
        error.value = prefix + (cause.message || '资料暂时无法读取，请重试。')
      }
    } finally {
      if (active()) busy.value = false
    }
  }

  function next() {
    const current = preview.value
    if (!current || (!current.next && !current.nextCursor)) return
    return load({ ...current.request, ...current.next, ...(current.nextCursor ? { cursor: current.nextCursor } : {}) }, 'next')
  }
  function back() {
    const request = previousRequests.value.at(-1)
    if (request) return load(request, 'back')
  }
  function retry() {
    if (lastAttempt) return load(lastAttempt.request, lastAttempt.direction)
  }

  watch([key, () => store.api], close, { flush: 'sync' })
  onScopeDispose(close)
  return { preview, busy, error, canBack: computed(() => previousRequests.value.length > 0), open: request => load(request), next, back, retry, close }
}
