import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import { useTutorDrafts } from './useTutorDrafts.js'
import { useTutorHistory } from './useTutorHistory.js'
import { addTutorAttachments, MAX_TUTOR_IMAGES, readImageFile } from '../utils/tutorAttachments.js'
import { tutorMessageLimitError } from '../utils/tutorMessageLimits.js'
import { cleanErrorMessage } from '../utils/learningErrors.js'

export function useLearningTutor({ store, goal, selectedNode, tutorVisible, tutorPanelEl, modelRequest, runAction, actionInProgress, refreshTutorNotes }) {
  const message = useMessage()
  const messageBox = useMessageBox()
  let disposed = false
  let chatListenerRefs = []
  let subscribedChatEvents = null
  let activeChatRequestId = ''

  const chatText = ref('')
  const chatAttachments = ref([])
  const tutorComposerError = ref('')
  const chatBusy = ref(false)
  const chatStopping = ref(false)
  const chatCanStop = ref(false)
  const editingTutorMessageId = ref('')
  const savingTutorMessageId = ref('')
  const tutorMessageEditError = ref('')
  const temporaryAgentId = ref('')
  const temporaryTeachingMode = ref('')

  useTutorDrafts({ store, goal, text: chatText, agentId: temporaryAgentId, teachingMode: temporaryTeachingMode, attachments: chatAttachments })
  const sessionsBusy = ref(false)
  const sessionsError = ref('')
  async function sessionAction(method, ...args) {
    if (chatBusy.value || sessionsBusy.value || editingTutorMessageId.value || actionInProgress() || !goal.value) return
    sessionsBusy.value = true; sessionsError.value = ''
    try { await store.sessionAction(method, goal.value.id, ...args) }
    catch (error) { sessionsError.value = cleanErrorMessage(error, '会话操作失败，请重试。') }
    finally { sessionsBusy.value = false }
  }
  const tutorHistory = useTutorHistory({ store, goal, enabled: tutorVisible })
  const { messages: chatMessages, hasMore: historyHasMore, loading: historyLoading, loadingOlder: historyLoadingOlder, error: historyError, olderError: historyOlderError, key: historyKey } = tutorHistory
  watch(historyKey, () => { tutorComposerError.value = '' })

  async function sendChat({ retryUserMessageId = '', editedText = '' } = {}) {
    if ((!retryUserMessageId && !chatText.value.trim() && !chatAttachments.value.length) || !goal.value || chatBusy.value || sessionsBusy.value || historyLoading.value || (historyError.value && !chatMessages.value.length)) return
    const agentId = temporaryAgentId.value || goal.value.default_agent_id
    const configured = modelRequest(agentId)
    if (!configured) return
    const goalId = goal.value.id
    const conversationId = goal.value.conversation_id
    const nodeId = selectedNode.value?.id || ''
    const session = store.sessionId
    const client = store.api
    const previousUser = retryUserMessageId ? chatMessages.value.find(item => item.id === retryUserMessageId && item.role === 'user') : null
    if (retryUserMessageId && !previousUser) { tutorMessageEditError.value = '这条消息已不在当前对话中，请重新加载历史。'; return }
    const submittedText = retryUserMessageId ? String(editedText || previousUser.content || '') : chatText.value
    const messageLimitError = tutorMessageLimitError(submittedText.trim())
    if (messageLimitError) {
      tutorComposerError.value = messageLimitError
      return
    }
    const userText = retryUserMessageId ? submittedText.trim() : submittedText.trim() || '请帮我解读图片中的内容。'
    if (!userText) { tutorMessageEditError.value = '消息内容不能为空。'; return }
    const draftText = chatText.value
    const draftAttachments = chatAttachments.value
    const attachments = retryUserMessageId ? [] : chatAttachments.value.map(item => ({ name: item.name, mimeType: item.mimeType, sizeBytes: item.sizeBytes, dataUrl: item.dataUrl }))
    const requestId = `learn_${Date.now()}_${Math.random().toString(36).slice(2)}`
    tutorComposerError.value = ''
    if (!retryUserMessageId) { chatText.value = ''; chatAttachments.value = [] }
    const userMessageId = retryUserMessageId || `${requestId}-user`
    if (previousUser) {
      previousUser.content = userText
      const retryIndex = chatMessages.value.findIndex(item => item.id === retryUserMessageId)
      if (retryIndex >= 0) chatMessages.value.splice(retryIndex + 1)
    } else chatMessages.value.push({ id: userMessageId, role: 'user', content: userText, attachments })
    chatMessages.value.push({ id: `${requestId}-assistant`, role: 'assistant', content: '', agentId })
    // Keep the actual message, not its array index: older pages may be prepended
    // while this reply is streaming.
    const assistant = chatMessages.value.at(-1)
    chatBusy.value = true
    chatCanStop.value = store.isDemo
    activeChatRequestId = requestId
    let failed = false, retryRejected = false
    try {
      const result = await client.chat({ requestId, ...(retryUserMessageId ? { retryUserMessageId } : { msgId: userMessageId }), goalId, conversationId, nodeId, userText, attachments, agentId, teachingMode: temporaryTeachingMode.value || undefined, ...configured })
      if (goal.value?.id === goalId && client === store.api && session === store.sessionId) {
        if (result?.msgId) assistant.id = result.msgId
        if (typeof result?.content === 'string') assistant.content = result.content
        if (result?.citations) assistant.citations = result.citations
        if (result?.activities) assistant.activities = result.activities
        if (result?.usage) assistant.usage = result.usage
        // 失败和停止的回复已经保存在历史里，用户消息不再放回输入框，避免再次发送时出现两条相同的问题；改由回复上的“重试”重新生成。
        if (result?.success === false) {
          failed = true
          assistant.status = result.cancelled ? 'cancelled' : 'error'
          assistant.errorCode = result.cancelled ? 'ABORTED' : result.code || ''
          assistant.errorMessage = result.cancelled ? '已停止生成' : result.error || '导师回复失败'
        } else assistant.status = 'completed'
      }
    } catch (error) {
      failed = true
      if (goal.value?.id === goalId && client === store.api && session === store.sessionId) {
        // 请求在保存消息之前就被拒绝：去掉本地占位，把原输入放回输入框。重试被拒绝时本地已删掉后续消息，需要按已保存历史重新加载。
        const detail = error.message || String(error)
        if (retryUserMessageId) {
          retryRejected = true
          tutorComposerError.value = `没有重新生成：${detail}`
        } else {
          chatMessages.value = chatMessages.value.filter(item => item !== assistant && item.id !== userMessageId)
          if (!chatText.value) chatText.value = draftText
          if (!chatAttachments.value.length) chatAttachments.value = draftAttachments
          tutorComposerError.value = `发送失败：${detail}。输入内容已放回输入框。`
        }
      }
    } finally {
      activeChatRequestId = ''
      temporaryAgentId.value = ''
      temporaryTeachingMode.value = ''
      try {
        if (!disposed && client === store.api && session === store.sessionId) {
          await store.refresh(goalId)
          if (assistant.activities?.some(activity => activity.toolName === 'save_current_node_note')) await refreshTutorNotes(goalId, nodeId, client, session)
          if (retryRejected && goal.value?.id === goalId) await tutorHistory.reload()
          else if (!failed && goal.value?.id === goalId) await tutorHistory.refreshLatest()
        }
      } catch (error) { message.error(error.message || '刷新对话失败，当前回复仍保留在页面。') }
      chatBusy.value = false
      chatStopping.value = false
      chatCanStop.value = false
    }
  }

  async function stopChat() {
    if (!activeChatRequestId || chatStopping.value || !chatCanStop.value) return
    chatStopping.value = true
    try { await store.chatEvents.cancel(activeChatRequestId) }
    catch (error) { chatStopping.value = false; message.error(error.message || '停止失败，请重试。') }
  }

  async function addTutorAttachment() {
    if (chatBusy.value) return
    if (typeof store.api.pickImages !== 'function') { tutorComposerError.value = store.isDemo ? '示例模式不读取本地文件。可以把图片直接粘贴到输入框里体验。' : '当前桌面实例尚未加载图片选择接口，请重新打开应用后再试。'; return }
    if (chatAttachments.value.length >= MAX_TUTOR_IMAGES) { tutorComposerError.value = `每条消息最多 ${MAX_TUTOR_IMAGES} 张图片，请先移除一些再添加。`; return }
    const session = store.sessionId, key = historyKey.value
    try {
      const picked = await store.api.pickImages()
      if (disposed || session !== store.sessionId || key !== historyKey.value || !Array.isArray(picked) || !picked.length) return
      applyTutorAttachments(picked)
    } catch (error) {
      if (!disposed && session === store.sessionId) tutorComposerError.value = error.message || '添加图片失败，请重试。'
    }
  }

  function applyTutorAttachments(incoming) {
    const result = addTutorAttachments(chatAttachments.value, incoming)
    chatAttachments.value = result.attachments
    tutorComposerError.value = result.error
  }

  function removeTutorAttachment(index) {
    chatAttachments.value = chatAttachments.value.filter((_, current) => current !== index)
    tutorComposerError.value = ''
  }

  async function handleTutorPaste(event) {
    const files = [...(event.clipboardData?.files || [])]
    // Word、Excel 复制文字时会附带一张渲染图；剪贴板里有纯文本时按文字粘贴。
    if (!files.length || event.clipboardData?.getData('text/plain')?.trim()) return
    event.preventDefault()
    await handleTutorDrop(files)
  }

  async function handleTutorDrop(files) {
    if (!Array.isArray(files) || !files.length) return
    if (chatBusy.value) { tutorComposerError.value = '导师回复完成后再添加图片。'; return }
    const session = store.sessionId, key = historyKey.value
    const attachments = await Promise.all(files.map(readImageFile))
    if (disposed || session !== store.sessionId || key !== historyKey.value) return
    applyTutorAttachments(attachments)
  }

  function readTutorAttachment(goalId, attachmentId) {
    if (typeof store.api.readAttachment !== 'function') return Promise.reject(new Error('当前桌面实例尚未加载图片读取接口，请重新打开应用后再试。'))
    return store.api.readAttachment(goalId, attachmentId)
  }

  async function copyTutorMessage(messageData) {
    try { await navigator.clipboard.writeText(messageData.content || ''); message.success('消息已复制') } catch { message.error('复制失败，请检查剪贴板权限') }
  }

  async function editTutorMessage(messageData) {
    if (messageData.role !== 'user' || chatBusy.value || sessionsBusy.value) return
    editingTutorMessageId.value = messageData.id
    tutorMessageEditError.value = ''
  }

  function cancelTutorMessageEdit(messageData) {
    if (savingTutorMessageId.value === messageData?.id) return
    if (editingTutorMessageId.value === messageData?.id) editingTutorMessageId.value = ''
    tutorMessageEditError.value = ''
  }

  async function saveTutorMessageEdit({ message: messageData, content }) {
    if (chatBusy.value || sessionsBusy.value || savingTutorMessageId.value || !goal.value || editingTutorMessageId.value !== messageData?.id) return
    const messageLimitError = tutorMessageLimitError(String(content ?? '').trim())
    if (messageLimitError) { tutorMessageEditError.value = messageLimitError; return }
    const configured = modelRequest(temporaryAgentId.value || goal.value.default_agent_id)
    if (!configured) { tutorMessageEditError.value = '请先在设置中配置可用的聊天模型。'; return }
    const goalId = goal.value.id, conversationId = goal.value.conversation_id
    const session = store.sessionId, client = store.api, messageId = messageData.id
    savingTutorMessageId.value = messageId
    tutorMessageEditError.value = ''
    try {
      await store.updateUserMessage(goalId, messageId, content)
      if (disposed || session !== store.sessionId || client !== store.api || goal.value?.id !== goalId || goal.value?.conversation_id !== conversationId) throw new Error('目标或会话已切换，编辑没有应用到当前对话。')
      const current = chatMessages.value.find(item => item.id === messageId)
      if (current) current.content = content
      editingTutorMessageId.value = ''
      await sendChat({ retryUserMessageId: messageId, editedText: content })
    } catch (error) {
      if (!disposed && session === store.sessionId && client === store.api && goal.value?.id === goalId && editingTutorMessageId.value === messageId) tutorMessageEditError.value = error.message || '保存消息失败，请重试。'
    } finally { if (savingTutorMessageId.value === messageId) savingTutorMessageId.value = '' }
  }

  async function deleteTutorMessage(messageData) {
    if (!goal.value || chatBusy.value || sessionsBusy.value) return
    const goalId = goal.value.id, key = historyKey.value, client = store.api
    if (!await messageBox.confirm({ title: '删除这条消息？', message: messageData.role === 'user' ? '只删除这条提问，导师的回复会保留。删除后不能恢复。' : '只删除这条回复，你的提问会保留。删除后不能恢复。', confirmText: '删除', cancelText: '取消', variant: 'warning' })) return
    await runAction('delete-message', async () => {
      await client.deleteMessage(goalId, messageData.id)
      if (disposed || client !== store.api || key !== historyKey.value) return
      // 分页合并只能新增和更新，删除要直接从本地列表移除，否则这一行会一直留着。
      tutorHistory.removeMessage(messageData.id)
      if (editingTutorMessageId.value === messageData.id) editingTutorMessageId.value = ''
      await nextTick()
      tutorPanelEl.value?.focusLog()
      await store.refresh(goalId)
    }, '删除消息失败')
  }

  async function retryTutorMessage(messageData) {
    if (chatBusy.value || sessionsBusy.value || messageData.role !== 'assistant') return
    const index = chatMessages.value.findIndex(item => item.id === messageData.id)
    const previous = chatMessages.value[index - 1]
    if (!previous || previous.role !== 'user') return
    const later = chatMessages.value.length - index - 1
    if (later > 0 && !await messageBox.confirm({ title: '重新生成这条回复？', message: `重新生成会删除这条回复之后的 ${later} 条消息，删除后不能恢复。`, confirmText: '删除并重新生成', cancelText: '取消', variant: 'warning' })) return
    await sendChat({ retryUserMessageId: previous.id, editedText: previous.content || '' })
  }

  async function exportTutorMarkdown(messageData) {
    if (store.isDemo) { message.info('示例模式不写入本地文件。退出示例后可以把导师回复导出为 Markdown 文件。'); return }
    const title = selectedNode.value?.title || goal.value?.name || '导师回复'
    try {
      const result = await window.electronAPI?.saveTextFile?.({ title: '导出导师回复', defaultPath: `${title.replace(/[\\/:*?"<>|]/g, '_')}.md`, filters: [{ name: 'Markdown', extensions: ['md'] }], defaultExtension: 'md' }, `# ${title}\n\n${messageData.content || ''}\n`)
      if (result?.success) message.success('导师回复已导出为 Markdown 文件')
      else if (result && !result.canceled && !result.cancelled) message.error(result.error || '导出失败，请重试。')
    } catch (error) { message.error(error.message || '导出失败，请重试。') }
  }

  function bindChatListeners() {
    subscribedChatEvents?.removeListener('chunk', chatListenerRefs[0])
    subscribedChatEvents?.removeListener('error', chatListenerRefs[1])
    subscribedChatEvents?.removeListener('started', chatListenerRefs[2])
    subscribedChatEvents = store.chatEvents
    if (!subscribedChatEvents) return
    chatListenerRefs = [
      subscribedChatEvents.onChunk(data => {
        if (!activeChatRequestId || data.requestId !== activeChatRequestId) return
        const assistant = chatMessages.value[chatMessages.value.length - 1]
        if (data.chunk?.type === 'content' && assistant?.role === 'assistant') assistant.content += data.chunk.text || ''
        if (data.chunk?.type === 'content_replace' && assistant?.role === 'assistant') assistant.content = data.chunk.text || ''
        if (data.chunk?.type === 'activity' && assistant?.role === 'assistant') {
          const activity = data.chunk.activity
          assistant.activities = [...(assistant.activities || []).filter(item => item.id !== activity.id), activity]
        }
        if (data.chunk?.type === 'usage' && assistant?.role === 'assistant') assistant.usage = data.chunk.usage || {}
      }),
      subscribedChatEvents.onError(data => {
        if (!activeChatRequestId || data.requestId !== activeChatRequestId || !data.error) return
        const assistant = chatMessages.value[chatMessages.value.length - 1]
        if (assistant?.role === 'assistant') assistant.errorMessage = `发生错误：${data.error}`
      }),
      subscribedChatEvents.onStarted?.(data => {
        if (activeChatRequestId && data.requestId === activeChatRequestId) {
          chatCanStop.value = true
          if (data.msgId && chatMessages.value.at(-1)?.role === 'assistant') chatMessages.value.at(-1).id = data.msgId
        }
      }),
    ]
  }

  onMounted(bindChatListeners)
  onBeforeUnmount(() => {
    disposed = true
    subscribedChatEvents?.removeListener('chunk', chatListenerRefs[0])
    subscribedChatEvents?.removeListener('error', chatListenerRefs[1])
    subscribedChatEvents?.removeListener('started', chatListenerRefs[2])
  })

  return {
    chatText, chatAttachments, tutorComposerError, chatBusy, chatStopping, chatCanStop,
    editingTutorMessageId, savingTutorMessageId, tutorMessageEditError, temporaryAgentId, temporaryTeachingMode,
    sessionsBusy, sessionsError, sessionAction, tutorHistory, chatMessages,
    historyHasMore, historyLoading, historyLoadingOlder, historyError, historyOlderError, historyKey,
    sendChat, stopChat, addTutorAttachment, removeTutorAttachment, handleTutorPaste, handleTutorDrop, readTutorAttachment,
    copyTutorMessage, editTutorMessage, cancelTutorMessageEdit, saveTutorMessageEdit, deleteTutorMessage, retryTutorMessage, exportTutorMarkdown,
  }
}
