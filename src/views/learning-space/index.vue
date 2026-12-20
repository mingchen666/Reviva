<script setup>
import { computed, defineAsyncComponent, defineComponent, h, nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, RouterLink, useRoute, useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useLearningSpaceStore } from '@/stores/learningSpace'
import { useSettingsStore } from '@/stores/settings'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import '@/styles/markdown-content.css'
import './styles/learning-space.css'
import './styles/learning-goals.css'
import './styles/learning-goal-flow.css'
import LearningPathSidebar from './components/LearningPathSidebar.vue'
import LearningTutorPanel from './components/LearningTutorPanel.vue'
import LearningTooltip from './components/LearningTooltip.vue'
import LearningTutorToggle from './components/LearningTutorToggle.vue'
import LearningSelect from './components/LearningSelect.vue'
import LearningSelectionActions from './components/LearningSelectionActions.vue'
import LearningDocumentWorkspace from './components/LearningDocumentWorkspace.vue'
import LearningPanelLoading from './components/LearningPanelLoading.vue'
import LearningTopologyLoading from './components/LearningTopologyLoading.vue'
import { useReadingPosition } from './hooks/useReadingPosition'
import { useSourcePreview } from './hooks/useSourcePreview.js'
import { goalLocation } from './utils/goalNavigation'

import { useLearningLayout } from './hooks/useLearningLayout.js'
import { useLearningModels } from './hooks/useLearningModels.js'
import { useLearningReview } from './hooks/useLearningReview.js'
import { useLearningQuiz } from './hooks/useLearningQuiz.js'
import { useLearningNotes } from './hooks/useLearningNotes.js'
import { useLearningDocumentEdits } from './hooks/useLearningDocumentEdits.js'
import { useLearningTutor } from './hooks/useLearningTutor.js'
import { useLearningPath } from './hooks/useLearningPath.js'
import { cleanErrorMessage } from './utils/learningErrors.js'
import { createLearningDocumentLink, mergeDocumentAnchor } from '@/utils/learningDocumentRenderer.js'

const createPanelLoadingComponent = label => defineComponent({
  setup() {
    return () => h(LearningPanelLoading, { label })
  },
})
const lazyLearningPanel = (loader, label) => defineAsyncComponent({
  loader, loadingComponent: createPanelLoadingComponent(label), delay: 120,
})
const LearningTopology = defineAsyncComponent({
  loader: () => import('./components/LearningTopology.vue'),
  loadingComponent: LearningTopologyLoading,
  delay: 120,
})
const LearningTopologyInspector = defineAsyncComponent(() => import('./components/LearningTopologyInspector.vue'))
const LearningQuiz = lazyLearningPanel(() => import('./components/LearningQuiz.vue'), '正在加载小测…')
const LearningReviewPanel = lazyLearningPanel(() => import('./components/LearningReviewPanel.vue'), '正在加载待复习内容…')
const LearningEvidencePanel = lazyLearningPanel(() => import('./components/LearningEvidencePanel.vue'), '正在加载学习记录…')
const LearningPathPlanner = lazyLearningPanel(() => import('./components/LearningPathPlanner.vue'), '正在加载学习路径…')
const LearningNodeEditorDialog = defineAsyncComponent(() => import('./components/LearningNodeEditorDialog.vue'))
const LearningReflectionDialog = defineAsyncComponent(() => import('./components/LearningReflectionDialog.vue'))
const LearningSpaceDialog = defineAsyncComponent(() => import('./components/LearningSpaceDialog.vue'))
const LearningSourcePreviewDialog = defineAsyncComponent(() => import('./components/LearningSourcePreviewDialog.vue'))
const LearningPathDraftDialog = defineAsyncComponent(() => import('./components/LearningPathDraftDialog.vue'))
const LearningPathPreparation = defineAsyncComponent(() => import('./components/LearningPathPreparation.vue'))
const LearningNotes = lazyLearningPanel(() => import('./components/LearningNotes.vue'), '正在加载笔记…')
const LearningNoteList = lazyLearningPanel(() => import('./components/LearningNoteList.vue'), '正在加载笔记…')
const LearningNoteFolderDialog = defineAsyncComponent(() => import('./components/LearningNoteFolderDialog.vue'))

const props = defineProps({
  goal: { type: Object, required: true },
  goalLoading: { type: Boolean, default: false },
  returnState: { type: Object, default: null },
})
const emit = defineEmits(['remember-reader'])
const store = useLearningSpaceStore()
const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const settingsStore = useSettingsStore()
const message = useMessage()
const messageBox = useMessageBox()
const isDark = computed(() => appStore.isDark)
const fieldClass = computed(() => [
  'w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition-colors focus:ring-2 focus:ring-brand-500/14',
  isDark.value
    ? 'border-bdr bg-d2 text-wt-main placeholder:text-wt-dim focus:border-brand-400'
    : 'border-bdrL bg-l1 text-lt-main placeholder:text-lt-aux focus:border-brand-500',
].join(' '))
const goal = computed(() => props.goal)
const entryNodeId = computed(() => String(route.query.nodeId || ''))
const returnState = props.returnState
const returningQuiz = returnState?.quizNodeId === store.getViewState().goalView(props.goal).nodeId ? returnState : null
const view = ref(returnState?.view || 'learn')
const topologyOpened = ref(view.value === 'topology')
const pathPreparationMounted = ref(false)
const contentTab = ref('lecture')
const selectedNodeId = ref('')
const nodes = computed(() => goal.value?.nodes || [])
const selectedNode = computed(() => nodes.value.find(node => node.id === selectedNodeId.value) || nodes.value[0] || null)
const nodeIndex = computed(() => nodes.value.findIndex(node => node.id === selectedNode.value?.id))
const pendingAction = ref('')
const goalHeadingEl = ref(null)
const chapterActionsEl = ref(null)
const chapterActionsStyle = ref({})
const chapterTitleEl = ref(null)
const documentReaderEl = ref(null)
const documentWorkspace = ref(null)
const documentEdits = useLearningDocumentEdits(store, props.goal.id)
const selectedConcept = ref('')
const selectionAnchor = ref(null)
const showNodeEdit = ref(false)
const returningToConcept = ref(false)
const nodeDraft = ref({ title: '', summary: '', lecture: '', status: 'not_started' })
const nodeEditorSnapshot = ref('')
const showEvidence = ref(false)
const reflectionDraft = ref({ state: 'understood', quote: '' })
const topology = ref(null)
const topologyLoading = ref(false)
const topologyNodeId = ref(returnState?.topologyNodeId || '')
const openingTopologyLecture = ref(false)
const openingTopologyResource = ref(false)
const topologyStudyItems = ref({ goalId: '', nodeId: '', loading: false, error: '', notes: 0, attempts: 0 })
let topologyStudyRevision = 0
const showRelationManager = ref(false)
const relationParentId = ref('')
const relationChildId = ref('')
const relationError = ref('')
let disposed = false

const {
  tutorOpen, compactWorkspace, compactPathOverlay, pathOpen, pathWidth, quizTutorOpen, quizPathOpen, inQuiz, tutorVisible, tutorTransitionEnabled, pathVisible,
  pathVisibilityChangedByUser, pathLayoutReady, workspaceEl, tutorPanelEl, tutorToggleEl, pathPanelEl, pathToggleEl,
  toggleTutor, openTutor, togglePathLayout, resizePath,
} = useLearningLayout({ goal, view, contentTab, returnState })
const tutorMounted = ref(tutorVisible.value)
watch(tutorVisible, visible => { if (visible) tutorMounted.value = true })
const pathOverlayOpen = computed(() => view.value === 'learn' && compactPathOverlay.value && pathVisible.value && nodes.value.length > 0 && !tutorVisible.value)
const tutorOverlayOpen = computed(() => compactWorkspace.value && tutorVisible.value)
const { agents, hasPathModel, modelRequest } = useLearningModels({ store, goal, settingsStore })
const {
  reviewItems, selectedReviewNodes, reviewScopeText, reviewItemsBusy, reviewItemsError, reviewScopeDirty,
  loadReviewItems, confirmReviewScope, clearReviewItem, askReviewItem, jumpToReviewNode,
} = useLearningReview({ store, goal, nodes, runAction, prepareTutorDraft, selectNode, contentTab })
const {
  quiz, quizAnswers, quizResult, quizQuestionIndex, quizAttempts, quizAttemptsLoading, quizAttemptsError, quizBusy, quizError, quizSubmitError, quizPanel, quizAnsweredCount, loadQuizAttempts,
  resetQuiz, answerQuizQuestion, askQuizQuestion, generateQuiz, submitQuiz,
} = useLearningQuiz({ store, goal, selectedNode, returningQuiz, inQuiz, pendingAction, modelRequest, runAction, loadReviewItems, prepareTutorDraft })
const readerEl = computed(() => quizPanel.value?.reader ?? documentReaderEl.value)
const {
  noteLoading, noteDraft, noteMode, noteView, noteSearch, noteLoadError, noteList, noteSaved,
  noteFolders, noteFoldersLoading, noteFoldersError, noteFolderName, showNoteFolderCreate,
  noteLocationOpen, pendingNoteFolder, noteFolderError, noteFolderOptions, noteFolder,
  replaceNoteDraft, openNoteLocation, closeNoteLocation, confirmNoteLocation, loadNoteFolders,
  openNoteFolderCreate, closeNoteFolderCreate, createNoteFolder, confirmDiscardNote,
  loadNotes, refreshTutorNotes, selectNote, createNoteDraft, returnToNoteList, saveNote,
} = useLearningNotes({ store, goal, selectedNode, contentTab, view, readerEl, pendingAction, runAction, actionInProgress })
const {
  chatText, chatAttachments, tutorComposerError, chatBusy, chatStopping, chatCanStop,
  editingTutorMessageId, savingTutorMessageId, tutorMessageEditError, temporaryAgentId, temporaryTeachingMode,
  sessionsBusy, sessionsError, sessionAction, tutorHistory, chatMessages,
  historyHasMore, historyLoading, historyLoadingOlder, historyError, historyOlderError, historyKey,
  sendChat, stopChat, addTutorAttachment, removeTutorAttachment, handleTutorPaste, handleTutorDrop, readTutorAttachment,
  copyTutorMessage, editTutorMessage, cancelTutorMessageEdit, saveTutorMessageEdit, deleteTutorMessage, retryTutorMessage, exportTutorMarkdown,
} = useLearningTutor({ store, goal, selectedNode, tutorVisible, tutorPanelEl, modelRequest, runAction, actionInProgress, refreshTutorNotes })
const {
  pathDraft, pathReview, pathDraftVisible, pathDraftSaveError, pathBusy, pathProgress,
  pathCancelling, pathCancelled, pathError, pathNeedsReload, pathRequest, preparation,
  openPreparation: openPathPreparation, cancelPath, retryPathRefresh, savePathDraft, closePathDraft,
} = useLearningPath({ store, goal, nodes, selectedNodeId, returnState, pendingAction, modelRequest, hasPathModel, runAction, loadNotes })
async function openPreparation() {
  pathPreparationMounted.value = true
  await nextTick()
  return openPathPreparation()
}

const pathGeneration = computed(() => ({
  busy: pathBusy.value, progress: pathProgress.value, hasModel: hasPathModel.value,
  error: pathError.value, cancelling: pathCancelling.value, cancelled: pathCancelled.value,
  needsReload: pathNeedsReload.value, canCancel: !!store.api.cancelPath,
}))

const edges = computed(() => goal.value?.edges || [])
const topologyNode = computed(() => nodes.value.find(node => node.id === topologyNodeId.value) || selectedNode.value)
watch(view, nextView => { if (nextView === 'topology') topologyOpened.value = true }, { flush: 'sync' })
watch([contentTab, view, () => store.api, () => store.sessionId, () => goal.value?.id], ([tab, currentView]) => {
  if (tab === 'review' || currentView === 'topology') loadReviewItems()
}, { immediate: true })
watch([contentTab, () => store.api, () => store.sessionId, () => goal.value?.id, () => selectedNode.value?.id], ([tab]) => {
  if (tab === 'evidence') loadQuizAttempts()
}, { immediate: true })
watch(quizPanel, panel => {
  if (panel && inQuiz.value) panel.focusHeading()
})
watch(selectedNodeId, (id, previous) => { if (previous) topologyNodeId.value = id })
watch([view, () => goal.value?.id, () => topologyNode.value?.id], async ([currentView, goalId, nodeId]) => {
  const revision = ++topologyStudyRevision
  if (currentView !== 'topology' || !goalId || !nodeId) {
    topologyStudyItems.value = { goalId: goalId || '', nodeId: nodeId || '', loading: false, error: '', notes: 0, attempts: 0 }
    return
  }
  const api = store.api
  topologyStudyItems.value = { goalId, nodeId, loading: true, error: '', notes: 0, attempts: 0 }
  try {
    const [notes, attempts] = await Promise.all([api.listNotes(goalId, nodeId), api.listAttempts(goalId, nodeId)])
    if (disposed || revision !== topologyStudyRevision || api !== store.api || goalId !== goal.value?.id || nodeId !== topologyNode.value?.id) return
    topologyStudyItems.value = { goalId, nodeId, loading: false, error: '', notes: notes.length, attempts: attempts.length }
  } catch {
    if (!disposed && revision === topologyStudyRevision && api === store.api && goalId === goal.value?.id && nodeId === topologyNode.value?.id) {
      topologyStudyItems.value = { goalId, nodeId, loading: false, error: 'unavailable', notes: 0, attempts: 0 }
    }
  }
}, { immediate: true })
const nodeLabels = computed(() => new Map(nodes.value.map(node => [node.id, node.title])))
const hasSelectedRelation = computed(() => edges.value.some(edge =>
  edge.from_node_id === relationParentId.value && edge.to_node_id === relationChildId.value))
const canAddRelation = computed(() => relationParentId.value && relationChildId.value
  && relationParentId.value !== relationChildId.value && !hasSelectedRelation.value)
watch([relationParentId, relationChildId], () => { relationError.value = '' })

const { preview: sourcePreview, busy: sourcePreviewBusy, error: sourcePreviewError, canBack: sourcePreviewCanBack, open: previewSource, next: nextSourcePreview, back: previousSourcePreview, retry: retrySourcePreview, close: closeSourcePreview } = useSourcePreview({ store, goal })
const relationSelectOptions = computed(() => nodes.value.map(node => ({ value: node.id, label: node.title })))
const parentSelectOptions = computed(() => [{ value: '', label: '无前置节点' }, ...nodes.value.filter(node => node.id !== nodeDraft.value.id).map(node => ({ value: node.id, label: node.title }))])

const nodeEvidence = computed(() => (goal.value?.evidence || []).filter(item => item.node_id === selectedNode.value?.id))
const contentTabs = computed(() => [
  { id: 'lecture', label: '讲义', icon: 'ri-book-open-line' },
  { id: 'notes', label: `笔记${noteList.value.length ? ` · ${noteList.value.length}` : ''}`, icon: 'ri-booklet-line' },
  { id: 'quiz', label: '小测', icon: 'ri-questionnaire-line' },
  ...(goal.value?.learning_mode === 'review' || contentTab.value === 'review' ? [{ id: 'review', label: `待复习${reviewItems.value.length ? ` · ${reviewItems.value.length}` : ''}`, icon: 'ri-loop-left-line' }] : []),
  { id: 'evidence', label: '学习记录', icon: 'ri-chat-check-line' },
])
const availableGoalDocuments = computed(() => {
  const seen = new Set()
  return (goal.value?.documents || []).filter(document => {
    if (!document?.id || !document?.node_id || seen.has(document.id)) return false
    seen.add(document.id)
    return true
  })
})
const goalDocumentsReplacePath = computed(() => {
  if (!nodes.value.length || availableGoalDocuments.value.length !== nodes.value.length) return false
  const pathNodeIds = new Set(nodes.value.map(node => node.id))
  const documentNodeIds = availableGoalDocuments.value.map(document => document.node_id)
  return pathNodeIds.size === nodes.value.length
    && new Set(documentNodeIds).size === nodes.value.length
    && documentNodeIds.every(nodeId => pathNodeIds.has(nodeId))
    && availableGoalDocuments.value.every(document => document.use_type === 'primary_lecture')
})
const currentGoalDocument = computed(() => availableGoalDocuments.value.find(document => document.id === selectedNode.value?.documentId)
  || availableGoalDocuments.value.find(document => document.node_id === selectedNode.value?.id && document.use_type === 'primary_lecture')
  || availableGoalDocuments.value.find(document => document.node_id === selectedNode.value?.id)
  || null)
const goalDocumentOptions = computed(() => availableGoalDocuments.value.map(document => ({
  value: document.id,
  label: document.node_title || nodes.value.find(node => node.id === document.node_id)?.title || '学习讲义',
})))
const showGoalDocumentSelector = computed(() => !goalDocumentsReplacePath.value && goalDocumentOptions.value.length > 1)

function selectGoalDocument(documentId) {
  const document = availableGoalDocuments.value.find(item => item.id === documentId)
  const node = nodes.value.find(item => item.id === document?.node_id)
  if (node && node.id !== selectedNode.value?.id) selectNode(node)
}

function positionChapterActions(event) {
  const trigger = event.currentTarget.getBoundingClientRect()
  chapterActionsStyle.value = {
    top: trigger.bottom + 6 + 'px',
    right: window.innerWidth - trigger.right + 'px',
  }
}

function editChapter(branch = false) {
  chapterActionsEl.value?.hidePopover()
  if (branch) startBranch()
  else openNodeEdit(selectedNode.value)
}

async function confirmCloseEditor(dirty = true) {
  if (!dirty) return true
  return messageBox.confirm({ title: '放弃当前编辑？', message: '尚未保存的内容将被丢弃。', confirmText: '放弃编辑', cancelText: '继续编辑', variant: 'warning' })
}

function closeNodeEditor() { return confirmCloseEditor(JSON.stringify(nodeDraft.value) !== nodeEditorSnapshot.value) }

function onContentTabKey(event) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const tabs = contentTabs.value
  const current = tabs.findIndex(tab => tab.id === contentTab.value)
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
  const tablist = event.currentTarget
  contentTab.value = tabs[index].id
  nextTick(() => tablist?.querySelectorAll('[role="tab"]')[index]?.focus())
}

function actionInProgress() {
  if (!pendingAction.value && !pathBusy.value && !quizBusy.value && !sessionsBusy.value && !savingTutorMessageId.value) return false
  message.info('正在处理当前操作，请稍候。')
  return true
}

async function runAction(name, action, fallback) {
  if (pendingAction.value) return
  pendingAction.value = name
  try { return await action() } catch (error) { message.error(cleanErrorMessage(error, fallback)) } finally { pendingAction.value = '' }
}

async function canLeaveEdits() {
  if (actionInProgress()) return false
  if (chatBusy.value) { message.info('导师正在回复，请等这一轮结束后再切换目标或离开。'); return false }
  await documentEdits.flush()
  const hasDocumentDraft = store.hasLearningDocumentDrafts(goal.value.id)
  const hasUnsaved = !noteSaved.value || !!noteFolderName.value.trim() || showNodeEdit.value || pathDraftVisible.value || showEvidence.value || hasDocumentDraft
  if (!hasUnsaved) return true
  return messageBox.confirm({
    title: '还有内容没有保存',
    message: hasDocumentDraft
      ? '未保存的讲义编辑只保留在本次应用会话的内存中，尚未写入正式文件；其他未保存表单可能会丢失。要继续离开吗？'
      : '未保存的笔记或表单会丢失。导师草稿会在本次运行中保留。要继续离开吗？',
    confirmText: hasDocumentDraft ? '仍然离开' : '放弃改动',
    cancelText: '继续编辑',
    variant: 'warning',
  })
}

async function selectNode(node, focusTitle = false, discardConfirmed = false) {
  if (!node?.id || actionInProgress()) return false
  if (node.id === selectedNodeId.value) return true
  if ((!discardConfirmed && !await confirmDiscardNote()) || disposed) return false
  selectedNodeId.value = node.id
  contentTab.value = 'lecture'
  replaceNoteDraft()
  resetQuiz()
  selectedConcept.value = ''
  if (focusTitle) {
    nextTick(() => {
      if (selectedNodeId.value === node.id) chapterTitleEl.value?.focus({ preventScroll: true })
    })
  }
  return true
}

function openNodeEdit(node = null, parentId = '') {
  if (node) {
    const metadata = { ...node }
    delete metadata.lecture
    nodeDraft.value = { ...metadata, conceptId: node.concept_id || node.conceptId || '', createNewConcept: false, conceptResolved: true }
  } else nodeDraft.value = {
    title: '', summary: '', status: 'not_started', conceptId: '', createNewConcept: false,
    conceptResolved: false, parent_node_id: '', source_node_id: parentId,
  }
  nodeEditorSnapshot.value = JSON.stringify(nodeDraft.value)
  showNodeEdit.value = true
}

async function saveNode() {
  if (!nodeDraft.value.title?.trim() || (!nodeDraft.value.id && nodeDraft.value.conceptResolved === false) || (!nodeDraft.value.id && !await confirmDiscardNote())) return
  await runAction('saveNode', async () => {
    if (nodeDraft.value.id) {
      const metadata = { ...nodeDraft.value }
      delete metadata.documentId; delete metadata.sourceAnchor; delete metadata.sourceRef
      await store.updateNode(goal.value.id, nodeDraft.value.id, metadata)
    } else {
      const node = await store.createNode(goal.value.id, {
        ...nodeDraft.value,
        parent_node_id: nodeDraft.value.parent_node_id || undefined,
        source_node_id: nodeDraft.value.source_node_id || undefined,
        sourceType: nodeDraft.value.source_node_id ? 'document_selection' : 'manual',
      })
      relationParentId.value = ''
      selectedNodeId.value = node.id
      contentTab.value = 'lecture'
      resetQuiz()
      await loadNotes()
    }
    showNodeEdit.value = false
    message.success('知识点已保存')
  }, '保存知识点失败')
}

function startBranch() { if (selectedNode.value) openNodeEdit(null, selectedNode.value.id) }

function openRelationManager() {
  if (actionInProgress()) return
  relationParentId.value = (view.value === 'topology' ? topologyNode.value : selectedNode.value)?.id || ''
  relationChildId.value = ''
  relationError.value = ''
  showRelationManager.value = true
}

async function changeRelation(method, from, to) {
  if (pendingAction.value) return
  pendingAction.value = method
  relationError.value = ''
  try {
    await store[method](goal.value.id, from, to)
    if (method === 'addEdge') relationChildId.value = ''
  } catch (error) {
    relationError.value = error.message || '修改学习依赖失败，请重试。'
  } finally {
    pendingAction.value = ''
  }
}

function addRelation() {
  if (canAddRelation.value) return changeRelation('addEdge', relationParentId.value, relationChildId.value)
}

function openQuizReview() {
  contentTab.value = 'review'
  nextTick(() => document.getElementById('learning-tab-review')?.focus({ preventScroll: true }))
}

async function saveReflection() {
  if (!reflectionDraft.value.quote.trim()) return
  await runAction('saveEvidence', async () => {
    await store.api.recordEvidence(goal.value.id, selectedNode.value.id, { kind: reflectionDraft.value.state === 'understood' ? 'user_recall' : 'user_statement', detail: { state: reflectionDraft.value.state, quote: reflectionDraft.value.quote } })
    showEvidence.value = false
    reflectionDraft.value = { state: 'understood', quote: '' }
    message.success('学习记录已保存')
    await store.refresh(goal.value.id)
  }, '保存学习记录失败')
}

async function moveNode(node, direction) {
  const index = nodes.value.findIndex(item => item.id === node.id)
  const next = index + direction
  if (next < 0 || next >= nodes.value.length) return
  const ids = nodes.value.map(item => item.id)
  ;[ids[index], ids[next]] = [ids[next], ids[index]]
  await runAction('reorder', () => store.reorderNodes(goal.value.id, ids), '调整顺序失败')
}

async function removeNode(node) {
  if (chatBusy.value || actionInProgress()) { if (chatBusy.value) message.info('请等待导师回复结束后再删除节点。'); return }
  await runAction('deleteNode', async () => {
    const [notes, attempts] = await Promise.all([
      store.api.listNotes(goal.value.id, node.id),
      store.api.listAttempts(goal.value.id, node.id),
    ])
    const confirmed = await messageBox.confirm({
      title: `删除「${node.title}」？`,
      message: `将解除节点与正式讲义的关联，并删除 ${notes.filter(note => !note.note_id).length} 份旧版节点笔记和 ${attempts.length} 条测验记录。独立文档文件与已存入笔记中心的 ${notes.filter(note => note.note_id).length} 份笔记会保留。`,
      confirmText: '删除节点', cancelText: '保留节点', variant: 'danger',
    })
    if (!confirmed) return
    await store.deleteNode(goal.value.id, node.id)
    selectedNodeId.value = nodes.value[0]?.id || ''
    resetQuiz()
    showNodeEdit.value = false
    await loadNotes()
  }, '删除节点失败')
}

function handleLectureSelection({ text = '', anchor = null, rect = null } = {}) {
  selectedConcept.value = String(text || '').slice(0, 300)
  if (!selectedConcept.value || !rect) { selectionAnchor.value = null; return }
  const reader = readerEl.value.getBoundingClientRect()
  selectionAnchor.value = { ...anchor, left: rect.left, top: rect.top, bottom: rect.bottom, bounds: { left: reader.left, right: reader.right, top: reader.top, bottom: reader.bottom } }
}

function onReaderScroll() { selectedConcept.value = ''; readingPosition.onScroll() }

function dismissSelection({ restoreFocus = true } = {}) { selectedConcept.value = ''; selectionAnchor.value = null; if (restoreFocus) documentWorkspace.value?.focusLecture?.() }

function navigateNode(offset) { selectNode(nodes.value[nodeIndex.value + offset], true) }

async function selectPathNode(node) {
  if (await selectNode(node) && compactPathOverlay.value && pathVisible.value) togglePathLayout()
}

async function prepareTutorDraft(prompt) {
  chatText.value = chatText.value.trim() ? chatText.value.trimEnd() + '\n\n' + prompt : prompt
  await openTutor()
  tutorPanelEl.value?.focusInput(true)
}

function askCurrentNode() {
  return prepareTutorDraft(`请结合当前学习目标，讲解「${selectedNode.value?.title || goal.value.name}」，从直觉和一个具体例子开始。`)
}

function startSelfExplanation() {
  if (selectedNode.value) return prepareTutorDraft(`我用自己的话理解「${selectedNode.value.title}」：\n`)
}

async function openQuizTab() {
  contentTab.value = 'quiz'
  await nextTick()
  document.getElementById('learning-tab-quiz')?.focus({ preventScroll: true })
}

async function markCurrentNodeCompleted() {
  const node = selectedNode.value
  const goalId = goal.value?.id
  if (!node || !goalId || node.status === 'completed' || actionInProgress()) return
  await runAction('completeNode', async () => {
    await store.updateNode(goalId, node.id, { status: 'completed' })
    message.success('已标记为完成')
  }, '更新学习状态失败')
}

async function openLectureLink(event) {
  const anchor = event.target?.closest?.('a')
  if (!anchor) return
  event.preventDefault()
  const href = anchor.getAttribute('href') || ''
  if (href.startsWith('reviva-document://')) {
    try {
      const url = new URL(href)
      const documentId = url.searchParams.get('documentId') || ''
      const target = await store.api.getDocument(documentId)
      const targetUse = target.usages?.find(item => item.goal_id === goal.value.id)
      const targetNode = nodes.value.find(item => item.id === targetUse?.node_id)
      if (!targetNode) throw new Error('文档未关联到当前目标')
      if (!await selectNode(targetNode)) return
      await nextTick()
      const quote = url.searchParams.get('quote') || ''
      if (quote) {
        const result = await documentWorkspace.value?.locate({ quote, prefix: url.searchParams.get('prefix') || '', suffix: url.searchParams.get('suffix') || '' })
        if (result?.status !== 'found') message.info('已打开讲义，但原文位置已变化，请在文档中查找引用内容。')
      }
      return
    } catch (error) { message.info(error.message || '文档链接无效或已失效。'); return }
  }
  if (href.startsWith('reviva-note://')) {
    try {
      const url = new URL(href)
      const linkedGoalId = url.searchParams.get('goalId') || goal.value.id
      const linkedNodeId = url.searchParams.get('nodeId') || selectedNode.value?.id || ''
      if (linkedGoalId !== goal.value.id) throw new Error('笔记链接属于其他学习目标')
      const targetNode = nodes.value.find(item => item.id === linkedNodeId)
      if (!targetNode) throw new Error('笔记未关联到当前学习目标')
      if (targetNode.id !== selectedNode.value?.id && !await selectNode(targetNode)) return
      const noteId = url.searchParams.get('noteId') || ''
      if (!noteId) throw new Error('笔记链接缺少身份')
      await loadNotes()
      const note = noteList.value.find(item => item.id === noteId || item.note_id === noteId)
      if (!note) throw new Error('笔记未关联到当前知识点')
      contentTab.value = 'notes'
      await nextTick()
      await selectNote(note)
      return
    } catch (error) { message.info(error.message || '笔记链接无效或已失效。'); return }
  }
  if (href.startsWith('reviva-source://')) {
    try {
      const url = new URL(href)
      const request = Object.fromEntries(url.searchParams)
      if (url.hostname !== 'read' || !request.key) throw new Error('来源链接无效')
      request.sourceKey = request.key
      return previewSource(request)
    } catch { message.info('来源链接无效，请通过已读取来源打开。'); return }
  }
  if (!/^https?:\/\//i.test(href)) { message.info('请从目标关联资料中打开本地文档。'); return }
  try { await window.electronAPI.openExternal(href) } catch { message.error('暂时无法打开这个链接。') }
}

async function selectedAction(action) {
  if (!selectedConcept.value) return
  if (action === 'learn') {
    const sourceAnchor = selectionAnchor.value ? { ...selectionAnchor.value } : null
    openNodeEdit(null, selectedNode.value.id)
    nodeDraft.value.title = selectedConcept.value
    if (sourceAnchor) {
      nodeDraft.value.documentId = sourceAnchor.documentId || ''
      nodeDraft.value.sourceAnchor = {
        quote: sourceAnchor.quote || selectedConcept.value,
        prefix: sourceAnchor.prefix || '', suffix: sourceAnchor.suffix || '',
        start: sourceAnchor.start, end: sourceAnchor.end, line: sourceAnchor.line,
        documentHash: sourceAnchor.documentHash || '',
      }
      nodeDraft.value.sourceRef = { kind: 'document_selection', quote: sourceAnchor.quote || selectedConcept.value }
    }
    selectedConcept.value = ''
    return
  }
  const prompts = {
    explain: `请结合当前学习内容，清楚解释下面选中的内容，并说明它与本节知识点的关系：\n${selectedConcept.value}`,
    ask: `我想进一步理解下面选中的内容，请先直接回答核心疑问，再补充必要的推理：\n${selectedConcept.value}`,
    rewrite: `请在保留原意和关键术语的前提下，改写下面选中的内容，让表达更清晰易懂。只提供改写草稿，不要直接修改讲义：\n${selectedConcept.value}`,
  }
  const prompt = prompts[action]
  selectedConcept.value = ''
  await prepareTutorDraft(prompt)
}

function conceptReferenceLocation(usage, anchor = null) {
  const target = goalLocation(usage.goal_id, store.isDemo)
  target.query = { ...target.query, nodeId: usage.node_id }
  if (anchor?.quote) {
    target.query.sourceQuote = String(anchor.quote).slice(0, 500)
    target.query.sourcePrefix = String(anchor.prefix || '').slice(-80)
    target.query.sourceSuffix = String(anchor.suffix || '').slice(0, 80)
    if (Number.isInteger(anchor.line) && anchor.line > 0) target.query.sourceLine = String(anchor.line)
  }
  return target
}

async function closeConceptReferenceOverlays() {
  if (showNodeEdit.value) {
    if (!await closeNodeEditor()) return false
    showNodeEdit.value = false
  }
  if (pathDraftVisible.value) {
    if (!await confirmCloseEditor(pathDraft.value.length > 0)) return false
    closePathDraft(false)
  }
  return true
}

async function openConceptUsage({ usage } = {}) {
  if (!usage?.goal_id || !usage?.node_id) return
  if (usage.goal_id !== goal.value.id) {
    await router.push(conceptReferenceLocation(usage))
    return
  }
  const node = nodes.value.find(item => item.id === usage.node_id)
  if (!node) { message.info('该概念的学习节点已不存在。'); return }
  const changingNode = node.id !== selectedNode.value?.id
  if (changingNode && !await confirmDiscardNote()) return
  if (!await closeConceptReferenceOverlays()) return
  if (!await selectNode(node, false, changingNode)) return
  view.value = 'learn'
  contentTab.value = 'lecture'
  await nextTick()
  chapterTitleEl.value?.focus({ preventScroll: true })
}

async function openConceptSource({ source } = {}) {
  if (!source?.document_id) {
    message.info('该概念来源没有关联正式文档。')
    return
  }
  const document = await store.api.getDocument(source.document_id).catch(() => null)
  const usage = document?.usages?.find(item => item.goal_id === source.goal_id && item.node_id === source.node_id)
    || document?.usages?.find(item => item.goal_id === goal.value.id)
    || (source.goal_id && source.node_id ? { goal_id: source.goal_id, node_id: source.node_id } : null)
  if (!document || !usage) {
    message.info('来源讲义当前没有可打开的学习节点。')
    return
  }
  if (usage.goal_id !== goal.value.id) {
    await router.push(conceptReferenceLocation(usage, source.anchor))
    return
  }
  const node = nodes.value.find(item => item.id === usage.node_id)
  if (!node) { message.info('来源讲义没有关联到当前目标的有效节点。'); return }
  const changingNode = node.id !== selectedNode.value?.id
  if (changingNode && !await confirmDiscardNote()) return
  if (!await closeConceptReferenceOverlays()) return
  returningToConcept.value = true
  topologyNodeId.value = node.id
  view.value = 'learn'
  contentTab.value = 'lecture'
  if (!await selectNode(node, false, changingNode)) {
    returningToConcept.value = false
    return
  }
  await nextTick()
  const located = await documentWorkspace.value?.locate(source.anchor || {})
  if (located?.status !== 'found') message.info('已打开来源讲义，但原文位置已变化或不唯一，请在文档中查找引用内容。')
  else handleLectureSelection({ text: source.anchor.quote, anchor: mergeDocumentAnchor(source.anchor, located), rect: located.rect })
}

async function restoreConceptSourceFromRoute() {
  const quote = String(route.query.sourceQuote || '')
  if (!quote) return
  await nextTick()
  const anchor = {
    quote,
    prefix: String(route.query.sourcePrefix || ''),
    suffix: String(route.query.sourceSuffix || ''),
    line: Number(route.query.sourceLine) || 0,
  }
  const located = await documentWorkspace.value?.locate(anchor)
  if (located?.status === 'found') handleLectureSelection({ text: quote, anchor: mergeDocumentAnchor(anchor, located), rect: located.rect })
  else message.info('已打开概念来源节点，但原文位置已变化或不唯一，请在讲义中查找引用。')
  const query = { ...route.query }
  delete query.sourceQuote
  delete query.sourcePrefix
  delete query.sourceSuffix
  delete query.sourceLine
  await router.replace({ name: 'LearningGoalDetail', params: { goalId: goal.value.id }, query })
}

function returnToConceptResolver() {
  returningToConcept.value = false
  showNodeEdit.value = true
}

async function resolveLearningDocumentAsset(documentId, source) {
  return store.api.getDocumentAsset(goal.value.id, documentId, source)
}

async function readLearningDocument(documentId) {
  return store.api.getDocument(documentId)
}

function appendDocumentLinkToNote() {
  const documentId = selectedNode.value?.documentId
  if (!documentId || !noteDraft.value.id) return
  const href = createLearningDocumentLink(documentId)
  const line = `[${String(selectedNode.value.title || '当前讲义').replace(/[\[\]]/g, '')}](${href})`
  const content = String(noteDraft.value.content || '').trimEnd()
  noteDraft.value = { ...noteDraft.value, content: content ? `${content}\n\n${line}\n` : `${line}\n` }
}

async function selectTopologyNode(node, locate = false) {
  topologyNodeId.value = node.id
  if (locate) await topology.value?.focusNode(node.id, true)
}

async function connectTopologyNodes({ from, to } = {}) {
  if (!from || !to || actionInProgress()) return
  if (from === to) {
    message.info('不能将知识点连接到自身。')
    return
  }
  if (edges.value.some(edge => edge.from_node_id === from && edge.to_node_id === to)) {
    message.info('这条学习依赖已经存在。')
    return
  }
  await runAction('addEdge', () => store.addEdge(goal.value.id, from, to), '添加学习依赖失败')
}

async function openTopologyNode(node) {
  if (openingTopologyLecture.value) return
  openingTopologyLecture.value = true
  try {
    if (!await selectNode(node) || disposed || view.value !== 'topology') return
    contentTab.value = 'lecture'
    view.value = 'learn'
    await nextTick()
    chapterTitleEl.value?.focus({ preventScroll: true })
  } finally {
    openingTopologyLecture.value = false
  }
}

async function openTopologyStudyTab(node, tab) {
  if (openingTopologyResource.value) return
  openingTopologyResource.value = true
  try {
    if (!await selectNode(node) || disposed || view.value !== 'topology') return
    contentTab.value = tab
    view.value = 'learn'
    await nextTick()
    document.getElementById(`learning-tab-${tab}`)?.focus({ preventScroll: true })
  } finally {
    openingTopologyResource.value = false
  }
}

const readerLayoutPending = computed(() => noteLoading.value && contentTab.value !== 'lecture')
const readingPosition = useReadingPosition({ store, goal, selectedNodeId, contentTab, view, readerEl, layoutPending: readerLayoutPending, initialNodeId: entryNodeId })
onMounted(async () => {
  goalHeadingEl.value?.focus({ preventScroll: true })
  if (route.query.sourceQuote) await restoreConceptSourceFromRoute()
})
onBeforeUnmount(() => {
  void documentEdits.flush()
  disposed = true
})
onBeforeRouteLeave(async (to, from) => {
  if (!await canLeaveEdits()) return false
  if (to.name === 'LearningGoalSettings' && to.params.goalId === from.params.goalId && to.query.example === from.query.example) {
    // A visit to settings should work like pausing the reader, including an in-progress quiz.
    emit('remember-reader', {
      view: view.value,
      topologyNodeId: topologyNodeId.value,
      tutorOpen: tutorOpen.value,
      pathOpen: pathVisibilityChangedByUser.value ? pathOpen.value : null,
      pathWidth: pathWidth.value,
      quizTutorOpen: quizTutorOpen.value,
      quizPathOpen: quizPathOpen.value,
      pathRequest: pathRequest.value,
      quizNodeId: selectedNodeId.value,
      quiz: quiz.value,
      quizAnswers: { ...quizAnswers.value },
      quizResult: quizResult.value,
      quizQuestionIndex: quizQuestionIndex.value,
      quizError: quizError.value,
      quizSubmitError: quizSubmitError.value,
    })
  }
  return true
})
onBeforeRouteUpdate((to, from) => {
  if (to.params.goalId !== from.params.goalId || to.query.example !== from.query.example) return canLeaveEdits()
})
</script>

<template>
  <div ref="workspaceEl" class="learning-space flex h-full min-h-0 min-w-0 w-full flex-col overflow-hidden" :class="[appStore.themeClass, isDark ? 'bg-d0 text-wt-main' : 'bg-l0 text-lt-main']" :style="{ colorScheme: isDark ? 'dark' : 'light' }">
    <header class="learning-page-header" :inert="tutorOverlayOpen || pathOverlayOpen || undefined" :aria-hidden="tutorOverlayOpen || pathOverlayOpen || undefined">
      <nav class="learning-location" aria-label="当前位置">
        <RouterLink class="learning-page-button learning-page-button-quiet" data-learning-all-goals :to="{ name: 'LearningSpace', query: { view: 'goals' } }">
          <i class="ri-arrow-left-line" aria-hidden="true" />所有目标
        </RouterLink>
        <i class="ri-arrow-right-s-line learning-location-separator" aria-hidden="true" />
        <h1 ref="goalHeadingEl" class="learning-goal-heading" :title="goal.name" tabindex="-1">{{ goal.name }}</h1>
      </nav>
      <div class="learning-workspace-actions flex shrink-0 items-center">
        <nav class="learning-view-switch" aria-label="学习视图">
          <button type="button" class="learning-view-tab" :aria-current="view === 'learn' ? 'page' : undefined" :disabled="pathBusy" @click="view = 'learn'"><i class="ri-book-open-line" aria-hidden="true" />学习</button>
          <button type="button" class="learning-view-tab" :aria-current="view === 'topology' ? 'page' : undefined" :disabled="pathBusy" @click="view = 'topology'"><i class="ri-node-tree" aria-hidden="true" />关系图</button>
        </nav>
        <div class="learning-panel-switch">
          <LearningTooltip v-if="view === 'learn' && nodes.length" id="learning-path-toggle" ref="pathToggleEl" :label="pathVisible ? '收起学习路径' : '展开学习路径'" type="button" class="learning-path-toggle learning-quiet-button" :aria-expanded="pathVisible" aria-controls="learning-path" :aria-label="pathVisible ? '收起学习路径' : '展开学习路径'" :disabled="pathBusy" @click="togglePathLayout"><i :class="pathVisible ? 'ri-sidebar-fold-line' : 'ri-sidebar-unfold-line'" style="transform: scaleX(-1)" aria-hidden="true" /><span>路径</span></LearningTooltip>
          <LearningTutorToggle ref="tutorToggleEl" :open="tutorVisible" :busy="chatBusy" :has-draft="!!chatText.trim() || !!chatAttachments.length" @toggle="toggleTutor" />
        </div>
        <RouterLink class="learning-page-button learning-page-button-quiet learning-open-goal-settings" data-learning-goal-settings :to="goalLocation(goal.id, store.isDemo, 'LearningGoalSettings')">
          <i class="ri-settings-3-line" aria-hidden="true" />目标设置
        </RouterLink>
      </div>
    </header>

    <div v-if="pathNeedsReload && !pathDraftVisible" class="learning-task-notice mx-4 my-2 shrink-0 items-center">
      <i class="ri-information-line" aria-hidden="true" />
      <div class="min-w-0 flex-1" role="status">学习路径已保存，页面暂时无法读取。</div>
      <button type="button" class="learning-page-button" :disabled="!!pendingAction" @click="retryPathRefresh">
        {{ pendingAction === 'refreshPath' ? '正在读取…' : '重新读取路径' }}
      </button>
    </div>

    <div v-if="store.isDemo" class="learning-detail-example learning-example-label" aria-label="示例模式">
      <i class="ri-flask-line" aria-hidden="true" /><strong>示例模式</strong><span>修改仅本次有效，路径生成和导师回复均为模拟。</span>
    </div>
    <div class="learning-workspace flex min-h-0 min-w-0 flex-1" :class="{ 'learning-workspace--compact': compactWorkspace }">
      <main class="learning-main flex min-w-0 flex-1 flex-col overflow-hidden" :inert="tutorOverlayOpen || undefined" :aria-hidden="tutorOverlayOpen || undefined">
        <div v-if="topologyOpened" v-show="view === 'topology'" class="learning-topology-layout" :aria-busy="topologyLoading">
          <LearningTopology ref="topology" :active="view === 'topology'" :goal-id="goal.id" :nodes="nodes" :edges="edges" :selected-id="topologyNode?.id || ''" :review-items="reviewItems"
            :theme-key="`${appStore.themeId}-${isDark}-${settingsStore.currentAccentHex}`" :editing="!!pendingAction"
            @loading-change="topologyLoading = $event" @select="selectTopologyNode" @open="openTopologyNode" @add="openNodeEdit()" @manage="openRelationManager" @connect="connectTopologyNodes" />

          <LearningTopologyInspector v-if="topologyNode" :topology-node="topologyNode" :nodes="nodes" :edges="edges"
            :concept-sources="topologyNode.conceptSources || []"
            :review-items="reviewItems" :study-items="topologyStudyItems" :pending-action="pendingAction" :opening-topology-lecture="openingTopologyLecture" :opening-study-resource="openingTopologyResource"
            @open="openTopologyNode" @open-source="openConceptSource" @open-notes="openTopologyStudyTab($event, 'notes')" @open-quiz="openTopologyStudyTab($event, 'quiz')"
            @edit="openNodeEdit" @branch="openNodeEdit(null, $event)" @locate="selectTopologyNode($event, true)" />
          <LearningTopologyLoading v-if="topologyLoading" overlay label="正在排列知识点…" />
        </div>

        <div v-show="view === 'learn'" class="flex min-h-0 flex-1">
          <Transition name="learning-path-panel" :css="pathLayoutReady && !inQuiz">
          <LearningPathSidebar ref="pathPanelEl" v-model:request="pathRequest" :nodes="nodes" :selected-node-id="selectedNode?.id || ''" :path-width="pathWidth"
            :visible="pathVisible" :covered="tutorOverlayOpen" :overlay="pathOverlayOpen" :is-dark="isDark" :field-class="fieldClass" :generation="pathGeneration" :pending-action="pendingAction"
            @select="selectPathNode" @move="moveNode" @resize-width="resizePath" @add-node="openNodeEdit()" @prepare="openPreparation"
            @cancel="cancelPath" @manage-relations="openRelationManager" />
          </Transition>

          <section class="learning-reading-column flex min-w-0 flex-1 flex-col overflow-hidden" :inert="pathOverlayOpen || undefined" :aria-hidden="pathOverlayOpen || undefined">
            <template v-if="selectedNode">
              <header class="learning-node-bar" :class="{ 'learning-node-bar--notes': contentTab === 'notes', 'learning-node-bar--compact': contentTab !== 'lecture' && contentTab !== 'notes' }">
                <div class="learning-page-width">
                  <div class="learning-chapter-meta">
                    <span>{{ selectedNode.is_branch ? '拓展分支' : '知识点' }} {{ nodeIndex + 1 }} / {{ nodes.length }}</span>
                    <span class="learning-chapter-status" :data-state="selectedNode.status || 'not_started'">
                      <i :class="selectedNode.status === 'completed' ? 'ri-check-line' : selectedNode.status === 'in_progress' ? 'ri-play-circle-line' : 'ri-checkbox-blank-circle-line'" aria-hidden="true" />
                      {{ selectedNode.status === 'completed' ? '已完成' : selectedNode.status === 'in_progress' ? '学习中' : '未开始' }}
                    </span>
                  </div>
                  <h2 ref="chapterTitleEl" class="learning-chapter-title" tabindex="-1" :title="selectedNode.title">{{ selectedNode.title }}</h2>
                  <p v-if="selectedNode.summary" class="learning-node-summary" :title="selectedNode.summary">{{ selectedNode.summary }}</p>
                  <div class="learning-node-controls">
                    <div class="learning-content-tabs" aria-label="当前知识点内容" role="tablist" @keydown="onContentTabKey">
                      <LearningTooltip v-for="tab in contentTabs" :id="`learning-tab-${tab.id}`" :key="tab.id" :label="tab.label" :tooltip-id="`learning-content-tab-tooltip-${tab.id}`" type="button" role="tab" :aria-label="tab.label" :aria-selected="contentTab === tab.id" :tabindex="contentTab === tab.id ? 0 : -1" :aria-controls="contentTab === tab.id ? `learning-panel-${tab.id}` : undefined" class="learning-content-tab" @click="contentTab = tab.id"><i :class="tab.icon" aria-hidden="true" /><span class="learning-content-tab-label">{{ tab.label }}</span></LearningTooltip>
                    </div>
                    <LearningSelect v-if="contentTab === 'lecture' && showGoalDocumentSelector" id="learning-goal-document-select"
                      class="learning-node-document-select" :model-value="currentGoalDocument?.id || ''" :options="goalDocumentOptions"
                      label="切换当前讲义" placeholder="选择讲义" :menu-width="360" :disabled="!!pendingAction"
                      @update:model-value="selectGoalDocument">
                      <template #trigger="{ selected }">
                        <span class="learning-node-document-select-label"><i class="ri-file-text-line" aria-hidden="true" /><span>{{ selected?.label || '选择讲义' }}</span></span>
                      </template>
                    </LearningSelect>
                    <LearningTooltip label="知识点操作" type="button" class="learning-quiet-button learning-icon-button" popovertarget="learning-chapter-actions" aria-label="知识点操作" @click="positionChapterActions"><i class="ri-more-line" aria-hidden="true" /></LearningTooltip>
                    <div id="learning-chapter-actions" ref="chapterActionsEl" class="learning-chapter-actions" popover="auto" :style="chapterActionsStyle" role="group" aria-label="知识点操作">
                      <button type="button" class="learning-quiet-button" autofocus @click="editChapter()"><i class="ri-edit-line" aria-hidden="true" />编辑知识点</button>
                      <button type="button" class="learning-quiet-button" @click="editChapter(true)"><i class="ri-node-tree" aria-hidden="true" />分支学习</button>
                    </div>
                  </div>
                </div>
              </header>

              <LearningQuiz
                v-if="inQuiz" ref="quizPanel"
                v-model:question-index="quizQuestionIndex"
                :quiz="quiz" :answers="quizAnswers" :result="quizResult" :answered-count="quizAnsweredCount"
                :generating="quizBusy" :submitting="pendingAction === 'submitQuiz'" :disabled="!!pendingAction"
                :generation-error="quizError" :submit-error="quizSubmitError" :can-complete="selectedNode.status !== 'completed'"
                @answer="answerQuizQuestion" @generate="generateQuiz" @submit="submitQuiz" @ask="askQuizQuestion"
                @lecture="contentTab = 'lecture'" @review="openQuizReview" @complete="markCurrentNodeCompleted"
                @scroll="onReaderScroll" @interrupt-restore="readingPosition.interruptRestore"
              />
              <div v-else :id="`learning-panel-${contentTab}`" ref="documentReaderEl" role="tabpanel" :aria-labelledby="`learning-tab-${contentTab}`" class="learning-reader thin-scroll min-h-0 flex-1 overflow-y-auto" :class="{ 'learning-reader--lecture': contentTab === 'lecture', 'learning-reader--notes': contentTab === 'notes' }" @scroll.passive="onReaderScroll" @wheel.passive="readingPosition.interruptRestore" @pointerdown="readingPosition.interruptRestore" @keydown="readingPosition.interruptRestore">
                <article v-if="contentTab === 'lecture'" class="learning-document learning-page-width">
                  <div v-if="goalLoading" class="learning-document-loading" role="status" aria-live="polite"><i class="ri-loader-4-line animate-spin" aria-hidden="true" /><span>正在加载学习内容…</span></div>
                  <template v-else>
                    <LearningSelectionActions :text="selectedConcept" :anchor="selectionAnchor" @action="selectedAction" @dismiss="dismissSelection" />
                    <LearningDocumentWorkspace ref="documentWorkspace" :goal-id="goal.id" :node="selectedNode" :note="noteDraft" :documents="goal.documents || []" :is-dark="isDark" :return-to-concept="returningToConcept" :edits="documentEdits" :resolve-document-asset="resolveLearningDocumentAsset" :read-document="readLearningDocument"
                      :read-view-state="store.getLearningDocumentViewState" :write-view-state="store.setLearningDocumentViewState"
                      @selection="handleLectureSelection" @open-link="openLectureLink" @return-concept="returnToConceptResolver" />
                  </template>
                </article>

                <LearningNoteList v-else-if="contentTab === 'notes' && noteView === 'list'"
                  v-model:query="noteSearch" :notes="noteList" :folders="noteFolders" :folders-ready="!noteFoldersLoading && !noteFoldersError"
                  :loading="noteLoading" :error="noteLoadError" :busy="!!pendingAction"
                  @open-note="selectNote" @create-note="createNoteDraft" @retry="loadNotes" />

                <LearningNotes v-else-if="contentTab === 'notes'" v-model:draft="noteDraft" v-model:mode="noteMode" :saved="noteSaved" :loading="noteLoading" :busy="!!pendingAction" :saving="pendingAction === 'saveNote'"
                  :save-disabled="(noteSaved && (!noteDraft.id || !!noteDraft.note_id)) || noteFoldersLoading || !!noteFoldersError || noteDraft.link_missing"
                  @back="returnToNoteList" @save="saveNote" @open-link="openLectureLink">
                  <template #location>
                    <button v-if="selectedNode.documentId && noteDraft.id" type="button" class="learning-note-location" title="在笔记中插入当前讲义链接" @click="appendDocumentLinkToNote">
                      <i class="ri-book-open-line" aria-hidden="true" /><span class="learning-note-location-label">互链</span><strong>当前讲义</strong>
                    </button>
                    <button id="learning-note-location" type="button" class="learning-note-location" aria-haspopup="dialog"
                      :aria-expanded="noteLocationOpen" :title="noteFolder.label" :disabled="noteLoading || !!pendingAction || noteDraft.link_missing"
                      @click="openNoteLocation">
                      <i class="ri-folder-3-line" aria-hidden="true" />
                      <span class="learning-note-location-label">保存到</span>
                      <strong>{{ noteFoldersError ? '目录读取失败' : noteFolder.name }}</strong>
                      <i class="ri-arrow-down-s-line" aria-hidden="true" />
                    </button>
                    <LearningNoteFolderDialog :show="noteLocationOpen" :selected="pendingNoteFolder" :options="noteFolderOptions"
                      :loading="noteFoldersLoading" :busy="!!pendingAction" :error="noteFoldersError"
                      :creating="showNoteFolderCreate" v-model:name="noteFolderName" :create-error="noteFolderError"
                      @select="pendingNoteFolder = $event" @confirm="confirmNoteLocation" @close="closeNoteLocation"
                      @retry="loadNoteFolders" @start-create="openNoteFolderCreate" @cancel-create="closeNoteFolderCreate" @create="createNoteFolder" />
                  </template>
                </LearningNotes>

                <LearningReviewPanel v-else-if="contentTab === 'review'"
                  v-model:selected-nodes="selectedReviewNodes" v-model:scope-text="reviewScopeText"
                  :goal="goal" :nodes="nodes" :review-items="reviewItems" :review-items-busy="reviewItemsBusy"
                  :review-items-error="reviewItemsError" :review-scope-dirty="reviewScopeDirty" :pending-action="pendingAction"
                  @refresh="loadReviewItems({ force: true })" @confirm-scope="confirmReviewScope" @open-node="jumpToReviewNode"
                  @ask="askReviewItem" @clear-item="clearReviewItem" />

                <LearningEvidencePanel v-else :quiz-attempts="quizAttempts" :attempts-loading="quizAttemptsLoading" :attempts-error="quizAttemptsError" :node-evidence="nodeEvidence" @record="showEvidence = true" @retry="loadQuizAttempts({ force: true })" />
              </div>
              <footer v-if="!inQuiz && contentTab === 'lecture' && (selectedNode.documentId || selectedNode.lecture || nodes.length > 1)" class="learning-chapter-footer">
                <div class="learning-page-width">
                  <div v-if="selectedNode.documentId || selectedNode.lecture" class="learning-next-steps" role="group" aria-label="本节学习操作">
                    <LearningTooltip id="learning-next-recall" label="在导师输入框准备复述草稿" type="button" class="learning-quiet-button learning-recall" aria-label="复述给导师" @click="startSelfExplanation"><i class="ri-chat-voice-line" aria-hidden="true" /><span class="learning-footer-action-label">复述给导师</span></LearningTooltip>
                    <LearningTooltip id="learning-next-quiz" label="围绕当前知识点做小测" type="button" class="learning-quiet-button" aria-label="做小测" @click="openQuizTab"><i class="ri-questionnaire-line" aria-hidden="true" /><span class="learning-footer-action-label">做小测</span></LearningTooltip>
                  </div>
                  <div class="learning-chapter-progress">
                    <LearningTooltip v-if="selectedNode.documentId || selectedNode.lecture" id="learning-next-complete" :label="selectedNode.status === 'completed' ? '当前知识点已完成' : '将当前知识点标记为完成'" type="button" class="learning-quiet-button learning-complete" :class="{ 'is-completed': selectedNode.status === 'completed' }" :aria-label="selectedNode.status === 'completed' ? '已完成' : '标为完成'" :disabled="selectedNode.status === 'completed' || !!pendingAction" @click="markCurrentNodeCompleted"><i :class="selectedNode.status === 'completed' ? 'ri-checkbox-circle-fill' : 'ri-checkbox-circle-line'" aria-hidden="true" /><span class="learning-footer-action-label">{{ selectedNode.status === 'completed' ? '已完成' : '标为完成' }}</span></LearningTooltip>
                    <nav v-if="nodes.length > 1" class="learning-reader-pagination" aria-label="知识点翻页">
                      <button v-if="nodeIndex > 0" type="button" class="learning-page-turn" :aria-label="`上一知识点：${nodes[nodeIndex - 1]?.title || ''}`" :disabled="!!pendingAction" @click="navigateNode(-1)"><i class="ri-arrow-left-line" aria-hidden="true" /><span><small>上一知识点</small><strong>{{ nodes[nodeIndex - 1]?.title }}</strong></span></button>
                      <button v-if="nodeIndex < nodes.length - 1" type="button" class="learning-page-turn learning-page-turn--next" :aria-label="`下一知识点：${nodes[nodeIndex + 1]?.title || ''}`" :disabled="!!pendingAction" @click="navigateNode(1)"><span><small>下一知识点</small><strong>{{ nodes[nodeIndex + 1]?.title }}</strong></span><i class="ri-arrow-right-line" aria-hidden="true" /></button>
                    </nav>
                  </div>
                </div>
              </footer>
            </template>
            <LearningPathPlanner v-else-if="!pathNeedsReload" v-model:request="pathRequest" :goal="goal"
              :is-demo="store.isDemo" :generation="pathGeneration" :pending-action="pendingAction"
              @prepare="openPreparation" @cancel="cancelPath" @add-node="openNodeEdit()" />
          </section>

        </div>
      </main>

      <button v-if="pathOverlayOpen" type="button" tabindex="-1" class="learning-path-backdrop" aria-label="关闭学习路径" @click="togglePathLayout" />
      <button v-if="compactWorkspace && tutorVisible" type="button" tabindex="-1" class="learning-tutor-backdrop" aria-label="关闭学习导师面板" @click="toggleTutor" />
      <Transition name="learning-tutor-panel" :css="view === 'learn' && !inQuiz && tutorTransitionEnabled">
        <LearningTutorPanel v-if="tutorMounted"
          v-show="tutorVisible"
          ref="tutorPanelEl"
          :compact="compactWorkspace"
          :open="tutorVisible"
          :path-open="pathVisible && !!nodes.length" :path-width="pathWidth"
          :inert="!tutorVisible || undefined"
          :aria-hidden="!tutorVisible"
          v-model="chatText"
          v-model:agent-id="temporaryAgentId"
          v-model:teaching-mode="temporaryTeachingMode"
          :goal="goal"
          :node="selectedNode"
          :agents="agents"
          :messages="chatMessages"
          :history-key="historyKey"
          :history-has-more="historyHasMore"
          :history-loading="historyLoading"
          :history-loading-older="historyLoadingOlder"
          :history-error="historyError"
          :history-older-error="historyOlderError"
          :busy="chatBusy"
          :sessions-busy="sessionsBusy"
          :sessions-error="sessionsError"
          @session-action="sessionAction"
          :stopping="chatStopping"
          :can-stop="chatCanStop"
          :attachments="chatAttachments"
          :composer-error="tutorComposerError"
          :read-attachment="readTutorAttachment"
          :editing-message-id="editingTutorMessageId"
          :saving-message-edit-id="savingTutorMessageId"
          :message-edit-error="tutorMessageEditError"
          @dismiss-compact="toggleTutor"
          @stop="stopChat"
          @draft-prompt="prepareTutorDraft"
          @send="sendChat"
          @add-attachment="addTutorAttachment"
          @remove-attachment="removeTutorAttachment"
          @paste="handleTutorPaste"
          @drop-files="handleTutorDrop"
          @dismiss-error="tutorComposerError = ''"
          @copy="copyTutorMessage"
          @edit="editTutorMessage"
          @cancel-edit="cancelTutorMessageEdit"
          @save-edit="saveTutorMessageEdit"
          @delete="deleteTutorMessage"
          @retry="retryTutorMessage"
          @export-markdown="exportTutorMarkdown"
          @load-older="tutorHistory.loadOlder"
          @retry-history="tutorHistory.refreshLatest"
          @open-link="openLectureLink"
        />
      </Transition>

    </div>

    <LearningSpaceDialog v-if="showRelationManager" :show="showRelationManager" title="管理依赖" subtitle="添加或移除知识点之间的前置关系，改动即时保存。" width="42rem"
      :closable="!pendingAction" :close-on-backdrop="false" @update:show="showRelationManager = $event">
      <form class="learning-relation-form" @submit.prevent="addRelation">
        <fieldset class="learning-relation-fields" :disabled="!!pendingAction">
          <div>
            <label for="learning-relation-parent">先学</label>
            <LearningSelect id="learning-relation-parent" v-model="relationParentId" label="前置知识点" placeholder="选择前置知识点" :options="relationSelectOptions" :disabled="!!pendingAction" searchable />
          </div>
          <i class="ri-arrow-right-line" aria-hidden="true" />
          <div>
            <label for="learning-relation-child">后学</label>
            <LearningSelect id="learning-relation-child" v-model="relationChildId" label="后续知识点" placeholder="选择后续知识点" :options="relationSelectOptions" :disabled="!!pendingAction" searchable />
          </div>
        </fieldset>
        <div class="learning-relation-submit">
          <p v-if="relationError" class="learning-relation-error" role="alert">{{ relationError }}</p>
          <p v-else-if="hasSelectedRelation" role="status">这条依赖已存在。</p>
          <p v-else-if="relationParentId && relationParentId === relationChildId" role="status">请选择两个不同的知识点。</p>
          <button type="submit" class="learning-relation-add" :disabled="!canAddRelation || !!pendingAction">
            <i class="ri-add-line" aria-hidden="true" />{{ pendingAction === 'addEdge' ? '正在添加…' : '添加依赖' }}
          </button>
        </div>
      </form>
      <section class="learning-relation-list" aria-labelledby="learning-relation-list-label">
        <h3 id="learning-relation-list-label">已设置的依赖 <span>{{ edges.length }}</span></h3>
        <ul v-if="edges.length">
          <li v-for="edge in edges" :key="edge.from_node_id + ':' + edge.to_node_id">
            <span>{{ nodeLabels.get(edge.from_node_id) }}</span><i class="ri-arrow-right-line" aria-hidden="true" /><span>{{ nodeLabels.get(edge.to_node_id) }}</span>
            <button type="button" :disabled="!!pendingAction" :aria-label="'移除 ' + nodeLabels.get(edge.from_node_id) + ' 到 ' + nodeLabels.get(edge.to_node_id) + ' 的依赖'"
              @click="changeRelation('removeEdge', edge.from_node_id, edge.to_node_id)">移除</button>
          </li>
        </ul>
        <p v-else>还没有设置依赖。</p>
      </section>
      <template #footer="{ close }"><button type="button" class="learning-relation-done" :disabled="!!pendingAction" @click="close">完成</button></template>
    </LearningSpaceDialog>

    <LearningSourcePreviewDialog v-if="sourcePreview" :preview="sourcePreview" :busy="sourcePreviewBusy" :error="sourcePreviewError" :can-back="sourcePreviewCanBack"
      @close="closeSourcePreview" @previous="previousSourcePreview" @next="nextSourcePreview" @retry="retrySourcePreview" />

    <LearningNodeEditorDialog v-if="showNodeEdit" v-model:show="showNodeEdit" v-model:draft="nodeDraft" :pending-action="pendingAction"
      :goal-id="goal.id" :before-close="closeNodeEditor" :parent-options="parentSelectOptions" :is-dark="isDark" :field-class="fieldClass"
      @save="saveNode" @remove="removeNode" @open-source="openConceptSource" @open-usage="openConceptUsage" />

    <LearningPathPreparation v-if="pathPreparationMounted" :flow="preparation" :store="store" :goal="goal" />
    <LearningPathDraftDialog v-if="pathDraftVisible" :show="pathDraftVisible" :goal-id="goal.id" :goal-name="goal.name" :existing-nodes="nodes" v-model:nodes="pathDraft"
      :review="pathReview"
      :busy="!!pendingAction" :saving="pendingAction === 'savePath'" :error="pathDraftSaveError"
      :before-close="() => confirmCloseEditor(pathDraft.length > 0)" @update:show="closePathDraft" @save="savePathDraft" @open-usage="openConceptUsage" />

    <LearningReflectionDialog v-if="showEvidence" v-model:show="showEvidence" v-model:draft="reflectionDraft" :pending-action="pendingAction"
      :before-close="() => confirmCloseEditor(!!reflectionDraft.quote.trim())" :is-dark="isDark" :field-class="fieldClass"
      @save="saveReflection" />

  </div>
</template>
