import { defineStore } from 'pinia'
import { computed, reactive, ref, shallowRef } from 'vue'
import { createLearningSpaceDemo } from '../services/learningSpaceDemo.js'
import { getWorkspaceStorageKey } from '../utils/workspaceStorage.js'
import { createReadingState } from '../services/learningReadingState.js'

export const useLearningSpaceStore = defineStore('learningSpace', () => {
  const goals = ref([])
  const currentGoalId = ref('')
  const loading = ref(false)
  const error = ref('')
  const demoBackend = shallowRef(null)
  const sessionId = ref(0)
  const isDemo = computed(() => !!demoBackend.value)
  const api = computed(() => demoBackend.value?.api || window.electronAPI.learningSpace)
  const chatEvents = computed(() => demoBackend.value?.chat || window.electronAPI.chat)
  const currentGoal = computed(() => goals.value.find(goal => goal.id === currentGoalId.value) || null)
  const plain = value => JSON.parse(JSON.stringify(value))
  let selectionRevision = 0
  let loadRevision = 0
  let realState = null
  let demoDismissed = false
  let realViewState, realViewKey
  let demoViewState = createReadingState()
  const realGoalFilters = reactive({ status: 'all', search: '' })
  const demoGoalFilters = reactive({ status: 'all', search: '' })
  const goalFilters = computed(() => isDemo.value ? demoGoalFilters : realGoalFilters)
  const tutorDrafts = new Map()
  const pathPreparationDrafts = new Map()
  const learningDocumentDrafts = new Map()
  const learningDocumentDraftScope = () => isDemo.value ? `demo:${sessionId.value}` : `workspace:${getWorkspaceStorageKey('learning-document-drafts')}`
  const learningDocumentDraftKey = (goalId, documentId) => `${learningDocumentDraftScope()}:${goalId}:${documentId}`
  const getPathPreparationDraft = key => pathPreparationDrafts.get(key)
  const setPathPreparationDraft = (key, draft) => pathPreparationDrafts.set(key, plain(draft))
  const getLearningDocumentDraft = (goalId, documentId) => learningDocumentDrafts.get(learningDocumentDraftKey(goalId, documentId)) || null
  const getLearningDocumentViewState = (goalId, documentId) => getViewState().documentView(goalId)?.[documentId] || null
  const setLearningDocumentViewState = (goalId, documentId, patch) => getViewState().rememberDocument(goalId, documentId, plain(patch))
  const hasLearningDocumentDrafts = goalId => {
    const prefix = `${learningDocumentDraftScope()}:${goalId}:`
    for (const key of learningDocumentDrafts.keys()) if (key.startsWith(prefix)) return true
    return false
  }
  function setLearningDocumentDraft(goalId, documentId, draft) {
    const key = learningDocumentDraftKey(goalId, documentId)
    if (!draft || draft.content === draft.baseContent) learningDocumentDrafts.delete(key)
    else learningDocumentDrafts.set(key, { content: String(draft.content ?? ''), baseContent: String(draft.baseContent ?? '') })
  }
  const getTutorDraft = key => tutorDrafts.get(key)
  const setTutorDraft = (key, draft) => {
    if (!draft.text && !draft.agentId && !draft.teachingMode && !(draft.attachments || []).length) tutorDrafts.delete(key)
    else tutorDrafts.set(key, { ...draft })
  }
  async function sessionAction(method, goalId, ...args) { return mergeGoal(await call(method, goalId, ...args)) }

  function getViewState() {
    if (isDemo.value) return demoViewState
    const key = getWorkspaceStorageKey('learning-space:view:v1')
    if (key !== realViewKey) {
      let storage
      try { storage = window.localStorage } catch { /* In-memory navigation still works. */ }
      realViewState = createReadingState({ storage, key })
      realViewKey = key
    }
    return realViewState
  }

  async function autoEnterDemo(enabled = false) {
    if (!enabled || demoDismissed || isDemo.value || loading.value || error.value || goals.value.length) return false
    await enterDemo()
    return true
  }

  async function call(method, ...args) {
    const session = sessionId.value
    const client = api.value
    const result = await client[method](...args)
    if (session !== sessionId.value || client !== api.value) throw new Error('学习空间数据已切换，请重试。')
    return result
  }

  function mergeGoal(goal) {
    const index = goals.value.findIndex(item => item.id === goal.id)
    if (index >= 0) goals.value[index] = goal
    return goal
  }

  async function load() {
    const session = sessionId.value
    const revision = ++loadRevision
    loading.value = true; error.value = ''
    try {
      const result = await call('list')
      if (revision !== loadRevision) return
      goals.value = result
      if (!goals.value.some(goal => goal.id === currentGoalId.value)) {
        const remembered = getViewState().lastGoalId()
        currentGoalId.value = goals.value.find(goal => goal.id === remembered)?.id || goals.value[0]?.id || ''
      }
    } catch (e) {
      if (session === sessionId.value && revision === loadRevision) error.value = e.message || String(e)
    } finally {
      if (session === sessionId.value && revision === loadRevision) loading.value = false
    }
  }
  async function select(id, { remember = true } = {}) {
    const revision = ++selectionRevision
    const goal = await call('get', id)
    if (goal?.id !== id) throw new Error('学习目标不存在')
    if (revision === selectionRevision) {
      if (goals.value.some(item => item.id === id)) mergeGoal(goal)
      else goals.value.push(goal)
      currentGoalId.value = id
      if (remember) getViewState().selectGoal(id)
    }
    return goal
  }
  async function createGoal(data) { const goal = await call('createGoal', plain(data)); ++selectionRevision; goals.value.unshift(goal); currentGoalId.value = goal.id; return goal }
  async function refresh(id = currentGoalId.value) { if (id) return mergeGoal(await call('get', id)); return load() }
  async function saveLearningDocument(goalId, document, content) {
    const scope = learningDocumentDraftScope()
    const { node_id: nodeId, documentId, content_hash: expectedHash } = document
    const result = documentId
      ? await call('saveDocument', goalId, nodeId, documentId, content, expectedHash)
      : await call('updateNode', goalId, nodeId, { lecture: content, lectureHash: expectedHash })
    if (scope !== learningDocumentDraftScope()) throw new Error('工作区已切换。')
    const id = documentId || result.documentId
    const hash = documentId ? result.content_hash : result.lectureHash
    const goal = goals.value.find(item => item.id === goalId)
    const node = goal?.nodes.find(item => item.id === nodeId)
    if (!id || !hash || !node) throw new Error('无法确认保存结果，请重新打开讲义。')
    const updated = { id, documentId: id, content, content_hash: hash, status: 'available', missing: false }
    const existing = goal.documents?.find(item => item.id === id)
    if (existing) Object.assign(existing, updated)
    else {
      goal.documents ||= []
      goal.documents.push({ ...updated, node_id: nodeId, node_title: node.title, use_type: 'primary_lecture',
        created_goal_id: goalId, created_node_id: nodeId, usage_count: 1 })
    }
    Object.assign(node, { documentId: id, lecture: content, lectureHash: hash, documentMissing: false })
    return updated
  }
  async function updateGoal(id, patch) { return mergeGoal(await call('updateGoal', id, plain(patch))) }
  async function searchConcepts(goalId, query, limit = 20) { return call('searchConcepts', goalId, query, limit) }
  async function createNode(goalId, data) { const node = await call('createNode', goalId, plain(data)); await refresh(goalId); return node }
  async function savePathDraft(goalId, nodes, confirmation) { return call('savePathDraft', goalId, plain(nodes), confirmation ? plain(confirmation) : undefined) }
  async function updateNode(goalId, nodeId, patch) { const node = await call('updateNode', goalId, nodeId, plain(patch)); await refresh(goalId); return node }
  async function deleteNode(goalId, nodeId) { await call('deleteNode', goalId, nodeId); await refresh(goalId) }
  async function addEdge(goalId, from, to) { const edges = await call('addEdge', goalId, from, to); await refresh(goalId); return edges }
  async function removeEdge(goalId, from, to) { const edges = await call('removeEdge', goalId, from, to); await refresh(goalId); return edges }
  async function reorderNodes(goalId, ids) { const nodes = await call('reorderNodes', goalId, plain(ids)); await refresh(goalId); return nodes }
  async function saveNote(goalId, nodeId, data) { return call('saveNote', goalId, nodeId, plain(data)) }
  async function createNoteFolder(goalId, data) { return call('createNoteFolder', goalId, plain(data)) }
  async function updateUserMessage(goalId, messageId, content) { return call('updateUserMessage', goalId, messageId, content) }
  async function deleteGoal(id) { await call('deleteGoal', id); goals.value = goals.value.filter(goal => goal.id !== id); if (currentGoalId.value === id) currentGoalId.value = goals.value[0]?.id || '' }

  async function enterDemo() {
    if (isDemo.value) return
    realState = { goals: goals.value, currentGoalId: currentGoalId.value, error: error.value }
    ++sessionId.value; ++selectionRevision; ++loadRevision
    demoBackend.value = createLearningSpaceDemo()
    demoViewState = createReadingState()
    Object.assign(demoGoalFilters, { status: 'all', search: '' })
    goals.value = []; currentGoalId.value = ''; error.value = ''; loading.value = false
    await load()
  }

  function exitDemo() {
    if (!isDemo.value) return
    demoDismissed = true
    ++sessionId.value; ++selectionRevision; ++loadRevision
    demoBackend.value.dispose()
    demoBackend.value = null
    goals.value = realState?.goals || []
    currentGoalId.value = realState?.currentGoalId || ''
    error.value = realState?.error || ''
    loading.value = false
    realState = null
  }

  return { goals, currentGoalId, currentGoal, loading, error, api, chatEvents, isDemo, sessionId, goalFilters, getViewState, getTutorDraft, setTutorDraft, getPathPreparationDraft, setPathPreparationDraft, getLearningDocumentDraft, setLearningDocumentDraft, getLearningDocumentViewState, setLearningDocumentViewState, hasLearningDocumentDrafts, saveLearningDocument, sessionAction, enterDemo, exitDemo, autoEnterDemo, load, select, createGoal, refresh, updateGoal, searchConcepts, createNode, savePathDraft, updateNode, deleteNode, reorderNodes, addEdge, removeEdge, saveNote, createNoteFolder, updateUserMessage, deleteGoal }
})
