// src/agents/AgentRuntime.js — Renderer-side orchestrator for Agent system
// Bridges UI (Pinia stores) ↔ IPC ↔ Main process (DeepAgents)
// DeepAgents handles: tool calling, subagent delegation, context compression, skill/memory injection
// Main process handles: project system prompt injection, output dir, context staging
// Renderer handles: IPC request building, streaming event routing, store updates
import { StreamRenderer } from './StreamRenderer'
import { genId, toPlain } from './utils'
import { useUserStore } from '@/stores/user'
import { BASE_URL } from '@/apis/http'
import { parseModelRef } from '@/utils/modelRef'
import { notifyAgentTaskDone, notifyAgentTaskFailed } from '@/services/taskNotifications'
import { isSuccessfulTitleCompletion, selectTitleSourceMessages } from './titleGenerationPolicy'
import { _toCtxPaths } from '../utils/agentMessageContext.js'

function normalizeApiFormat(providerId, apiFormat = '') {
  const value = String(apiFormat || '').trim().toLowerCase()
  if (['openai_responses', 'openai-responses', 'openai_response', 'openai-response', 'responses', 'response'].includes(value)) return 'openai_responses'
  if (value === 'anthropic') return 'anthropic'
  if (['openai', 'openai_chat', 'openai-chat', 'chat', 'chat_completions', 'chat-completions'].includes(value)) return 'openai'
  return String(providerId || '').toLowerCase() === 'anthropic' ? 'anthropic' : 'openai'
}

function _buildCloudContext(ctxItems) {
  try {
    const userStore = useUserStore()
    const defaultKbIds = []
    const defaultDocIds = []
    let activeSourceId = ''
    let externalKbId = ''
    for (const it of (ctxItems || [])) {
      if (it.type === 'cloud_kb' && it.kbId) defaultKbIds.push(it.kbId)
      else if (it.type === 'cloud_doc') {
        if (it.kbId) defaultKbIds.push(it.kbId)
        if (it.docId) defaultDocIds.push(it.docId)
      } else if (it.type === 'kb_source' && it.sourceId) {
        activeSourceId = it.sourceId
        externalKbId = it.kbId || ''
      }
    }
    return {
      baseUrl: _resolveCloudBaseUrl(),
      token: userStore.token || '',
      defaultKbIds: [...new Set(defaultKbIds)],
      defaultDocIds: [...new Set(defaultDocIds)],
      activeSourceId,
      externalKbId,
    }
  } catch (_) {
    return { baseUrl: _resolveCloudBaseUrl(), token: '', defaultKbIds: [], defaultDocIds: [], activeSourceId: '', externalKbId: '' }
  }
}

function _resolveCloudBaseUrl() {
  if (BASE_URL) return BASE_URL
  if (typeof window !== 'undefined' && /^https?:/i.test(window.location.origin)) return window.location.origin
  return ''
}

function _isImageContextItem(item) {
  if (!item) return false
  if (typeof item.dataUrl === 'string' && item.dataUrl.startsWith('data:image/')) return true
  if (item.type === 'image') return true
  const name = String(item.name || item.path || '').toLowerCase()
  return /\.(png|jpe?g|webp|gif|bmp)$/i.test(name)
}

const MEDIA_FILE_RE = /\.(mp3|m4a|aac|wav|flac|ogg|opus|mp4|mov|mkv|webm|m4v|avi)$/i

function _isMediaContextItem(item) {
  if (!item || item.isDirectory) return false
  if (item.mediaId || item.media_id) return true
  return MEDIA_FILE_RE.test(String(item.name || item.path || '')) || /\.media\.md$/i.test(String(item.name || item.path || ''))
}

async function _prepareMediaContextItems(ctxItems, { conversationId = '', messageId = '' } = {}) {
  const items = (ctxItems || []).map(item => ({ ...item }))
  const mediaApi = window.electronAPI?.media
  if (!mediaApi) return items

  for (const [index, item] of items.entries()) {
    if (!_isMediaContextItem(item)) continue
    const owner = {
      type: 'message',
      id: messageId || conversationId,
      locator: item.id || item.path || `${messageId || 'message'}:${index}`,
    }
    try {
      let mediaId = item.mediaId || item.media_id || ''
      let mediaType = item.mediaType || ''
      let contentAvailability = item.mediaContentAvailability || ''
      if (!mediaId && /\.media\.md$/i.test(String(item.name || item.path || '')) && item.path) {
        const resolved = await mediaApi.resolveOwner?.({ type: 'docs_file', id: '', locator: item.path })
        if (resolved?.success && resolved.found) {
          mediaId = resolved.source?.id || ''
          mediaType = resolved.source?.mediaType || mediaType
          contentAvailability = resolved.source?.contentAvailability || contentAvailability
        }
      }
      if (mediaId) {
        await mediaApi.attachOwner?.(mediaId, owner)
      } else if (item.path) {
        const registered = await mediaApi.register?.({
          path: item.path,
          sourceType: item.source === 'docs' ? 'document_upload' : 'attachment',
          title: item.name || '',
          owner,
        })
        if (!registered?.success) throw new Error(registered?.message || '媒体登记失败')
        mediaId = registered.source?.id || ''
        mediaType = registered.source?.media_type || registered.source?.mediaType || mediaType
        contentAvailability = registered.source?.content_availability || registered.source?.contentAvailability || contentAvailability
      }
      if (mediaId) {
        item.mediaId = mediaId
        item.mediaType = mediaType
        item.mediaContentAvailability = contentAvailability
        const original = (ctxItems || []).find(candidate => candidate === ctxItems[index] || candidate?.id === item.id)
        if (original && typeof original === 'object') Object.assign(original, { mediaId, mediaType, mediaContentAvailability: contentAvailability })
      }
    } catch (error) {
      item.mediaRegistrationError = error?.code || error?.message || 'MEDIA_REGISTER_FAILED'
      console.warn('[AgentRuntime] Failed to prepare media attachment:', item.name || item.path, error?.message || error)
    }
  }
  return items
}

function _hasCloudKnowledgeContext(ctxItems, cloudContext) {
  const hasCtx = (ctxItems || []).some(i =>
    (i?.type === 'cloud_kb' && i.kbId) ||
    (i?.type === 'cloud_doc' && (i.kbId || i.docId)) ||
    (i?.type === 'kb_source' && i.sourceId),
  )
  return hasCtx || !!cloudContext?.activeSourceId
}

function _buildRuntimeToolIds(agent, ctxItems, wikiContext, cloudContext) {
  const ids = [...(agent?.tools || [])]
  if (wikiContext?.enabled) ids.push('wiki_tool')
  if (_hasCloudKnowledgeContext(ctxItems, cloudContext)) ids.push('kb_search')
  // MCP sources go through the native mcp:{serverId} tool channel
  for (const it of (ctxItems || [])) {
    if (it?.type === 'mcp_source' && it.serverId) ids.push('mcp:' + it.serverId)
  }
  return [...new Set(ids.filter(Boolean))]
}

function _toCtxMeta(ctxItems) {
  return (ctxItems || []).map(i => ({
    type: i.type,
    source: i.source || '',
    id: i.id,
    name: i.name,
    kbId: i.kbId || '',
    docId: i.docId || '',
    mediaId: i.mediaId || i.media_id || '',
    mediaType: i.mediaType || i.media_type || '',
    mediaContentAvailability: i.mediaContentAvailability || i.media_content_availability || '',
    icon: i.icon || '',
    color: i.color || '',
    path: i.path || '',
    originalPath: i.originalPath || '',
    originalName: i.originalName || '',
    dataUrl: i.dataUrl || '',
    size: i.size || 0,
    mime: i.mime || i.typeHint || '',
    isDirectory: !!i.isDirectory,
    sourceId: i.sourceId || '',
    serverId: i.serverId || '',
    sourceName: i.sourceName || '',
    kbName: i.kbName || '',
  }))
}

function _resolveNonNegativeLimit(...values) {
  for (const value of values) {
    if (value === undefined || value === null || value === '') continue
    const n = Number(value)
    if (Number.isFinite(n) && n >= 0) return n
  }
  return 0
}

function _resolveThinkingOverride(override, agent) {
  const v = String(override || 'auto').toLowerCase()
  if (v === 'auto' || !v) {
    return { thinkingMode: agent?.thinkingMode || 'auto', thinkingIntensity: agent?.thinkingIntensity || 'medium' }
  }
  if (v === 'off' || v === 'disabled') {
    return { thinkingMode: 'disabled', thinkingIntensity: agent?.thinkingIntensity || 'medium' }
  }
  return { thinkingMode: 'enabled', thinkingIntensity: v }
}

function _normalizeSubAgentKey(value) {
  return String(value || '')
    .trim()
    .replace(/^sa_/i, '')
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
}

function _subAgentKeys(subAgent) {
  const rawKeys = [
    subAgent?.id,
    subAgent?.name,
    subAgent?.key,
    subAgent?.runtimeName,
    subAgent?.englishName,
    subAgent?.english_name,
    ...(Array.isArray(subAgent?.aliases) ? subAgent.aliases : []),
  ]
  return new Set(rawKeys.map(_normalizeSubAgentKey).filter(Boolean))
}

function _findSubAgent(subAgentList, id) {
  const target = _normalizeSubAgentKey(id)
  if (!target) return null
  const list = subAgentList || []
  const exactList = [...list].reverse()
  return exactList.find(sa => _normalizeSubAgentKey(sa?.id) === target) ||
    exactList.find(sa => _normalizeSubAgentKey(sa?.runtimeName) === target) ||
    list.find(sa => _subAgentKeys(sa).has(target)) ||
    null
}

function _resolveAgentEnglishName(agent) {
  const explicit = agent?.englishName || agent?.english_name
  if (explicit) return explicit
  return {
    agent_researcher: 'deep-researcher',
    agent_ppt: 'ppt-generator',
    agent_lab_report: 'lab-report-assistant',
    agent_mindmap: 'mindmap-generator',
    agent_graph: 'graph-generator',
  }[agent?.id] || ''
}

function _subAgentRuntimeName(subAgent, requestedId) {
  const requested = String(requestedId || '').trim()
  if (requested && !/^sub_/i.test(requested)) return requested.replace(/^sa_/i, '')
  if (subAgent?.runtimeName) return subAgent.runtimeName
  const id = String(subAgent?.id || '').trim()
  if (id && !/^sub_/i.test(id)) return id.replace(/^sa_/i, '')
  return String(subAgent?.name || requested || id || 'subagent').trim()
}

function _agentSubAgentIds(agent) {
  const ids = [
    ...(Array.isArray(agent?.subAgents) ? agent.subAgents : []),
    ...(Array.isArray(agent?.sub_agents) ? agent.sub_agents : []),
  ]
  return [...new Set(ids.filter(Boolean))]
}

function _buildSubAgentConfigs(agent, subAgentList) {
  return _agentSubAgentIds(agent).map(saId => {
    const sa = _findSubAgent(subAgentList, saId)
    if (!sa) return null
    return {
      name: _subAgentRuntimeName(sa, saId),
      description: sa.description || sa.desc || '',
      systemPrompt: sa.prompt || '',
      tools: sa.tools || [],
      model: parseModelRef(sa.model || '').modelId || '',
    }
  }).filter(Boolean)
}

function _agentAndSubAgentToolIds(agent, subAgentConfigs = []) {
  return [...new Set([
    ...(Array.isArray(agent?.tools) ? agent.tools : []),
    ...subAgentConfigs.flatMap(sa => Array.isArray(sa.tools) ? sa.tools : []),
  ].filter(Boolean))]
}

export class AgentRuntime {
  /**
   * @param {object} convStore - useConversationsStore
   * @param {object} agentsStore - useAgentsStore
   * @param {object} settingsStore - useSettingsStore
   */
  constructor(convStore, agentsStore, settingsStore) {
    this.convStore = convStore
    this.agentsStore = agentsStore
    this.settingsStore = settingsStore

    // Sub-modules (only UI-side helpers)
    this.streamRenderer = new StreamRenderer(convStore)

    // Current run tracking
    this._runs = new Map() // runId -> { convId, msgId, startTime }
    this._currentRunId = null
    this._currentMsgId = null
    this._currentConvId = null
    this._listenersRegistered = false
    this._runStartTime = null
    this._titleAttemptedRuns = new Set()
    this._titleGenerationInFlight = new Set()
  }

  // ── IPC Listener Registration ────────────────────────────────

  registerListeners() {
    if (this._listenersRegistered) return
    this._listenersRegistered = true

    const agent = window.electronAPI.agent

    // Run started — update message status from 'pending' to 'streaming'
    agent.onRunStarted((data) => {
      const ctx = this._getRunContext(data.runId, data)
      this.convStore.setStreamingIteration(0, ctx.convId)
      this.convStore.setStreamingMsgId(ctx.convId, data.msgId)
      const convId = ctx.convId
      const msgs = this.convStore.messages[convId]
      if (msgs) {
        const msg = msgs.find(m => m.id === data.msgId)
        if (msg) msg.status = 'streaming'
      }
    })

    // Streaming chunks (all event types flow through this single channel)
    agent.onChunk((data) => {
      const chunk = data.chunk
      if (!chunk) return
      const ctx = this._getRunContext(data.runId)
      const convId = ctx?.convId || ''

      switch (chunk.type) {
        case 'content':
          this.streamRenderer.emitTextDelta(chunk.text || '', convId)
          break
        case 'thinking':
          this.streamRenderer.emitThinkingDelta(chunk.text || '', convId)
          break
        case 'tool_start':
          this.streamRenderer.emitToolStart(chunk.toolId, chunk.toolName, chunk.input, convId)
          break
        case 'tool_input':
          this.streamRenderer.emitToolInput(chunk.toolId, chunk.partialInput, convId)
          break
        case 'tool_end':
          this.streamRenderer.emitToolEnd(chunk.toolId, chunk.result, convId)
          break
        case 'tool_error':
          this.streamRenderer.emitToolError(chunk.toolId, chunk.error, convId)
          break
        case 'subagent_start':
          this.streamRenderer.emitSubAgentStart(chunk.subRunId || chunk.runId, chunk.name, chunk.task || '', convId)
          break
        case 'subagent_chunk':
          this.streamRenderer.emitSubAgentChunk(chunk.subRunId || chunk.runId, chunk.name, chunk.text || '', convId)
          break
        case 'subagent_end':
          this.streamRenderer.emitSubAgentEnd(chunk.subRunId || chunk.runId, chunk.name, chunk.result || '', convId)
          break
        case 'subagent_error':
          this.streamRenderer.emitSubAgentError(chunk.subRunId || chunk.runId, chunk.name, chunk.error || chunk.result || '', convId)
          break
        case 'todos':
          this.streamRenderer.emitTodos(chunk.todos || [], convId)
          break
        case 'iteration':
          this.convStore.setStreamingIteration(chunk.iteration || 0, convId)
          break
        case 'step':
          this.convStore.addStreamingStep(chunk.step, chunk.index, convId)
          break
        case 'usage':
          this.convStore.updateStreamingUsage(chunk.usage || {}, convId)
          break
      }
    })

    // Auth request from DeepAgents interruptOn
    agent.onAuthRequest((data) => {
      const ctx = this._getRunContext(data.requestId || data.runId)
      this.streamRenderer.emitAuthRequest(data.requestId, data.actionRequests, data.reviewConfigs, {
        runId: data.requestId || data.runId || '',
        convId: ctx?.convId || '',
        msgId: ctx?.msgId || '',
      })
    })

    // Run completed — data.content from IPC is authoritative, streamingContent is fallback
    agent.onDone(async (data) => {
      const ctx = this._getRunContext(data.runId)
      if (!ctx) return
      if (this._endRetry(ctx, data.retryResult, data.stopReason === 'recursion_limit' ? '迭代次数已达上限，已保留原对话。' : '')) return
      const live = this.convStore.getStreamingState(ctx?.convId)
      const content = data.content || live.content || ''
      const thinkingContent = data.thinkingContent || live.thinking || ''
      const convId = ctx?.convId
      // If stopReason is recursion_limit, treat as cancelled (agent hit iteration limit)
      const status = data.stopReason === 'recursion_limit' ? 'cancelled' : 'completed'
      // Use renderer-side timing for consistency (includes IPC overhead + thinking time)
      const latencyMs = ctx?.startTime ? Date.now() - ctx.startTime : (data.latencyMs || 0)
      this.convStore.finalizeStreamingMsg({
        convId,
        runId: data.runId,
        msgId: ctx?.msgId || data.msgId,
        status,
        content,
        thinkingContent,
        usage: data.usage,
        cost: data.cost || data.usage?.cost || 0,
        latencyMs,
        steps: data.steps,
        todos: data.todos,
        errorCode: data.stopReason === 'recursion_limit' ? 'RECURSION_LIMIT' : undefined,
        errorMessage: data.stopReason === 'recursion_limit' ? '迭代次数已达上限，任务中途停止' : undefined,
      })
      if (status === 'completed') {
        if (isSuccessfulTitleCompletion(status, content)) void this._autoGenerateTitle(convId, data.runId)
        void notifyAgentTaskDone({
          convStore: this.convStore,
          settingsStore: this.settingsStore,
          convId,
          runId: data.runId,
        })
      } else if (data.stopReason === 'recursion_limit') {
        void notifyAgentTaskFailed({
          convStore: this.convStore,
          settingsStore: this.settingsStore,
          convId,
          runId: data.runId,
          errorMessage: '迭代次数已达上限，任务中途停止',
        })
      }
      this._clearRunState(data.runId)
    })

    // Run error — still pass latency, partial content, and partial usage
    agent.onError((data) => {
      const ctx = this._getRunContext(data.runId)
      if (!ctx || this._endRetry(ctx, null, data.error?.message || '重新生成失败，已保留原对话。')) return
      const live = this.convStore.getStreamingState(ctx?.convId)
      const latencyMs = ctx?.startTime ? Date.now() - ctx.startTime : 0
      const content = live.content || ''
      const thinkingContent = live.thinking || ''
      const partialUsage = live.usage?.inputTokens || live.usage?.outputTokens
        ? { ...live.usage }
        : undefined
      this.convStore.finalizeStreamingMsg({
        convId: ctx?.convId,
        runId: data.runId,
        msgId: ctx?.msgId || data.msgId,
        status: 'error',
        content,
        thinkingContent,
        errorMessage: typeof data.error?.message === 'string' ? data.error.message : (typeof data.error === 'string' ? data.error : '未知错误'),
        errorCode: data.error?.code || 'API_ERROR',
        latencyMs,
        usage: partialUsage,
      })
      void notifyAgentTaskFailed({
        convStore: this.convStore,
        settingsStore: this.settingsStore,
        convId: ctx?.convId,
        runId: data.runId,
        errorMessage: typeof data.error?.message === 'string' ? data.error.message : (typeof data.error === 'string' ? data.error : '未知错误'),
      })
      this._clearRunState(data.runId)
    })

    // Run cancelled — still pass latency, partial content, and partial usage
    agent.onCancelled((data) => {
      const ctx = this._getRunContext(data.runId)
      if (!ctx || this._endRetry(ctx)) return
      const live = this.convStore.getStreamingState(ctx?.convId)
      const latencyMs = ctx?.startTime ? Date.now() - ctx.startTime : 0
      const content = live.content || data.content || ''
      const thinkingContent = live.thinking || ''
      const partialUsage = live.usage?.inputTokens || live.usage?.outputTokens
        ? { ...live.usage }
        : undefined
      this.convStore.finalizeStreamingMsg({
        convId: ctx?.convId,
        runId: data.runId,
        msgId: ctx?.msgId || data.msgId,
        status: 'cancelled',
        content,
        thinkingContent,
        latencyMs,
        usage: partialUsage,
      })
      this._clearRunState(data.runId)
    })

    // Max iterations reached
    agent.onMaxIterations((data) => {
      const ctx = this._getRunContext(data.runId)
      this.convStore.setStreamingIteration(data.iterations, ctx?.convId)
    })

    // Forward artifact-created IPC to window event for WorkspaceTab listeners
    agent.onArtifactsCreated?.((data) => {
      window.dispatchEvent(new CustomEvent('reviva:artifacts-created', { detail: data || {} }))
    })
  }

  removeListeners() {
    window.electronAPI.agent.removeRunListeners()
    window.electronAPI.chat?.removeListeners()
    this._listenersRegistered = false
    this._clearRunState()
  }

  // ── Public API ───────────────────────────────────────────────

  /**
   * Start a chat with an agent
   * Main resolves the history through the saved question, independently of UI pagination.
   */
  async startChat({ convId, userText, resolvedContent, inputDocument, agentId, ctxItems, wikiContext, cloudContext, thinkingIntensity }) {
    // 1. Add user message — ctx items stored as both meta.ctx (for message building) and meta.attachments (for UI rendering)
    let runtimeCtxItems = (ctxItems || []).map(item => ({ ...item }))
    let ctxMeta = _toCtxMeta(runtimeCtxItems)
    const userMessage = await this.convStore.addMessage(convId, {
      role: 'user',
      content: userText,
      meta: {
        agentId: agentId || null,
        ...(Array.isArray(inputDocument) && inputDocument.some(segment => segment?.type && segment.type !== 'text') ? { inputDocument, resolvedContent } : {}),
        ctx: ctxMeta,
        attachments: ctxMeta, // For ChatMessage.vue FileCard/Image rendering
        wikiContext: wikiContext || null,
      },
    })
    runtimeCtxItems = await _prepareMediaContextItems(runtimeCtxItems, { conversationId: convId, messageId: userMessage?.id || '' })
    ctxMeta = _toCtxMeta(runtimeCtxItems)
    await this.convStore.updateMessage(convId, userMessage.id, {
      meta: {
        ...(userMessage.meta || {}),
        agentId: agentId || null,
        ...(Array.isArray(inputDocument) && inputDocument.some(segment => segment?.type && segment.type !== 'text') ? { inputDocument, resolvedContent } : {}),
        ctx: ctxMeta,
        attachments: ctxMeta,
        wikiContext: wikiContext || null,
      },
    })

    // 2. Create placeholder assistant message
    const placeholder = await this.convStore.addMessage(convId, {
      role: 'assistant',
      content: '',
      status: 'pending',
      meta: { agentId: agentId || '' },
    })

    // 3. Resolve agent → model → provider
    const agent = agentId
      ? this.agentsStore.agents.find(a => a.id === agentId)
      : null
    const modelRef = agent?.model || this.settingsStore.defaultModels?.chat || ''
    const providerMatch = this._findProviderForModel(modelRef)
    const model = parseModelRef(modelRef).modelId || modelRef

    if (!providerMatch) {
      this.convStore.finalizeStreamingMsg({
        convId,
        msgId: placeholder.id,
        status: 'error',
        errorMessage: '未找到匹配的 AI 服务提供商，请先在设置中配置',
        errorCode: 'NO_PROVIDER',
      })
      return
    }

    const { providerId, provider, modelObj } = providerMatch
    const visionModel = this._resolveVisionModel()
    if (!this._providerConfigured(provider)) {
      this.convStore.finalizeStreamingMsg({
        convId,
        msgId: placeholder.id,
        status: 'error',
        errorMessage: `${provider?.name || providerId} 未完成模型配置`,
        errorCode: 'NO_PROVIDER_CONFIG',
      })
      return
    }
    if (runtimeCtxItems.some(_isImageContextItem) && !modelObj?.capabilities?.vision) {
      this.convStore.finalizeStreamingMsg({
        convId,
        msgId: placeholder.id,
        status: 'error',
        errorMessage: `当前模型 ${model} 不支持图片识别。请切换到支持视觉能力的模型后再发送图片。`,
        errorCode: 'VISION_MODEL_REQUIRED',
      })
      return
    }

    // 4. Build sub-agents config for DeepAgents
    const subAgentConfigs = _buildSubAgentConfigs(agent, this.agentsStore.subAgentList)

    // 5. Build agent system prompt (only the agent's own prompt — main process injects project rules + answer style)
    const systemPrompt = agent?.prompt || ''

    // 6. Set streaming state
    const runId = genId('run')
    this.convStore.startStreaming(convId, placeholder, runId)
    this._trackRun(runId, convId, placeholder.id)

    // 7. Build tool provider configs (per-agent: web_search Tavily/SearXNG/Bing)
    const toolProviderConfigs = {}
    for (const toolId of _agentAndSubAgentToolIds(agent, subAgentConfigs)) {
      const savedConfig = this.agentsStore.toolProviderConfigMap[toolId]
      if (savedConfig) {
        toolProviderConfigs[toolId] = {
          provider: savedConfig.provider || 'tavily',
          apiKey: savedConfig.apiKey || '',
          baseUrl: savedConfig.baseUrl || '',
          userParams: savedConfig.userParams || {},
        }
      }
    }

   // 8. Send request via IPC — main process handles all system prompt injection & context staging
   this.registerListeners()
   try {
     const _thinking = _resolveThinkingOverride(thinkingIntensity, agent)
     await window.electronAPI.agent.startRun(toPlain({
       runId,
       conversationId: convId,
       userMessageId: userMessage.id,
       agentId: agentId || '',
       agentEnglishName: _resolveAgentEnglishName(agent),
       msgId: placeholder.id,
       providerId,
       apiFormat: this._providerApiFormat(provider),
       apiKey: provider.apiKey,
       baseUrl: provider.baseUrl,
       model,
       modelHasVision: !!modelObj?.capabilities?.vision,
       visionModel,
       systemPrompt,
       useConversationHistory: true,
       maxIterations: _resolveNonNegativeLimit(agent?.maxIter, agent?.max_iterations, this.settingsStore?.maxIter, 10),
       temperature: agent?.temperature,
       maxTokens: agent?.maxTokens || 4096,
       topP: agent?.topP,
       thinkingMode: _thinking.thinkingMode,
       thinkingIntensity: _thinking.thinkingIntensity,
       reviewerModel: parseModelRef(agent?.reviewerModel || '').modelId || '',
       useSameModel: agent?.useSameModel ?? true,
       toolCallLimit: _resolveNonNegativeLimit(agent?.toolCallLimit, this.settingsStore?.toolCallLimit, 0),
       modelCallLimit: _resolveNonNegativeLimit(agent?.modelCallLimit, this.settingsStore?.modelCallLimit, 0),
       toolIds: _buildRuntimeToolIds(agent, runtimeCtxItems, wikiContext, cloudContext),
        subAgents: subAgentConfigs,
        permissions: agent?.permissions || {},
        skills: agent?.skills || [],
        toolProviderConfigs,
        cloudContext: cloudContext || _buildCloudContext(runtimeCtxItems),
        wikiContext: wikiContext || {},
        ctxPaths: _toCtxPaths(runtimeCtxItems),
        answerStyle: this.settingsStore?.answerStyle || 'default',
      }))
    } catch (err) {
      this.convStore.finalizeStreamingMsg({
        convId,
        runId,
        msgId: placeholder.id,
        status: 'error',
        errorMessage: err.message || '请求失败',
        errorCode: 'API_ERROR',
      })
      this._clearRunState(runId)
    }
  }

  /**
   * Cancel the current run
   */
  cancel(convId = this.convStore.currentConvId) {
    const runId = this.convStore.getStreamingState(convId)?.runId
    if (runId && window.electronAPI?.agent?.cancelRun) {
      window.electronAPI.agent.cancelRun(runId)
    }
  }

  /**
   * Context compression is handled by Agents built-in offloading + summarization
   */
  compressContext() {
    return { compressed: false, reason: '系统自动管理上下文压缩，无需手动操作' }
  }

  _endRetry(ctx, result, error) {
    if (!this.convStore.finishRetry(ctx.convId, ctx.runId, result)) return false
    this._clearRunState(ctx.runId)
    if (error) ctx.onRetryError?.(error)
    return true
  }

  async retryMessage(convId, targetId, { edit, confirm, thinkingIntensity, onError }) {
    const preview = await window.electronAPI.db.msgs.previewRetry(convId, targetId, edit && toPlain(edit))
    if (this.convStore.currentConvId !== convId) return
    const userMsg = preview.user
    const agentId = userMsg.meta?.agentId || userMsg.agentId || ''
    const ctxItems = userMsg.meta?.ctx?.length ? userMsg.meta.ctx : (userMsg.meta?.attachments || [])
    const wikiContext = userMsg.meta?.wikiContext || {}
    const agent = agentId
      ? this.agentsStore.agents.find(a => a.id === agentId)
      : null

    if (agentId && !agent) throw new Error('原提问的智能体已不可用，请检查设置。')
    const subAgentConfigs = _buildSubAgentConfigs(agent, this.agentsStore.subAgentList)
    const modelRef = agent?.model || this.settingsStore.defaultModels?.chat || ''
    const providerMatch = this._findProviderForModel(modelRef)
    const model = parseModelRef(modelRef).modelId || modelRef
    if (!model || providerMatch?.modelObj?.id !== model) throw new Error('未找到可用的对话模型，请检查模型配置。')
    const { providerId, provider, modelObj } = providerMatch
    const visionModel = this._resolveVisionModel()
    if (ctxItems.some(_isImageContextItem) && !modelObj?.capabilities?.vision) {
      throw new Error('当前模型不支持图片识别，请切换到支持视觉能力的模型。')
    }
    if (preview.hasLater && !(await confirm(preview))) return
    if (this.convStore.currentConvId !== convId || this.convStore.isConvStreaming(convId)) return
    const systemPrompt = agent?.prompt || ''
    const cloudContext = _buildCloudContext(ctxItems)
    const toolProviderConfigs = {}
    for (const toolId of _agentAndSubAgentToolIds(agent, subAgentConfigs)) {
      const savedConfig = this.agentsStore.toolProviderConfigMap[toolId]
      if (savedConfig) {
        toolProviderConfigs[toolId] = {
          provider: savedConfig.provider || 'tavily',
          apiKey: savedConfig.apiKey || '',
          baseUrl: savedConfig.baseUrl || '',
          userParams: savedConfig.userParams || {},
        }
      }
    }

    const runId = genId('run')
    const placeholder = {
      id: genId('msg'), conversationId: convId, role: 'assistant', status: 'streaming',
      content: '', meta: { agentId },
    }
    this.registerListeners()
    const ctx = this._trackRun(runId, convId, placeholder.id)
    ctx.onRetryError = onError
    this.convStore.startStreaming(convId, placeholder, runId, userMsg)
    try {
      const _thinking = _resolveThinkingOverride(thinkingIntensity, agent)
      await window.electronAPI.agent.startRun(toPlain({
        runId,
        conversationId: convId,
        userMessageId: userMsg.id,
        agentId,
        agentEnglishName: _resolveAgentEnglishName(agent),
        msgId: placeholder.id,
        providerId,
        apiFormat: this._providerApiFormat(provider),
        apiKey: provider.apiKey,
        baseUrl: provider.baseUrl,
        model,
        modelHasVision: !!modelObj?.capabilities?.vision,
        visionModel,
        systemPrompt,
        retry: { targetId, version: preview.version, edit },
        maxIterations: _resolveNonNegativeLimit(agent?.maxIter, agent?.max_iterations, this.settingsStore?.maxIter, 10),
        temperature: agent?.temperature,
        maxTokens: agent?.maxTokens || 4096,
        topP: agent?.topP,
        thinkingMode: _thinking.thinkingMode,
        thinkingIntensity: _thinking.thinkingIntensity,
        reviewerModel: parseModelRef(agent?.reviewerModel || '').modelId || '',
        useSameModel: agent?.useSameModel ?? true,
        toolCallLimit: _resolveNonNegativeLimit(agent?.toolCallLimit, this.settingsStore?.toolCallLimit, 0),
        modelCallLimit: _resolveNonNegativeLimit(agent?.modelCallLimit, this.settingsStore?.modelCallLimit, 0),
        toolIds: _buildRuntimeToolIds(agent, ctxItems, wikiContext, cloudContext),
        subAgents: subAgentConfigs,
        permissions: agent?.permissions || {},
        skills: agent?.skills || [],
        toolProviderConfigs,
        cloudContext,
        answerStyle: this.settingsStore?.answerStyle || 'default',
      }))
    } catch (err) {
      this._endRetry(ctx, null, err.message || '重新生成失败，已保留原对话。')
    }
  }

  /**
   * Respond to an auth request
   */
  respondAuth(requestId, approved) {
    // Save auth event to message meta BEFORE removing from store (so it persists in completed message)
    const authReq = this.convStore.pendingAuthRequests.find(r => r.requestId === requestId)
    if (authReq) {
      const ctx = this._getRunContext(authReq.runId || requestId)
      const convId = authReq.convId || ctx?.convId
      const msgId = authReq.msgId || ctx?.msgId
      const msgs = this.convStore.messages[convId]
      if (msgs) {
        const msg = msgs.find(m => m.id === msgId)
        if (msg) {
          if (!msg.meta) msg.meta = {}
          if (!msg.meta.authEvents) msg.meta.authEvents = []
          msg.meta.authEvents.push({
            requestId,
            toolName: authReq.toolName,
            description: authReq.description,
            params: authReq.params,
            riskLevel: authReq.riskLevel,
            decision: approved ? 'approved' : 'denied',
            createdAt: authReq.createdAt,
            respondedAt: Date.now(),
          })
        }
      }
    }
    this.convStore.removeAuthRequest(requestId)
    if (window.electronAPI?.agent?.respondAuth) {
      window.electronAPI.agent.respondAuth(requestId, approved)
    }
  }

  // ── Internal ─────────────────────────────────────────────────

  async _autoGenerateTitle(convId, runId = '') {
    if (!convId) return
    const conv = this.convStore.conversations.find(c => c.id === convId)
    if (!conv || conv.title !== '新对话') return
    if (this._titleGenerationInFlight.has(convId)) return

    const msgs = this.convStore.messages[convId] || []
    const source = selectTitleSourceMessages(msgs)
    if (!source) return
    const { userMessage, assistantMessage } = source

    const attemptKey = String(runId || `${convId}:${assistantMessage.id || ''}`)
    if (this._titleAttemptedRuns.has(attemptKey)) return

    const modelRef = this.settingsStore.defaultModels?.title || this.settingsStore.defaultModels?.chat || ''
    const providerMatch = this._findProviderForModel(modelRef)
    if (!this._providerConfigured(providerMatch?.provider)) return

    const { providerId, provider } = providerMatch
    const model = parseModelRef(modelRef).modelId || modelRef

    this._titleAttemptedRuns.add(attemptKey)
    this._titleGenerationInFlight.add(convId)
    if (this._titleAttemptedRuns.size > 1000) {
      const oldest = this._titleAttemptedRuns.values().next().value
      this._titleAttemptedRuns.delete(oldest)
    }

    try {
      const result = await window.electronAPI?.agent?.generateTitle?.({
        userMessage: userMessage.content || '',
        assistantContent: assistantMessage.content || '',
        providerId,
        apiFormat: this._providerApiFormat(provider),
        apiKey: provider.apiKey,
        baseUrl: provider.baseUrl,
        model,
      })
      const title = String(result?.title || '').trim().replace(/["“”。！？,.!?]/g, '').slice(0, 15)
      const latestConv = this.convStore.conversations.find(c => c.id === convId)
      if (title && title !== '新对话' && latestConv?.title === '新对话') {
        await this.convStore.updateConv(convId, { title })
        this.convStore.titleAnimation = { convId, newTitle: title }
      }
    } catch (e) {
      console.warn('[AgentRuntime] title generation failed:', e.message)
    } finally {
      this._titleGenerationInFlight.delete(convId)
    }
  }

  _trackRun(runId, convId, msgId) {
    const context = { runId, convId, msgId, startTime: Date.now() }
    this._runs.set(runId, context)
    this._currentRunId = runId
    this._currentMsgId = msgId
    this._currentConvId = convId
    this._runStartTime = context.startTime
    return context
  }

  _getRunContext(runId, fallback = {}) {
    if (runId && this._runs.has(runId)) return this._runs.get(runId)
    const convId = fallback.conversationId || fallback.convId || ''
    const msgId = fallback.msgId || ''
    if (runId && convId) return this._trackRun(runId, convId, msgId)
    if (runId) {
      const live = this.convStore.getStreamingStateByRunId(runId)
      if (live?.active) return this._trackRun(runId, live.convId, live.msgId)
    }
    return null
  }

  _clearRunState(runId = '') {
    if (!runId) {
      this._runs.clear()
      this._currentRunId = null
      this._currentMsgId = null
      this._currentConvId = null
      this._runStartTime = null
      return
    }
    this._runs.delete(runId)
    if (this._currentRunId === runId) {
      const last = Array.from(this._runs.values()).at(-1)
      this._currentRunId = last?.runId || null
      this._currentMsgId = last?.msgId || null
      this._currentConvId = last?.convId || null
      this._runStartTime = last?.startTime || null
    }
  }

  /**
   * Find a provider that supports the given model
   */
  _findProviderForModel(modelRef) {
    const { providerId, modelId, scoped } = parseModelRef(modelRef)
    if (!modelId) return null

    if (scoped) {
      const p = this.settingsStore.providers.find(p => p.id === providerId)
      const modelObj = p?.models?.find(m => m.id === modelId && m.enabled)
      if (modelObj && p.enabled && this._providerConfigured(p)) {
        return { providerId: p.id, provider: p, modelObj }
      }
      return null
    }

    for (const p of this.settingsStore.providers) {
      const modelObj = p.models?.find(m => m.id === modelId && m.enabled)
      if (modelObj && p.enabled && this._providerConfigured(p)) {
        return { providerId: p.id, provider: p, modelObj }
      }
    }
    const fallback = this.settingsStore.providers.find(p => p.enabled && this._providerConfigured(p))
    const fallbackModel = fallback?.models?.find(m => m.enabled && m.tier !== 'embedding')
    return fallback ? { providerId: fallback.id, provider: fallback, modelObj: fallbackModel } : null
  }

  _providerConfigured(provider) {
    return this.settingsStore?.providerConfigured
      ? this.settingsStore.providerConfigured(provider)
      : !!(provider?.baseUrl && provider.apiKey)
  }

  _providerApiFormat(provider) {
    return normalizeApiFormat(provider?.id, provider?.apiFormat)
  }

  _resolveVisionModel() {
    const { providerId, modelId, scoped } = parseModelRef(this.settingsStore.defaultModels?.vision || '')
    if (!modelId) return null
    const providers = scoped
      ? [this.settingsStore.providers.find(p => p.id === providerId)].filter(Boolean)
      : this.settingsStore.providers
    let match = null
    for (const provider of providers) {
      if (!provider?.enabled || !this._providerConfigured(provider)) continue
      const modelObj = provider.models?.find(m => m.id === modelId && m.enabled && !!m.capabilities?.vision)
      if (modelObj) {
        match = { providerId: provider.id, provider, modelObj }
        break
      }
    }
    if (!match) return null
    return {
      providerId: match.providerId,
      apiFormat: this._providerApiFormat(match.provider),
      apiKey: match.provider.apiKey,
      baseUrl: match.provider.baseUrl,
      model: match.modelObj.id,
      modelHasVision: true,
    }
  }
}
