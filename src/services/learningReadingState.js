const tabs = new Set(['lecture', 'notes', 'quiz', 'review', 'evidence'])
const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {}
const position = value => Number.isFinite(value) ? Math.max(0, value) : 0
const splitRatio = value => Number.isFinite(value) ? Math.min(70, Math.max(30, Math.round(value))) : 50

// Only navigation and presentation preferences belong here. Never persist
// note/chat drafts, provider settings, learning content, or demo data here.
export function createReadingState({ storage = null, key = '' } = {}) {
  let memory = { goals: {} }
  let backing = storage
  function read() {
    try {
      const saved = backing?.getItem(key)
      if (saved) memory = object(JSON.parse(saved))
    } catch { backing = null /* Storage restrictions must not prevent learning. */ }
    return memory
  }
  function write(state) {
    memory = state
    try { backing?.setItem(key, JSON.stringify(state)) } catch { backing = null /* Keep the in-memory fallback. */ }
  }
  function goalState(goalId) { return object(object(read().goals)[goalId]) }
  return {
    lastGoalId() { return String(read().goalId || '') },
    selectGoal(goalId) { write({ ...read(), goalId }) },
    goalView(goal) {
      const saved = goalState(goal?.id)
      return {
        nodeId: goal?.nodes?.find(node => node.id === saved.nodeId)?.id || goal?.nodes?.[0]?.id || '',
        tab: tabs.has(saved.tab) && (saved.tab !== 'review' || goal?.learning_mode === 'review') ? saved.tab : 'lecture',
      }
    },
    scrollTop(goalId, nodeId, tab) {
      return position(object(goalState(goalId).positions)[JSON.stringify([nodeId, tab])])
    },
    remember({ goalId, nodeId, tab, scrollTop }) {
      if (!goalId || !nodeId || !tabs.has(tab)) return
      const state = read()
      const previous = goalState(goalId)
      write({
        ...state, goalId,
        goals: {
          ...object(state.goals),
          [goalId]: { ...previous, nodeId, tab, positions: { ...object(previous.positions), [JSON.stringify([nodeId, tab])]: position(scrollTop) } },
        },
      })
    },
    documentView(goalId) {
      return object(goalState(goalId).documents)
    },
    rememberDocument(goalId, documentId, patch = {}) {
      if (!goalId || !documentId) return
      const state = read()
      const previous = goalState(goalId)
      const documents = object(previous.documents)
      const priorDocument = object(documents[documentId])
      write({
        ...state, goalId,
        goals: {
          ...object(state.goals),
          [goalId]: {
            ...previous,
            documents: {
              ...documents,
              [documentId]: {
                primaryScrollTop: position(patch.primaryScrollTop ?? priorDocument.primaryScrollTop),
                secondaryScrollTop: position(patch.secondaryScrollTop ?? priorDocument.secondaryScrollTop),
                sourceMode: patch.sourceMode === undefined ? priorDocument.sourceMode === true : patch.sourceMode === true,
                secondaryDocumentId: String(patch.secondaryDocumentId ?? priorDocument.secondaryDocumentId ?? ''),
                splitRatio: splitRatio(patch.splitRatio ?? priorDocument.splitRatio),
              },
            },
          },
        },
      })
    },
  }
}
