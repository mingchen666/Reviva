import { randomUUID } from 'node:crypto'
import { appendPromptVersion, getPromptVersions } from '../src/utils/conversationPromptVersions.js'
import {
  DEFAULT_CONTEXT_LENGTH, normalizeContextLength, _shouldIncludeInAgentContext,
  _toAgentPlainMessage, _toCtxPaths, knowledgeSources,
} from '../src/utils/agentMessageContext.js'

function editedQuestion(user, edit) {
  if (!edit) return user
  if (typeof edit.content !== 'string' || !edit.content.trim()) throw new Error('提问不能为空。')
  const meta = { ...user.meta, promptHistory: getPromptVersions(user) }
  if (Array.isArray(edit.inputDocument) && edit.inputDocument.some(item => item?.type && item.type !== 'text')) {
    meta.inputDocument = edit.inputDocument
    meta.resolvedContent = String(edit.resolvedContent || edit.content).trim()
  } else {
    delete meta.inputDocument
    delete meta.resolvedContent
  }
  return { ...user, content: edit.content.trim(), meta }
}

// Message rows, media owners and learning events share the workspace database.
// File projections and UI notifications run only after the outer commit succeeds.
export class ConversationHistoryService {
  constructor({ db, mediaLifecycle, learningMemory, isBusy }) {
    this.db = db
    this.mediaLifecycle = mediaLifecycle
    this.learningMemory = learningMemory
    this.isBusy = isBusy
    this.pending = new WeakMap()
  }

  assertAvailable(conversationId) {
    if (typeof conversationId !== 'string' || !conversationId.trim()) throw new Error('对话 ID 无效')
    const conversation = this.db.getConv(conversationId)
    if (!conversation || conversation.architecture === 'learning-space') throw new Error('普通对话不存在')
    if (this.isBusy(conversationId)) throw new Error('当前对话正在生成，请等待完成或先停止任务')
    return conversation
  }

  contextThrough(conversation, user) {
    const limit = normalizeContextLength(conversation.contextLength) || DEFAULT_CONTEXT_LENGTH
    const messages = [user]
    if (limit === 1) return messages
    for (const previous of this.db.conversations.messagesBefore(conversation.id, user.id)) {
      if (!_shouldIncludeInAgentContext(previous)) continue
      messages.push(previous)
      if (messages.length === limit) break
    }
    return messages.reverse()
  }

  prepareSend(request) {
    const { conversationId, userMessageId, msgId } = request
    const conversation = this.assertAvailable(conversationId)
    const user = this.db.getMsg(userMessageId)
    const reply = this.db.getMsg(msgId)
    if (user?.conversationId !== conversationId || user.role !== 'user' ||
        reply?.conversationId !== conversationId || reply.role !== 'assistant' || reply.status !== 'pending') {
      throw new Error('对话消息已变化，请重新打开对话。')
    }
    request.messages = this.contextThrough(conversation, user).map(_toAgentPlainMessage)
  }

  releaseMedia(messageIds) {
    // Bound the number of SQLite parameters even for imported, very long chats.
    for (let i = 0; i < messageIds.length; i += 500) {
      this.mediaLifecycle.onMessagesDeleted(messageIds.slice(i, i + 500))
    }
  }

  snapshot(conversationId, targetId, edit) {
    if (typeof targetId !== 'string' || !targetId) throw new Error('消息 ID 无效')
    if (this.connection !== this.db.db) {
      this.connection = this.db.db
      this.scope = randomUUID()
    }
    const state = this.db.conversations.retryWindow(conversationId, targetId)
    if (edit && targetId !== state.user.id) throw new Error('只能编辑用户提问。')
    const user = editedQuestion(state.user, edit)
    const affected = new Set(state.removed.map(item => item.id))
    if (edit) affected.add(user.id)
    return { ...state, originalUser: state.user, user, affected, version: this.scope + ':' + state.version }
  }

  previewRetry(conversationId, targetId, edit) {
    this.assertAvailable(conversationId)
    const { user, prefixCount, removed, version } = this.snapshot(conversationId, targetId, edit)
    return {
      user, prefixCount, version, deleteCount: removed.length,
      hasAnswer: removed[0]?.role === 'assistant',
      hasLater: removed.some(item => item.role === 'user'),
    }
  }

  beginRetry(request) {
    const { conversationId, retry, msgId, runId } = request
    const conversation = this.assertAvailable(conversationId)
    if (typeof runId !== 'string' || !runId || this.db.getAgentRun(runId) || typeof msgId !== 'string' || !msgId || this.db.getMsg(msgId)) {
      throw new Error('生成任务或消息 ID 无效，请重试。')
    }
    const state = this.snapshot(conversationId, retry.targetId, retry.edit)
    const { user, version, affected } = state
    if (version !== retry.version || user.id !== request.userMessageId) throw new Error('对话已变化，请重新确认。')
    if ((user.meta?.agentId || user.agentId || '') !== request.agentId) throw new Error('原提问的智能体已变化。')
    const items = user.meta?.ctx?.length ? user.meta.ctx : (user.meta?.attachments || [])
    state.context = this.contextThrough(conversation, user)
    request.messages = state.context.map(_toAgentPlainMessage)
    request.ctxPaths = _toCtxPaths(items)
    request.wikiContext = user.meta?.wikiContext || {}
    const events = this.db.learningMemory.eventsForMessages(conversationId, affected)
    state.excludedTargets = new Set(events.map(row => row.target_key))
    this.pending.set(request, state)
  }

  commitRetry(request, result) {
    const state = this.pending.get(request)
    const { conversationId, retry, msgId, runId } = request
    if (!state || !result.content?.trim()) throw new Error('未生成有效回答，已保留原对话。')
    const committed = this.db.db.transaction(() => {
      const current = this.snapshot(conversationId, retry.targetId, retry.edit)
      const conversation = this.db.getConv(conversationId)
      if (state.version !== current.version || !conversation || conversation.architecture === 'learning-space') {
        throw new Error('生成期间对话已变化，请重新打开对话。')
      }
      const { user, removed, prefixCount, affected } = state
      const committedUser = retry.edit ? appendPromptVersion(current.originalUser, user) : user
      const memory = this.db.learningMemory
      memory.removeEvents(memory.eventsForMessages(conversationId, affected))
      this.releaseMedia(removed.map(item => item.id))
      this.db.conversations.removeReplies(conversationId, removed)
      if (retry.edit) {
        this.db.updateMsg(user.id, { content: committedUser.content, meta: committedUser.meta })
      }
      const meta = { ...result.meta, agentId: request.agentId }
      const sources = knowledgeSources(meta.toolCalls || [])
      if (sources.length) meta.kbSources = sources
      const reply = this.db.createMsg({
        ...result, id: msgId, role: 'assistant', status: 'completed', conversationId, parentMsgId: user.id,
        providerId: request.providerId, modelId: request.model, agentId: request.agentId, runId, meta,
      })
      // Imported histories may use timestamps ahead of the local clock.
      if (reply.createdAt < user.createdAt) {
        reply.createdAt = user.createdAt
        this.db.updateMsg(msgId, { created_at: user.createdAt })
      }
      this.db.createAgentRun({
        id: runId, conversation_id: conversationId, agent_id: request.agentId,
        status: 'completed', max_iterations: request.maxIterations ?? 10,
      })
      this.learningMemory.commitAgentRunOperations(runId, { deferRefresh: true })
      return { reply, total: prefixCount + 1, user: committedUser }
    })()
    this.pending.delete(request)
    this.learningMemory.onConversationHistoryChanged(conversationId)
    return committed
  }

  clear(conversationId) {
    const deletedCount = this.db.db.transaction(() => {
      this.assertAvailable(conversationId)
      const ids = this.db.conversations.clearMessages(conversationId)
      this.releaseMedia(ids)
      this.db.deleteLearningByConversation(conversationId)
      return ids.length
    })()
    this.learningMemory.onConversationHistoryChanged(conversationId)
    return { deletedCount }
  }
}
