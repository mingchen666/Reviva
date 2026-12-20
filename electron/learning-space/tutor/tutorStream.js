import crypto from 'node:crypto'
import { createDeepAgent } from 'deepagents'
import { isAIMessage, isAIMessageChunk, isToolMessage } from '@langchain/core/messages'
import { _attachImagesToUserMessages, toLangchainMessages } from '../../agents/messages/messageAdapters.js'
import { calcCost } from '../../agents/runtime/modelCosts.js'
import { recursionLimitForMaxIterations } from '../../agents/runtime/toolSelection.js'
import { configureTutorModelContext, tutorAgentOptions, TUTOR_OUTPUT_TAG } from './tutorAgent.js'
import { learningMcpBinding } from './tutorMcpTools.js'

const emptyUsage = () => ({ inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, thinkingTokens: 0 })
const nonNegative = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0
const isAssistant = message => isAIMessage(message) || isAIMessageChunk(message) || message?.role === 'assistant' || message?.type === 'ai'

function messageText(message) {
  if (typeof message?.content === 'string') return message.content
  return (Array.isArray(message?.content) ? message.content : [])
    .map(block => typeof block === 'string' ? block : block?.type === 'text' ? block.text || '' : '').join('')
}
function hasReasoningBlock(message) {
  return Array.isArray(message?.content) && message.content.some(block => ['thinking', 'reasoning'].includes(block?.type))
}

function messageUsage(message) {
  const usage = message?.usage_metadata || message?.response_metadata?.tokenUsage || message?.response_metadata?.usage
  if (!usage) return null
  return {
    inputTokens: nonNegative(usage.input_tokens ?? usage.inputTokens ?? usage.prompt_tokens),
    outputTokens: nonNegative(usage.output_tokens ?? usage.outputTokens ?? usage.completion_tokens),
    cacheReadTokens: nonNegative(usage.input_token_details?.cache_read ?? usage.cache_read_tokens ?? usage.cacheReadTokens),
    cacheWriteTokens: nonNegative(usage.input_token_details?.cache_creation ?? usage.cache_write_tokens ?? usage.cacheWriteTokens),
    thinkingTokens: nonNegative(usage.output_token_details?.reasoning ?? usage.thinking_tokens ?? usage.thinkingTokens),
  }
}

// Each model turn has its own text and usage. Updates are authoritative snapshots,
// never extra deltas: a tool round must not repeat text or count its usage twice.
export function createTutorStreamState(sendChunk, toolLabels = {}) {
  const turns = new Map()
  let activeKey = ''
  const state = { content: '', usage: emptyUsage(), activities: [] }
  const defaultToolLabels = {
    read_learning_source: '读取关联资料', read_current_learning_context: '核对学习目标',
    save_current_lecture: '保存讲义', create_learning_branch: '创建学习分支',
    read_current_node_notes: '查看当前节点笔记', save_current_node_note: '保存当前节点笔记',
    understand_learning_image: '理解图片附件',
  }
  function updateActivity({ id, toolName, status }) {
    if (!id || !toolName) return
    const existing = state.activities.find(item => item.id === id)
    if (existing) existing.status = status
    const label = toolLabels[toolName] || defaultToolLabels[toolName] || '调用学习工具'
    if (existing) existing.label = label
    else state.activities.push({ id, toolName, label, status })
    sendChunk({ type: 'activity', activity: { id, toolName, label, status } })
  }
  function publishUsage() { sendChunk({ type: 'usage', usage: { ...state.usage } }) }
  function turnFor(message, metadata = {}, snapshot = false) {
    let key = message.id || (metadata.langgraph_step != null ? `step:${metadata.langgraph_step}` : '')
    if (!key) key = activeKey && !turns.get(activeKey)?.complete ? activeKey : `turn:${turns.size}`
    // Some compatible providers omit IDs on tokens but supply one on completion.
    if (!turns.has(key) && snapshot && activeKey && !turns.get(activeKey).complete) {
      const current = turns.get(activeKey)
      turns.delete(activeKey)
      turns.set(key, current)
    }
    if (!turns.has(key)) turns.set(key, { text: '', usage: emptyUsage(), complete: false })
    activeKey = key
    return turns.get(key)
  }
  function publish() {
    const content = [...turns.values()].filter(turn => turn.visible !== false).map(turn => turn.text).filter(Boolean).join('\n\n')
    state.usage = emptyUsage()
    for (const turn of turns.values()) for (const key of Object.keys(state.usage)) state.usage[key] += turn.usage[key]
    if (content !== state.content) {
      const chunk = content.startsWith(state.content)
        ? { type: 'content', text: content.slice(state.content.length) }
        : { type: 'content_replace', text: content }
      state.content = content
      sendChunk(chunk)
    }
  }
  state.accept = (mode, data) => {
    if (mode === 'messages') {
      const [message, metadata] = data
      if (!isAssistant(message)) return
      const turn = turnFor(message, metadata)
      if (turn.complete) return
      turn.visible = !Array.isArray(metadata?.tags) || metadata.tags.includes(TUTOR_OUTPUT_TAG)
      if (hasReasoningBlock(message)) updateActivity({ id: `thinking:${message.id || activeKey}`, toolName: 'thinking', status: 'running' })
      if (turn.visible) turn.text += messageText(message)
      for (const call of [...(message.tool_calls || []), ...(message.tool_call_chunks || [])]) {
        const id = call.id || `${call.index ?? 0}:${call.name || call.tool || 'tool'}`
        const toolName = call.name || call.tool
        if (toolName) updateActivity({ id, toolName, status: 'running' })
      }
      const usage = messageUsage(message)
      if (usage) for (const key of Object.keys(usage)) turn.usage[key] += usage[key]
    } else if (mode === 'updates') {
      for (const update of Object.values(data || {})) {
        for (const message of update?.messages || []) {
          if (hasReasoningBlock(message)) updateActivity({ id: `thinking:${message.id || 'latest'}`, toolName: 'thinking', status: 'completed' })
          if (!isAssistant(message)) continue
          const turn = turnFor(message, {}, true)
          turn.text = messageText(message)
          turn.usage = messageUsage(message) || turn.usage
          turn.complete = true
        }
        for (const message of update?.messages || []) {
          if (isToolMessage(message) || message?.type === 'tool' || message?.role === 'tool') {
            const name = message.name || message.additional_kwargs?.name || ''
            updateActivity({ id: message.tool_call_id || message.toolCallId, toolName: name, status: message.status === 'error' ? 'error' : 'completed' })
          }
          for (const call of message?.tool_calls || []) updateActivity({ id: call.id, toolName: call.name, status: 'completed' })
        }
      }
    } else return
    publish()
    publishUsage()
  }
  return state
}

// Called only by AgentService. DeepAgents retains its standard middleware, with
// its tools restricted by the learning-space boundary and an in-memory backend.
export async function runTutorStream(service, request, learningTools = [], agentFactory = createDeepAgent) {
  const started = Date.now()
  const requestId = request.requestId || crypto.randomUUID()
  const msgId = request.msgId
  if (!msgId) throw new Error('Missing message ID')
  if (service._activeStreams.has(requestId)) throw new Error('导师请求正在运行')
  const db = service._db
  const repository = db.learningSpace
  const database = db.db
  const assertWorkspace = () => {
    if (service._db !== db || db.learningSpace !== repository || db.db !== database) throw new Error('工作区已切换，请重新打开学习目标后再对话。')
  }
  const abortController = new AbortController()
  const assertActive = () => {
    abortController.signal.throwIfAborted()
    assertWorkspace()
    request.assertLearningScope?.()
  }
  const send = (channel, data) => service._send(channel, { requestId, msgId, ...data })
  const mcpLabels = Object.fromEntries((learningTools || []).flatMap(item => {
    const binding = learningMcpBinding(item)
    if (!binding || !item?.name) return []
    const server = binding.serverId === 'exa' ? 'Exa' : binding.serverId === 'jina-mcp-server' ? 'Jina' : 'Firecrawl'
    return [[item.name, `${server} · ${String(binding.originalName || item.name).slice(0, 72)}`]]
  }))
  const state = createTutorStreamState(chunk => send('chat:chunk', { chunk }), mcpLabels)
  service._activeStreams.set(requestId, { abortController, msgId })
  let usageRecorded = false
  function save(status, error = {}) {
    assertWorkspace()
    const latencyMs = Date.now() - started
    const cost = calcCost(request.model, state.usage)
    const usage = { ...state.usage, cost }
    const tokens = {
      input_tokens: usage.inputTokens, output_tokens: usage.outputTokens,
      cache_read_tokens: usage.cacheReadTokens, cache_write_tokens: usage.cacheWriteTokens,
      thinking_tokens: usage.thinkingTokens, latency_ms: latencyMs, cost,
    }
    db.updateMsg(msgId, { content: state.content, status, ...tokens, ...error,
      ...(request.learningCitations ? { meta: { learningSpace: { goalId: request.learningGoalId, nodeId: request.learningNodeId, agentId: request.agentId, mode: request.learningMode, webSearchPolicy: request.webSearchPolicy }, citations: request.learningCitations, activities: state.activities } } : {}),
    })
    if (!usageRecorded && Object.values(state.usage).some(value => value > 0)) {
      db.createTokenUsage({ ...tokens, provider_id: request.providerId, model_id: request.model,
        agent_id: request.agentId || '', conversation_id: request.conversationId })
      usageRecorded = true
    }
    return { content: state.content, usage, latencyMs, cost, ...(request.learningCitations ? { citations: request.learningCitations, activities: state.activities } : {}) }
  }
  try {
    assertActive()
    db.updateMsg(msgId, { status: 'streaming', model_id: request.model || '', provider_id: request.providerId || '' })
    send('chat:started', { conversationId: request.conversationId })
    send('chat:chunk', { chunk: { type: 'activity', activity: { id: 'tutor-status', label: '正在组织讲解', status: 'running', kind: 'status' } } })
    const model = configureTutorModelContext(service._createModel(request.providerId, request.apiKey, request.baseUrl, request.model, {
      temperature: request.temperature, maxTokens: request.maxTokens || 4096,
      topP: request.topP, apiFormat: request.apiFormat, streaming: true,
    }), db, request)
    const agent = agentFactory(tutorAgentOptions({
      model, tools: learningTools, systemPrompt: request.systemPrompt,
      name: `learning-space-${request.agentId || 'tutor'}`,
      assertActive,
    }))
    const modelMessages = _attachImagesToUserMessages(request.messages || [], { modelHasVision: request.modelHasVision === true })
    const stream = await agent.stream({ messages: toLangchainMessages(modelMessages) }, {
      signal: abortController.signal,
      recursionLimit: recursionLimitForMaxIterations(request.maxIterations),
      streamMode: ['messages', 'updates'],
    })
    for await (const [mode, data] of stream) {
      assertActive()
      state.accept(mode, data)
    }
    assertActive()
    const result = save('completed')
    send('chat:chunk', { chunk: { type: 'activity', activity: { id: 'tutor-status', label: '回答完成', status: 'completed', kind: 'status' } } })
    send('chat:done', result)
    return { success: true, msgId, ...result }
  } catch (error) {
    const cancelled = abortController.signal.aborted || error?.name === 'AbortError' || error?.message === 'ABORTED'
    const code = cancelled ? 'ABORTED' : service._errorClassifier.classify(error).code
    let errorText = cancelled ? '已停止生成' : error?.message || '学习导师运行失败'
    send('chat:chunk', { chunk: { type: 'activity', activity: { id: 'tutor-status', label: cancelled ? '已停止生成' : '本轮遇到问题', status: cancelled ? 'completed' : 'error', kind: 'status' } } })
    let result = { content: state.content, usage: state.usage }
    try { result = save('error', { error_message: errorText, error_code: code }) }
    catch (saveError) { errorText += `（回复未能保存：${saveError.message}）` }
    send(cancelled ? 'chat:cancelled' : 'chat:error', { ...result, error: errorText, code })
    return { success: false, cancelled, msgId, ...result, error: errorText, code }
  } finally {
    service._activeStreams.delete(requestId)
  }
}
