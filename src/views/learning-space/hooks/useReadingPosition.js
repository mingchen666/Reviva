import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'

export function resolveReadingEntry(goal, requestedNodeId, saved) {
  const node = goal?.nodes?.find(item => item.id === String(requestedNodeId || ''))
  return node ? { nodeId: node.id, tab: 'lecture' } : saved
}

export function useReadingPosition({ store, goal, selectedNodeId, contentTab, view, readerEl, layoutPending, initialNodeId }) {
  let active = null
  let revision = 0
  let timer
  let appliedEntryNodeId = ''
  function remember() {
    clearTimeout(timer)
    if (!active?.ready || !active.visible || !readerEl.value) return
    active.state.remember({ ...active, scrollTop: readerEl.value.scrollTop })
  }
  function onScroll() {
    clearTimeout(timer)
    timer = setTimeout(remember, 500)
  }
  function interruptRestore() { ++revision; if (active) active.ready = true }

  async function restore() {
    const target = active
    if (!target?.visible || target.ready || layoutPending?.value) return
    const current = ++revision
    const top = target.state.scrollTop(target.goalId, target.nodeId, target.tab)
    await nextTick()
    // Wait for the tab to have layout. User input cancels the pending frame.
    requestAnimationFrame(() => {
      if (current !== revision || active !== target || layoutPending?.value || !readerEl.value) return
      readerEl.value.scrollTop = top
      target.ready = true
      target.state.remember({ ...target, scrollTop: readerEl.value.scrollTop })
    })
  }

  watch([() => store.sessionId, () => goal.value?.id, selectedNodeId, contentTab, view, () => initialNodeId?.value || ''], () => {
    const changedGoal = active?.goalId !== goal.value?.id || active?.session !== store.sessionId
    const requestedNodeId = String(initialNodeId?.value || '')
    const requestedNode = goal.value?.nodes?.find(node => node.id === requestedNodeId)
    const requestedNewEntry = !!requestedNode && requestedNodeId !== appliedEntryNodeId
    const node = goal.value?.nodes?.find(node => node.id === selectedNodeId.value)
    const nextKey = JSON.stringify([store.sessionId, goal.value?.id, node?.id, contentTab.value, view.value])
    if (active?.key === nextKey && !requestedNewEntry) return
    remember()
    const state = store.getViewState()
    if (requestedNewEntry) {
      const entry = resolveReadingEntry(goal.value, requestedNodeId, state.goalView(goal.value))
      selectedNodeId.value = entry.nodeId
      contentTab.value = entry.tab
      appliedEntryNodeId = requestedNodeId
    } else if (changedGoal) {
      const saved = state.goalView(goal.value)
      selectedNodeId.value = saved.nodeId
      contentTab.value = saved.tab
    } else if (!node) selectedNodeId.value = goal.value?.nodes?.[0]?.id || ''
    active = {
      key: JSON.stringify([store.sessionId, goal.value?.id, selectedNodeId.value, contentTab.value, view.value]),
      state, session: store.sessionId, goalId: goal.value?.id, nodeId: selectedNodeId.value,
      tab: contentTab.value, visible: view.value === 'learn', ready: false,
    }
    if (active.goalId) state.selectGoal(active.goalId)
    restore()
  }, { immediate: true })
  if (layoutPending) watch(layoutPending, pending => { if (!pending) restore() })
  onMounted(() => window.addEventListener('pagehide', remember))
  onBeforeUnmount(() => { remember(); ++revision; clearTimeout(timer); window.removeEventListener('pagehide', remember) })
  return { onScroll, interruptRestore, remember }
}
