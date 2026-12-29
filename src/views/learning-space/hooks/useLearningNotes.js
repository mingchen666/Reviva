import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import { buildNoteFolderOptions } from '../utils/noteFolderOptions.js'

export function useLearningNotes({ store, goal, selectedNode, contentTab, view, readerEl, pendingAction, runAction, actionInProgress }) {
  const message = useMessage()
  const messageBox = useMessageBox()
  let disposed = false
  let noteLoadRevision = 0
  let noteFolderRevision = 0
  let noteListLoadedFor = null
  const noteLoading = ref(false)

  const noteDraft = ref({ title: '我的笔记', content: '', folder_id: '' })
  const noteMode = ref('preview')
  const noteView = ref('list')
  const noteSearch = ref('')
  const noteLoadError = ref('')
  let noteListScroll = 0
  const noteList = ref([])
  const noteSnapshot = ref(JSON.stringify({ title: '我的笔记', content: '', folder_id: '' }))
  const noteSaved = computed(() => JSON.stringify({ title: noteDraft.value.title, content: noteDraft.value.content, folder_id: noteDraft.value.folder_id }) === noteSnapshot.value)
  const noteFolders = ref([])
  const noteFoldersLoading = ref(false)
  const noteFoldersError = ref('')
  const noteFolderName = ref('')
  const showNoteFolderCreate = ref(false)
  const noteLocationOpen = ref(false)
  const pendingNoteFolder = ref('')
  const noteFolderError = ref('')
  const noteFolderOptions = computed(() => buildNoteFolderOptions(noteFolders.value, noteDraft.value.folder_id))
  const noteFolder = computed(() => noteFolderOptions.value.find(option => option.value === noteDraft.value.folder_id) || noteFolderOptions.value[0])

  function replaceNoteDraft(note = {}, { preserveMode = false } = {}) {
    noteDraft.value = { ...(note.id ? { id: note.id } : {}), note_id: note.note_id || '', link_missing: !!note.link_missing, title: note.title ?? '我的笔记', content: note.content ?? '', folder_id: note.folder_id || '' }
    if (!preserveMode) noteMode.value = note.id ? 'preview' : 'edit'
    closeNoteLocation()
    noteSnapshot.value = JSON.stringify({ title: noteDraft.value.title, content: noteDraft.value.content, folder_id: noteDraft.value.folder_id })
  }
  function openNoteLocation() {
    pendingNoteFolder.value = noteDraft.value.folder_id
    noteLocationOpen.value = true
  }
  function closeNoteLocation() {
    noteLocationOpen.value = false
    showNoteFolderCreate.value = false
    noteFolderName.value = ''
    noteFolderError.value = ''
  }
  function confirmNoteLocation() {
    if (pendingAction.value || noteFoldersLoading.value || noteFoldersError.value || noteDraft.value.link_missing) return
    if (!noteFolderOptions.value.some(option => option.value === pendingNoteFolder.value && !option.disabled)) return
    noteDraft.value.folder_id = pendingNoteFolder.value
    closeNoteLocation()
  }

  async function loadNoteFolders() {
    const revision = ++noteFolderRevision, client = store.api, session = store.sessionId, goalId = goal.value?.id
    if (!goalId) return
    noteFoldersLoading.value = true; noteFoldersError.value = ''
    try {
      if (typeof client.listNoteFolders !== 'function') throw new Error('当前桌面实例尚未加载笔记目录接口，请在完成当前工作后重新打开应用。')
      const folders = await client.listNoteFolders(goalId)
      if (disposed || revision !== noteFolderRevision || session !== store.sessionId || client !== store.api || goalId !== goal.value?.id) return
      noteFolders.value = folders
    } catch (error) {
      if (!disposed && revision === noteFolderRevision && session === store.sessionId && client === store.api && goalId === goal.value?.id) noteFoldersError.value = error.message || '读取笔记目录失败，请重试。'
    } finally { if (revision === noteFolderRevision) noteFoldersLoading.value = false }
  }
  async function openNoteFolderCreate() {
    showNoteFolderCreate.value = true
    noteFolderName.value = ''; noteFolderError.value = ''
    await nextTick()
    document.getElementById('learning-note-folder-name')?.focus()
  }
  function closeNoteFolderCreate() {
    showNoteFolderCreate.value = false
    noteFolderName.value = ''; noteFolderError.value = ''
    nextTick(() => document.getElementById('learning-note-folder-create-button')?.focus())
  }
  async function createNoteFolder() {
    if (pendingAction.value || !noteFolderName.value.trim()) return
    const client = store.api, session = store.sessionId, goalId = goal.value?.id, nodeId = selectedNode.value?.id
    const parentId = pendingNoteFolder.value, name = noteFolderName.value.trim()
    pendingAction.value = 'createNoteFolder'; noteFolderError.value = ''
    try {
      const folder = await store.createNoteFolder(goalId, { parentId, name })
      if (disposed || session !== store.sessionId || client !== store.api || goalId !== goal.value?.id || nodeId !== selectedNode.value?.id) return
      noteFolders.value = [...noteFolders.value.filter(item => item.id !== folder.id), folder]
      pendingNoteFolder.value = folder.id
      closeNoteFolderCreate()
    } catch (error) {
      if (!disposed && session === store.sessionId && client === store.api && goalId === goal.value?.id && nodeId === selectedNode.value?.id) noteFolderError.value = error.message || '创建目录失败，请重试。'
    } finally { pendingAction.value = '' }
  }
  watch([() => store.api, () => store.sessionId, () => goal.value?.id], () => {
    ++noteFolderRevision
    noteFolders.value = []; noteFoldersError.value = ''; noteFoldersLoading.value = false
    if (contentTab.value === 'notes') loadNoteFolders()
  })
  watch(contentTab, tab => {
    if (tab === 'notes') {
      loadNoteFolders()
      loadNotes()
    }
    else closeNoteLocation()
  })
  watch(view, value => { if (value !== 'learn') closeNoteLocation() })

  async function confirmDiscardNote() {
    if (noteSaved.value && !noteFolderName.value.trim()) return true
    return messageBox.confirm({ title: '笔记还没有保存', message: '要放弃这条笔记的改动吗？', confirmText: '放弃改动', cancelText: '继续编辑', variant: 'warning' })
  }

  async function loadNotes(options = {}) {
    const goalId = goal.value?.id
    const nodeId = selectedNode.value?.id
    const client = store.api
    const session = store.sessionId
    const force = options?.force === true
    if (!goalId || !nodeId) return
    if (!force && noteListLoadedFor?.client === client && noteListLoadedFor.session === session
      && noteListLoadedFor.goalId === goalId && noteListLoadedFor.nodeId === nodeId) return
    const revision = ++noteLoadRevision
    noteList.value = []
    noteView.value = 'list'
    noteSearch.value = ''
    noteListScroll = 0
    noteLoadError.value = ''
    noteLoading.value = false
    replaceNoteDraft()
    noteLoading.value = true
    try {
      const notes = await client.listNotes(goalId, nodeId)
      if (disposed || client !== store.api || revision !== noteLoadRevision || goal.value?.id !== goalId || selectedNode.value?.id !== nodeId) return
      noteList.value = notes
      noteListLoadedFor = { client, session, goalId, nodeId }
    } catch (error) {
      if (revision === noteLoadRevision && client === store.api && session === store.sessionId) {
        noteLoadError.value = error.message || '加载节点记录失败'
        if (contentTab.value !== 'notes') message.error(noteLoadError.value)
      }
    } finally {
      if (revision === noteLoadRevision && client === store.api && session === store.sessionId) noteLoading.value = false
    }
  }

  watch([() => store.api, () => store.sessionId, () => goal.value?.id, () => selectedNode.value?.id], () => {
    ++noteLoadRevision
    noteListLoadedFor = null
    noteList.value = []
    noteLoadError.value = ''
    noteLoading.value = false
    noteView.value = 'list'
    noteSearch.value = ''
    noteListScroll = 0
    replaceNoteDraft()
    if (contentTab.value === 'notes') loadNotes()
  }, { immediate: true })

  async function refreshTutorNotes(goalId, nodeId, client, session) {
    if (!nodeId || selectedNode.value?.id !== nodeId || goal.value?.id !== goalId) return
    const revision = noteLoadRevision
    const notes = await client.listNotes(goalId, nodeId)
    if (disposed || client !== store.api || session !== store.sessionId || revision !== noteLoadRevision || selectedNode.value?.id !== nodeId || goal.value?.id !== goalId) return
    noteList.value = notes
    noteListLoadedFor = { client, session, goalId, nodeId }
    if (noteSaved.value && noteDraft.value.id) {
      const saved = notes.find(note => note.id === noteDraft.value.id)
      if (saved) replaceNoteDraft(saved, { preserveMode: true })
    }
  }

  function enterNoteDetail(note) {
    noteListScroll = readerEl.value?.scrollTop || 0
    replaceNoteDraft(note)
    noteView.value = 'detail'
  }

  async function selectNote(note) {
    if (noteView.value !== 'list' || noteLoading.value || actionInProgress()) return
    enterNoteDetail(note)
    await nextTick()
    if (readerEl.value) readerEl.value.scrollTop = 0
    readerEl.value?.querySelector('.learning-note-heading')?.focus({ preventScroll: true })
  }

  async function createNoteDraft() {
    if (noteView.value !== 'list' || noteLoading.value || actionInProgress()) return
    enterNoteDetail({ folder_id: noteDraft.value.folder_id })
    await nextTick()
    if (readerEl.value) readerEl.value.scrollTop = 0
    const title = document.getElementById('learning-note-title')
    title?.focus({ preventScroll: true })
    title?.select()
  }

  async function returnToNoteList() {
    const revision = noteLoadRevision
    if (actionInProgress() || !await confirmDiscardNote() || disposed || revision !== noteLoadRevision) return
    const noteId = noteDraft.value.id
    replaceNoteDraft(noteList.value.find(note => note.id === noteId))
    noteView.value = 'list'
    await nextTick()
    const reader = readerEl.value
    if (!reader || contentTab.value !== 'notes') return
    reader.scrollTop = noteListScroll
    const row = noteId && reader.querySelector(`[data-learning-note="${CSS.escape(noteId)}"]`)
    const target = row || reader.querySelector('#learning-note-list-heading')
    if (target === row) row.scrollIntoView({ block: 'nearest' })
    target?.focus({ preventScroll: true })
  }

  async function saveNote() {
    if (!selectedNode.value || noteLoading.value || noteDraft.value.link_missing || noteFoldersLoading.value || noteFoldersError.value) return
    const goalId = goal.value.id
    const nodeId = selectedNode.value.id
    const session = store.sessionId, client = store.api
    const draft = noteDraft.value
    const original = JSON.parse(noteSnapshot.value)
    const changes = draft.id ? { id: draft.id } : {}
    for (const field of ['title', 'folder_id', 'content']) {
      if (!draft.id || draft[field] !== original[field]) changes[field] = draft[field]
    }
    if (changes.content?.length > 100000) {
      message.error('笔记正文超过 100000 字符，请缩短后再保存。当前输入已保留，也可以前往笔记中心继续编辑。')
      return
    }
    if (draft.id && changes.content !== undefined) changes.baseContent = original.content
    await runAction('saveNote', async () => {
      const saved = await store.saveNote(goalId, nodeId, changes)
      if (disposed || session !== store.sessionId || client !== store.api || goalId !== goal.value?.id || nodeId !== selectedNode.value?.id || draft !== noteDraft.value) return
      replaceNoteDraft(saved, { preserveMode: true })
      message.success(store.isDemo ? '示例笔记已保存' : '笔记已保存到笔记中心')
      noteList.value = [saved, ...noteList.value.filter(note => note.id !== saved.id)]
      noteListLoadedFor = { client, session, goalId, nodeId }
    }, '保存笔记失败')
  }

  onBeforeUnmount(() => {
    disposed = true
    ++noteLoadRevision
    ++noteFolderRevision
  })

  return {
    noteLoading, noteDraft, noteMode, noteView, noteSearch, noteLoadError, noteList, noteSaved,
    noteFolders, noteFoldersLoading, noteFoldersError, noteFolderName, showNoteFolderCreate,
    noteLocationOpen, pendingNoteFolder, noteFolderError, noteFolderOptions, noteFolder,
    replaceNoteDraft, openNoteLocation, closeNoteLocation, confirmNoteLocation, loadNoteFolders,
    openNoteFolderCreate, closeNoteFolderCreate, createNoteFolder, confirmDiscardNote,
    loadNotes, refreshTutorNotes, selectNote, createNoteDraft, returnToNoteList, saveNote,
  }
}
