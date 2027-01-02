import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { knowledgeSources, normalizeContextLength } from '../utils/agentMessageContext.js'

const dbConvs = () => window.electronAPI.db.convs
const dbConvGroups = () => window.electronAPI.db.convGroups
const dbMsgs = () => window.electronAPI.db.msgs

export const useConversationsStore = defineStore('conversations', () => {
  const conversations = ref([])
  const groups = ref([{ id: 'default', name: '默认分组', sortOrder: 0, createdAt: '' }])
  const currentConvId = ref(null)
  const currentGroupId = ref('default')
  const messages = ref({}) // { convId: [msg, ...] }
  const messagesLoading = ref({}) // { convId: boolean }
  const messagesLoadErrors = ref({}) // { convId: string }
  const loaded = ref(false)
  const messageLoadPromises = new Map()
  const historyRevisions = new Map()
  const pendingWrites = new Set()

  function invalidateHistoryLoads(convId) {
    historyRevisions.set(convId, (historyRevisions.get(convId) || 0) + 1)
    messageLoadPromises.delete(convId)
    messagesLoading.value[convId] = false
    delete messagesLoadErrors.value[convId]
  }

  function isConversationBusy(convId) {
    return pendingWrites.has(convId) || isConvStreaming(convId)
  }

  async function withConversationWrite(convId, action) {
    if (isConversationBusy(convId)) throw new Error('当前对话正在处理，请稍后重试')
    pendingWrites.add(convId)
    try {
      return await action()
    } finally {
      pendingWrites.delete(convId)
    }
  }

  // ─── Streaming state ───
  const streamingRuns = ref({}) // { convId: { runId, msgId, content, thinking, toolCalls, subAgents, todos, steps, iteration, usage, startTime } }
  const isStreaming = computed(() => Object.keys(streamingRuns.value).length > 0)
  const streamingConvId = computed(() => getStreamingState(currentConvId.value).convId)
  const streamingMsgId = computed(() => getStreamingState(currentConvId.value).msgId)
  const streamingContent = computed(() => getStreamingState(currentConvId.value).content)
  const streamingThinking = computed(() => getStreamingState(currentConvId.value).thinking)
  const streamingToolCalls = computed(() => getStreamingState(currentConvId.value).toolCalls)
  const streamingIteration = computed(() => getStreamingState(currentConvId.value).iteration)
  const streamingUsage = computed(() => getStreamingState(currentConvId.value).usage)
  const streamingStartTime = computed(() => getStreamingState(currentConvId.value).startTime)

  // ─── Agent run state ───
  const agentSteps = ref({}) // { convId: [step, ...] }
  const runState = ref('idle') // idle | running | completed | error | cancelled | compressing
  const isCompressing = ref(false)

  // ─── Title animation state ───
  const titleAnimation = ref(null) // { convId, newTitle } — signal for typewriter animation
  const titleTypewriterMap = ref({}) // { convId: displayedPartialTitle } — ongoing typewriter display

  // ─── Auth state ───
  const pendingAuthRequests = ref([]) // [{ requestId, convId, toolName, ... }]

  // ─── SubAgent streaming state ───
  const streamingSubAgents = computed(() => getStreamingState(currentConvId.value).subAgents)
  const streamingTodos = computed(() => getStreamingState(currentConvId.value).todos)

  // ─── Step streaming state (chronological rendering) ───
  const streamingSteps = computed(() => getStreamingState(currentConvId.value).steps)

  // ─── Pagination state ───
  const MSG_PAGE_SIZE = 30
  const msgsTotalCount = ref({}) // { convId: number }
  const allMsgsLoaded = ref({})  // { convId: boolean }

  const currentConv = computed(() =>
    conversations.value.find(c => c.id === currentConvId.value) || null
  )

  // Dragging the slider may enqueue another value before IPC acknowledges the first.
  // Keep the pending value separate so a failed write reveals the last saved setting.
  const pendingContextLengths = ref(new Map())
  const savingContextLength = computed(() => pendingContextLengths.value.has(currentConvId.value))
  const contextLength = computed(() => normalizeContextLength(
    pendingContextLengths.value.get(currentConvId.value) ?? currentConv.value?.contextLength,
  ))

  async function setContextLength(id, value) {
    const pending = pendingContextLengths.value
    const saving = pending.has(id)
    pending.set(id, normalizeContextLength(value))
    if (saving) return
    try {
      let length
      do {
        length = pending.get(id)
        if (window.electronAPI?.db) {
          const saved = await dbConvs().update(id, { context_length: length })
          if (saved?.contextLength !== length) throw new Error('CONTEXT_LENGTH_SAVE_FAILED')
        }
        const conversation = conversations.value.find(item => item.id === id)
        if (conversation) conversation.contextLength = length
      } while (pending.get(id) !== length)
    } finally {
      pending.delete(id)
    }
  }

  // A retry is a view over the committed page. Discarding it restores the
  // original rows, including any older page that finished during generation.
  const retryPreviews = ref({})

  function throughQuestion(convId, user) {
    const page = messages.value[convId] || []
    const index = page.findIndex(message => message.id === user.id)
    return [...page.slice(0, Math.max(0, index)), user]
  }

  const currentMessages = computed(() => {
    const id = currentConvId.value
    const preview = retryPreviews.value[id]
    if (!preview) return messages.value[id] || []
    return [...throughQuestion(id, preview.user), preview.placeholder]
  })

  // Get display title for a conversation (typewriter partial if animating, else actual title)
  function getDisplayTitle(convId) {
    return titleTypewriterMap.value[convId] || conversations.value.find(c => c.id === convId)?.title || ''
  }

  const conversationsByGroup = computed(() => {
    const map = {}
    for (const g of groups.value) {
      map[g.id] = conversations.value.filter(c => c.groupId === g.id)
    }
    const ungrouped = conversations.value.filter(c => !c.groupId)
    if (!map['default']) map['default'] = []
    map['default'] = [...(map['default'] || []), ...ungrouped]
    return map
  })

  async function loadFromDb() {
    if (!window.electronAPI?.db) return
    try {
      conversations.value = await dbConvs().list()
      groups.value = await dbConvGroups().list()
      if (!groups.value.find(g => g.id === 'default')) {
        groups.value.unshift({ id: 'default', name: '默认分组', sortOrder: 0, createdAt: '' })
      }
      loaded.value = true
    } catch (e) {
      console.error('Failed to load conversations from DB:', e)
    }
  }

  async function loadMessages(convId) {
    if (!convId || !window.electronAPI?.db) return null
    const pendingLoad = messageLoadPromises.get(convId)
    if (pendingLoad) return pendingLoad

    const revision = historyRevisions.get(convId)
    messagesLoading.value[convId] = true
    delete messagesLoadErrors.value[convId]

    const loadPromise = (async () => {
      try {
        // Paginated: load only the latest page
        const total = await dbMsgs().count(convId)
        if (revision !== historyRevisions.get(convId)) return null
        const offset = Math.max(0, total - MSG_PAGE_SIZE)
        const msgs = await dbMsgs().listPaginated(convId, MSG_PAGE_SIZE, offset)
        if (revision !== historyRevisions.get(convId)) return null
        msgsTotalCount.value[convId] = total
        messages.value[convId] = msgs
        allMsgsLoaded.value[convId] = msgs.length >= total
        return msgs
      } catch (e) {
        if (revision !== historyRevisions.get(convId)) return null
        console.error('Failed to load messages:', e)
        messagesLoadErrors.value[convId] = e?.message || 'FAILED_TO_LOAD_MESSAGES'
        return null
      } finally {
        if (revision === historyRevisions.get(convId)) {
          messagesLoading.value[convId] = false
          messageLoadPromises.delete(convId)
        }
      }
    })()

    messageLoadPromises.set(convId, loadPromise)
    return loadPromise
  }

  async function loadMoreMessages(convId) {
    if (!window.electronAPI?.db || allMsgsLoaded.value[convId] || messagesLoading.value[convId]) return
    const revision = historyRevisions.get(convId)
    try {
      const current = messages.value[convId] || []
      const loaded = current.length
      const total = msgsTotalCount.value[convId] || await dbMsgs().count(convId)
      if (revision !== historyRevisions.get(convId)) return
      const newOffset = Math.max(0, total - loaded - MSG_PAGE_SIZE)
      const limit = Math.min(MSG_PAGE_SIZE, total - loaded)
      if (limit <= 0) { allMsgsLoaded.value[convId] = true; return }
      const olderMsgs = await dbMsgs().listPaginated(convId, limit, newOffset)
      if (revision !== historyRevisions.get(convId) || messages.value[convId] !== current || current.length !== loaded) return
      msgsTotalCount.value[convId] = total
      messages.value[convId] = [...olderMsgs, ...current]
      allMsgsLoaded.value[convId] = messages.value[convId].length >= total
    } catch (e) {
      console.error('Failed to load more messages:', e)
    }
  }

  async function createConv(data) {
    const convData = {
      title: data.title || '新对话',
      space_id: data.spaceId || data.space_id || '',
      agent_id: data.agentId || data.agent_id || '',
      architecture: data.architecture || '',
      model: data.model || '',
      group_id: data.groupId || data.group_id || 'default',
      context_length: normalizeContextLength(data.contextLength ?? data.context_length),
    }
    if (window.electronAPI?.db) {
      const result = await dbConvs().create(convData)
      await loadFromDb()
      messages.value[result.id] = []
      msgsTotalCount.value[result.id] = 0
      allMsgsLoaded.value[result.id] = true
      currentConvId.value = result.id
      return result
    }
    const fallback = {
      id: 'conv_' + Date.now(), ...convData,
      groupId: convData.group_id, contextLength: convData.context_length,
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    }
    conversations.value.unshift(fallback)
    messages.value[fallback.id] = []
    msgsTotalCount.value[fallback.id] = 0
    allMsgsLoaded.value[fallback.id] = true
    currentConvId.value = fallback.id
    return fallback
  }

  async function createBranch(sourceConversationId, sourceMessageId) {
    if (!window.electronAPI?.db?.convs?.createBranch) {
      throw new Error('BRANCH_API_UNAVAILABLE')
    }
    const result = await dbConvs().createBranch({ sourceConversationId, sourceMessageId })
    const conversation = result?.conversation
    if (!conversation?.id) throw new Error('BRANCH_CREATE_FAILED')

    await loadFromDb()
    if (!conversations.value.some(item => item.id === conversation.id)) {
      conversations.value.unshift(conversation)
    }
    const total = Math.max(0, Number(result.messageCount || 0))
    const limit = Math.min(total, MSG_PAGE_SIZE)
    const offset = Math.max(0, total - limit)
    try {
      messages.value[conversation.id] = limit
        ? await dbMsgs().listPaginated(conversation.id, limit, offset)
        : []
    } catch (error) {
      console.error('[ConversationsStore] Branch created but initial messages failed to load:', error)
      delete messages.value[conversation.id]
    }
    msgsTotalCount.value[conversation.id] = total
    allMsgsLoaded.value[conversation.id] = !!messages.value[conversation.id] && limit >= total
    currentConvId.value = conversation.id
    return conversation
  }

  async function updateConv(id, data) {
    const mapped = {}
    if (data.title !== undefined) mapped.title = data.title
    if (data.spaceId !== undefined) mapped.space_id = data.spaceId
    if (data.agentId !== undefined) mapped.agent_id = data.agentId
    if (data.architecture !== undefined) mapped.architecture = data.architecture
    if (data.model !== undefined) mapped.model = data.model
    if (data.groupId !== undefined) mapped.group_id = data.groupId
    if (data.contextLength !== undefined) mapped.context_length = data.contextLength
    for (const [k, v] of Object.entries(data)) {
      if (!mapped[k] && k.includes('_')) mapped[k] = v
    }
    if (window.electronAPI?.db) {
      await dbConvs().update(id, mapped)
      await loadFromDb()
    }
    const conv = conversations.value.find(c => c.id === id)
    if (conv) Object.assign(conv, data)
  }

  async function deleteConv(id) {
    // Soft delete: route through recycleBin store so its items array updates reactively
    if (window.electronAPI?.recycleBin) {
      const { useRecycleBinStore } = await import('./recycleBin')
      await useRecycleBinStore().trashConversation(id)
    } else if (window.electronAPI?.db) {
      await dbConvs().delete(id)
    }
    invalidateHistoryLoads(id)
    conversations.value = conversations.value.filter(c => c.id !== id)
    delete messages.value[id]
    delete msgsTotalCount.value[id]
    delete allMsgsLoaded.value[id]
    if (currentConvId.value === id) {
      currentConvId.value = conversations.value[0]?.id || null
    }
  }

  async function addMessage(convId, data) {
    const msgData = {
      conversation_id: convId,
      role: data.role || 'user',
      content: data.content || '',
      meta: data.meta || {},
      status: data.status || 'completed',
      model_id: data.model_id || data.modelId || '',
      provider_id: data.provider_id || data.providerId || '',
    }
    if (window.electronAPI?.db) {
      const result = await dbMsgs().create(msgData)
      if (!messages.value[convId]) messages.value[convId] = []
      messages.value[convId].push(result)
      msgsTotalCount.value[convId] = (msgsTotalCount.value[convId] || 0) + 1
      return result
    }
    const msg = {
      id: 'msg_' + Date.now(),
      conversationId: convId,
      role: msgData.role,
      content: msgData.content,
      meta: msgData.meta,
      status: msgData.status,
      modelId: msgData.model_id,
      providerId: msgData.provider_id,
      createdAt: new Date().toISOString(),
    }
    if (!messages.value[convId]) messages.value[convId] = []
    messages.value[convId].push(msg)
    return msg
  }

  async function updateMessage(convId, msgId, patch = {}) {
    const msgs = messages.value[convId] || []
    const msg = msgs.find(m => m.id === msgId)
    if (!msg) return null

    const dbData = {}
    if (patch.content !== undefined) dbData.content = patch.content
    // Electron IPC cannot structured-clone Vue reactive proxies held in nested message metadata.
    if (patch.meta !== undefined) dbData.meta = JSON.parse(JSON.stringify(patch.meta))
    if (patch.status !== undefined) dbData.status = patch.status
    if (patch.errorMessage !== undefined) dbData.error_message = patch.errorMessage
    if (patch.errorCode !== undefined) dbData.error_code = patch.errorCode

    if (window.electronAPI?.db && Object.keys(dbData).length) {
      await dbMsgs().update(msgId, dbData)
    }

    Object.assign(msg, patch)
    return msg
  }

  function setCurrentConv(id) {
    currentConvId.value = id
    if (id && !messages.value[id]) {
      loadMessages(id)
    }
  }

  async function createGroup(data) {
    if (window.electronAPI?.db) {
      await dbConvGroups().create({ name: data.name || '新分组', sort_order: data.sortOrder || 0 })
      await loadFromDb()
      return groups.value[groups.value.length - 1]
    }
    const fallback = { id: 'grp_' + Date.now(), name: data.name || '新分组', sortOrder: 0, createdAt: '' }
    groups.value.push(fallback)
    return fallback
  }

  async function updateGroup(id, data) {
    const mapped = {}
    if (data.name !== undefined) mapped.name = data.name
    if (data.sortOrder !== undefined) mapped.sort_order = data.sortOrder
    if (window.electronAPI?.db) {
      await dbConvGroups().update(id, mapped)
      await loadFromDb()
    }
    const group = groups.value.find(g => g.id === id)
    if (group) Object.assign(group, data)
  }

  async function deleteGroup(id) {
    if (id === 'default') return
    // Route through recycle bin so the group can be restored later
    if (window.electronAPI?.recycleBin) {
      const { useRecycleBinStore } = await import('./recycleBin')
      await useRecycleBinStore().trashConvGroup(id)
      await loadFromDb()
    } else if (window.electronAPI?.db) {
      await dbConvGroups().delete(id)
      await loadFromDb()
    }
    groups.value = groups.value.filter(g => g.id !== id)
    conversations.value.forEach(c => {
      if (c.groupId === id) c.groupId = 'default'
    })
  }

  // ─── Streaming methods ───
  const emptyStreamingState = Object.freeze({
    convId: null,
    runId: null,
    msgId: null,
    content: '',
    thinking: '',
    toolCalls: {},
    subAgents: {},
    todos: [],
    steps: [],
    iteration: 0,
    usage: { inputTokens: 0, outputTokens: 0 },
    startTime: null,
    active: false,
  })

  const streamingBuffers = new Map()
  const flushTimers = new Map()

  function getStreamingState(convId) {
    if (!convId) return emptyStreamingState
    return streamingRuns.value[convId] || emptyStreamingState
  }

  function isConvStreaming(convId) {
    return !!(convId && streamingRuns.value[convId])
  }

  function getStreamingStateByRunId(runId) {
    if (!runId) return emptyStreamingState
    return Object.values(streamingRuns.value).find(run => run.runId === runId) || emptyStreamingState
  }

  function findStreamingConvIdByRunId(runId) {
    if (!runId) return null
    return Object.keys(streamingRuns.value).find(convId => streamingRuns.value[convId]?.runId === runId) || null
  }

  function _ensureStreamingRun(convId, msgId = '', runId = '') {
    if (!convId) return null
    if (!streamingRuns.value[convId]) {
      streamingRuns.value[convId] = {
        convId,
        runId: runId || null,
        msgId: msgId || null,
        content: '',
        thinking: '',
        toolCalls: {},
        subAgents: {},
        todos: [],
        steps: [],
        iteration: 0,
        usage: { inputTokens: 0, outputTokens: 0 },
        startTime: Date.now(),
        active: true,
      }
    }
    return streamingRuns.value[convId]
  }

  function _patchStreamingRun(convId, patch = {}) {
    if (!convId || !streamingRuns.value[convId]) return null
    streamingRuns.value[convId] = { ...streamingRuns.value[convId], ...patch }
    return streamingRuns.value[convId]
  }

  function startStreaming(convId, placeholder, runId = '', retryUser) {
    if (retryUser) retryPreviews.value[convId] = { user: retryUser, placeholder }
    streamingRuns.value[convId] = {
      convId,
      runId: runId || null,
      msgId: placeholder.id,
      content: '',
      thinking: '',
      toolCalls: {},
      subAgents: {},
      todos: [],
      steps: [],
      iteration: 0,
      usage: { inputTokens: 0, outputTokens: 0 },
      startTime: Date.now(),
      active: true,
    }
    streamingBuffers.set(convId, '')
    const timer = flushTimers.get(convId)
    if (timer) clearTimeout(timer)
    flushTimers.delete(convId)
  }

  function setStreamingMsgId(convId, msgId) {
    _patchStreamingRun(convId, { msgId })
  }

  // Streaming content buffer — batch updates to reduce Vue reactivity overhead
  function flushStreamingBuffer(convId) {
    const buffer = streamingBuffers.get(convId) || ''
    if (buffer) {
      const run = getStreamingState(convId)
      const content = (run.content || '') + buffer
      streamingBuffers.set(convId, '')
      _patchStreamingRun(convId, { content })
      const msgs = messages.value[convId]
      if (msgs) {
        const msg = msgs.find(m => m.id === run.msgId)
        if (msg) {
          msg.content = content
          msg.status = 'streaming'
        }
      }
    }
    flushTimers.delete(convId)
  }

  function appendToStreamingMsg(text, convId = currentConvId.value) {
    if (!convId || !streamingRuns.value[convId]) return
    streamingBuffers.set(convId, (streamingBuffers.get(convId) || '') + text)
    if (!flushTimers.get(convId)) {
      flushTimers.set(convId, setTimeout(() => flushStreamingBuffer(convId), 80))
    }
  }

  function appendToStreamingThinking(text, convId = currentConvId.value) {
    const run = getStreamingState(convId)
    if (!run.active) return
    const thinking = (run.thinking || '') + text
    _patchStreamingRun(convId, { thinking })
    const msgs = messages.value[convId]
    if (msgs) {
      const msg = msgs.find(m => m.id === run.msgId)
      if (msg) msg.thinkingContent = thinking
    }
  }

  function updateStreamingUsage(usage, convId = currentConvId.value) {
    const run = getStreamingState(convId)
    if (!run.active) return
    if (usage) {
      _patchStreamingRun(convId, {
        usage: {
          inputTokens: usage.inputTokens || run.usage.inputTokens,
          outputTokens: usage.outputTokens || run.usage.outputTokens,
        },
      })
    }
  }

  // ─── Tool call methods ───
  function isUuidLike(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || '').trim())
  }

  function isMeaningfulToolName(name) {
    const value = String(name || '').trim()
    return !!value && value !== 'tool' && !isUuidLike(value)
  }

  function pickToolName(currentName, nextName) {
    if (isMeaningfulToolName(currentName)) return currentName
    if (isMeaningfulToolName(nextName)) return nextName
    return currentName || nextName || ''
  }

  function normalizeToolText(value) {
    if (value === null || value === undefined) return ''
    if (typeof value === 'string') return value
    try { return JSON.stringify(value) } catch { return String(value) }
  }

  function extractSkillFrontmatterName(value) {
    const text = normalizeToolText(value)
    if (!text.includes('name:')) return ''
    const normalized = text.replace(/\\n/g, '\n').replace(/\r/g, '\n')
    const multiline = normalized.match(/(?:^|\n)---\s*\n\s*name:\s*([^\n]+)/i)
    if (multiline?.[1]) return multiline[1].trim().replace(/^["']|["']$/g, '')
    const compact = normalized.match(/---\s*name:\s*([^,\n]+?)(?:\s+description:|\s+instructions:|\s+[a-z_-]+:|$)/i)
    return compact?.[1]?.trim().replace(/^["']|["']$/g, '') || ''
  }

  function resolveToolStatus(current, live) {
    if (current?.status === 'error' || live?.status === 'error') return 'error'
    if (current?.status === 'completed' || live?.status === 'completed' || current?.result || live?.result) return 'completed'
    return live?.status || current?.status || 'running'
  }

  function mergeToolCall(current, live) {
    if (!live) {
      if (current?.result && current.status === 'running') return { ...current, status: 'completed' }
      return current
    }
    return {
      ...current,
      ...live,
      name: pickToolName(current?.name, live?.name),
      status: resolveToolStatus(current, live),
      input: live.input || current?.input || '',
      result: live.result || current?.result || '',
    }
  }

  function addStreamingToolCall(toolId, toolName, input = '', convId = currentConvId.value) {
    if (!toolId) return
    const run = getStreamingState(convId)
    if (!run.active) return
    const toolCalls = { ...run.toolCalls }
    const existing = toolCalls[toolId]
    const inputText = normalizeToolText(input)
    if (existing) {
      const terminal = existing.status === 'completed' || existing.status === 'error'
      toolCalls[toolId] = {
        ...existing,
        name: pickToolName(existing.name, toolName),
        status: terminal ? existing.status : 'running',
        input: existing.input || inputText,
      }
      _patchStreamingRun(convId, { toolCalls })
      return
    }
    toolCalls[toolId] = { id: toolId, name: toolName || '', status: 'running', input: inputText, result: '' }
    _patchStreamingRun(convId, { toolCalls })
  }

  function appendStreamingToolInput(toolId, partialInput, convId = currentConvId.value) {
    if (!toolId) return
    const run = getStreamingState(convId)
    if (!run.active) return
    if (!run.toolCalls[toolId]) addStreamingToolCall(toolId, '', '', convId)
    const latest = getStreamingState(convId)
    const toolCalls = { ...latest.toolCalls }
    const inputText = normalizeToolText(partialInput)
    toolCalls[toolId] = { ...toolCalls[toolId], input: (toolCalls[toolId]?.input || '') + inputText }
    const skillName = extractSkillFrontmatterName(toolCalls[toolId].input)
    if (skillName && !isMeaningfulToolName(toolCalls[toolId].name)) {
      toolCalls[toolId].name = `skill:${skillName}`
    }
    _patchStreamingRun(convId, { toolCalls })
  }

  function completeStreamingToolCall(toolId, result, convId = currentConvId.value) {
    if (!toolId) return
    const run = getStreamingState(convId)
    if (!run.active) return
    if (!run.toolCalls[toolId]) addStreamingToolCall(toolId, '', '', convId)
    const latest = getStreamingState(convId)
    const toolCalls = { ...latest.toolCalls }
    toolCalls[toolId] = {
      ...toolCalls[toolId],
      status: 'completed',
      result: normalizeToolText(result),
    }
    const skillName = extractSkillFrontmatterName(toolCalls[toolId].result || toolCalls[toolId].input)
    if (skillName && !isMeaningfulToolName(toolCalls[toolId].name)) {
      toolCalls[toolId].name = `skill:${skillName}`
    }
    _patchStreamingRun(convId, { toolCalls })
  }

  function errorStreamingToolCall(toolId, error = '', convId = currentConvId.value) {
    if (!toolId) return
    const run = getStreamingState(convId)
    if (!run.active) return
    if (!run.toolCalls[toolId]) addStreamingToolCall(toolId, '', '', convId)
    const latest = getStreamingState(convId)
    const toolCalls = { ...latest.toolCalls }
    toolCalls[toolId] = {
      ...toolCalls[toolId],
      status: 'error',
      result: normalizeToolText(error) || toolCalls[toolId]?.result || '',
    }
    _patchStreamingRun(convId, { toolCalls })
  }

  // ─── SubAgent streaming methods ───
  function addStreamingSubAgent(subRunId, name, task, convId = currentConvId.value) {
    if (!subRunId || (!name && !task)) return
    const run = getStreamingState(convId)
    if (!run.active) return
    _patchStreamingRun(convId, {
      subAgents: {
        ...run.subAgents,
        [subRunId]: { id: subRunId, subRunId, name, status: 'running', task, result: '' },
      },
    })
  }

  function updateStreamingSubAgent(subRunId, text, name = '', convId = currentConvId.value) {
    const run = getStreamingState(convId)
    if (!run.active) return
    const subAgents = { ...run.subAgents }
    let target = subAgents[subRunId]
    if (!target) {
      const running = Object.values(subAgents).filter(sa => sa.status === 'running' && !isUuidLike(sa.name))
      if (running.length === 1) {
        target = running[0]
      } else {
        return
      }
    }
    const textValue = normalizeToolText(text)
    if (extractSkillFrontmatterName(textValue)) return
    subAgents[target.subRunId || subRunId] = { ...target, result: (target.result || '') + textValue }
    _patchStreamingRun(convId, { subAgents })
  }

  function completeStreamingSubAgent(subRunId, result, convId = currentConvId.value) {
    const run = getStreamingState(convId)
    if (!run.active || !run.subAgents[subRunId]) return
    _patchStreamingRun(convId, {
      subAgents: {
        ...run.subAgents,
        [subRunId]: { ...run.subAgents[subRunId], status: 'completed', result: result || run.subAgents[subRunId].result },
      },
    })
  }

  function errorStreamingSubAgent(subRunId, error, convId = currentConvId.value) {
    const run = getStreamingState(convId)
    if (!run.active || !run.subAgents[subRunId]) return
    _patchStreamingRun(convId, {
      subAgents: {
        ...run.subAgents,
        [subRunId]: { ...run.subAgents[subRunId], status: 'error', error: error || '' },
      },
    })
  }

  function updateStreamingTodos(todos, convId = currentConvId.value) {
    if (!getStreamingState(convId).active) return
    _patchStreamingRun(convId, { todos: Array.isArray(todos) ? todos : [] })
  }

  // ─── Step streaming methods ───
  function addStreamingStep(step, index, convId = currentConvId.value) {
    const run = getStreamingState(convId)
    if (!run.active) return
    const steps = [...run.steps]
    if (index < steps.length) {
      // Use splice to trigger Vue reactivity on array element replacement
      steps.splice(index, 1, step)
    } else {
      steps.push(step)
    }
    _patchStreamingRun(convId, { steps })
  }

  // ─── Agent run state methods ───

  function setRunState(state) {
    runState.value = state
  }

  function setStreamingIteration(iteration, convId = currentConvId.value) {
    if (!getStreamingState(convId).active) return
    _patchStreamingRun(convId, { iteration })
  }

  function setIsCompressing(val) {
    isCompressing.value = val
  }

  function addAgentStep(convId, step) {
    if (!agentSteps.value[convId]) agentSteps.value[convId] = []
    agentSteps.value[convId].push(step)
  }

  function clearAgentSteps(convId) {
    agentSteps.value[convId] = []
  }

  // ─── Auth methods ───
  function addAuthRequest(request) {
    // Prevent duplicate auth requests with the same requestId
    if (!pendingAuthRequests.value.some(r => r.requestId === request.requestId)) {
      pendingAuthRequests.value.push(request)
    }
  }

  function removeAuthRequest(requestId) {
    pendingAuthRequests.value = pendingAuthRequests.value.filter(r => r.requestId !== requestId)
  }

  function getPendingAuthRequestsForMessage(convId, msgId) {
    return pendingAuthRequests.value.filter(r =>
      (!convId || !r.convId || r.convId === convId) &&
      (!msgId || !r.msgId || r.msgId === msgId)
    )
  }

  function endStreaming(convId) {
    const timer = flushTimers.get(convId)
    if (timer) clearTimeout(timer)
    flushTimers.delete(convId)
    streamingBuffers.delete(convId)
    const nextRuns = { ...streamingRuns.value }
    delete nextRuns[convId]
    streamingRuns.value = nextRuns
    runState.value = 'idle'
  }

  function finishRetry(convId, runId, result) {
    const preview = retryPreviews.value[convId]
    if (!preview || getStreamingState(convId).runId !== runId) return false
    if (result && messages.value[convId]) {
      invalidateHistoryLoads(convId)
      const prefix = throughQuestion(convId, result.user || preview.user)
      messages.value[convId] = [...prefix, result.reply]
      msgsTotalCount.value[convId] = result.total
      allMsgsLoaded.value[convId] = prefix.length + 1 >= result.total
      clearAgentSteps(convId)
    }
    removeAuthRequest(runId)
    delete retryPreviews.value[convId]
    endStreaming(convId)
    return true
  }

  function finalizeStreamingMsg(data) {
    const convId = data.convId || findStreamingConvIdByRunId(data.runId) || currentConvId.value
    const run = getStreamingState(convId)
    const active = run.active
    if (active) flushStreamingBuffer(convId)
    const finalRun = active ? getStreamingState(convId) : run
    const msgs = messages.value[convId]
    const finalContent = active ? finalRun.content : ''
    const finalThinking = active ? finalRun.thinking : ''
    let msg = null
    if (msgs) {
      msg = msgs.find(m => m.id === data.msgId)
      if (msg) {
        // data.content (from IPC) is authoritative; streamingContent is fallback
        const resolvedContent = data.content || finalContent || msg.content || ''
        // Set content for completed and cancelled messages
        if (data.status === 'completed' || data.status === 'cancelled') {
          msg.content = resolvedContent
        }
        msg.status = data.status
        msg.errorMessage = data.status === 'error' ? (data.errorMessage || '') : ''
        msg.errorCode = data.status === 'error' ? (data.errorCode || '') : ''
        if (data.usage) {
          msg.inputTokens = data.usage.inputTokens || 0
          msg.outputTokens = data.usage.outputTokens || 0
          msg.cacheReadTokens = data.usage.cacheReadTokens || 0
          msg.cacheWriteTokens = data.usage.cacheWriteTokens || 0
          msg.thinkingTokens = data.usage.thinkingTokens || 0
        }
        msg.latencyMs = data.latencyMs || 0
        msg.cost = data.cost || 0
        if (data.thinkingContent) msg.thinkingContent = data.thinkingContent
        else if (finalThinking) msg.thinkingContent = finalThinking
        // Persist tool calls from streaming into message meta
        const toolCallsArr = active ? Object.values(finalRun.toolCalls) : []
        if (toolCallsArr.length) {
          if (!msg.meta) msg.meta = {}
          msg.meta.toolCalls = toolCallsArr
        }
        // Persist subAgents from streaming into message meta
        const subAgentsArr = active ? Object.values(finalRun.subAgents) : []
        if (subAgentsArr.length) {
          if (!msg.meta) msg.meta = {}
          msg.meta.subAgents = subAgentsArr
        }
        const todosArr = active && finalRun.todos.length ? finalRun.todos : (data.todos || [])
        if (todosArr.length) {
          if (!msg.meta) msg.meta = {}
          msg.meta.todos = todosArr
        }
        // Persist steps into message meta — primary source for chronological rendering
        // Prefer streamingSteps (has ALL steps including from interrupt+resume runs) over data.steps (may only have resumed portion)
        // Merge streamingToolCalls into steps for accurate final status (e.g., write_file after auth approval)
        const liveSteps = active ? finalRun.steps : []
        const stepsSource = liveSteps.length >= (data.steps?.length || 0) ? liveSteps : (data.steps || liveSteps)
        if (stepsSource?.length) {
          // Merge streamingToolCalls status into step tool calls for final storage
          const liveCalls = active ? finalRun.toolCalls : {}
          const mergedSteps = stepsSource.map(step => {
            if (!step.toolCalls?.length) return step
            const mergedCalls = step.toolCalls.map(tc => {
              const live = liveCalls[tc.id]
              return mergeToolCall(tc, live)
            })
            return { ...step, toolCalls: mergedCalls }
          })
          if (!msg.meta) msg.meta = {}
          msg.meta.steps = mergedSteps
        }
        // Persist agent steps into message meta
        const steps = agentSteps.value[convId]
        if (steps?.length) {
          if (!msg.meta) msg.meta = {}
          msg.meta.agentSteps = steps
        }
        // ── Extract kbSources / webSources from tool call results ──
        const allToolCalls = toolCallsArr.length ? toolCallsArr
          : (stepsSource?.length ? stepsSource.flatMap(s => s.toolCalls || []) : [])
        const kbSources = knowledgeSources(allToolCalls)
        if (kbSources.length) {
          if (!msg.meta) msg.meta = {}
          msg.meta.kbSources = kbSources
        }
      }
    }
    if (active) endStreaming(convId)
    else runState.value = 'idle'
    // Update message in DB
    if (data.msgId && window.electronAPI?.db) {
      const dbData = { status: data.status }
      const persistedContent = data.content || finalContent || msg?.content || ''
      if (data.status === 'completed' || data.status === 'cancelled') dbData.content = persistedContent
      if (data.status === 'error') {
        // Persist partial content even on error
        if (persistedContent) dbData.content = persistedContent
        if (data.errorMessage) dbData.error_message = data.errorMessage
        if (data.errorCode) dbData.error_code = data.errorCode
      }
      if (data.usage) {
        dbData.input_tokens = data.usage.inputTokens || 0
        dbData.output_tokens = data.usage.outputTokens || 0
        dbData.cache_read_tokens = data.usage.cacheReadTokens || 0
        dbData.cache_write_tokens = data.usage.cacheWriteTokens || 0
        dbData.thinking_tokens = data.usage.thinkingTokens || 0
      }
      if (data.latencyMs) dbData.latency_ms = data.latencyMs
      if (data.cost) dbData.cost = data.cost
      if (data.thinkingContent || finalThinking) dbData.thinking_content = data.thinkingContent || finalThinking
      // Persist intermediate process steps to DB via meta field
      // This ensures tool calls, subagents, auth decisions, and iteration steps survive page reloads
      // Must deep-clone to strip Vue reactive proxies before IPC serialization
      if (msg?.meta && Object.keys(msg.meta).length) {
        try {
          dbData.meta = JSON.parse(JSON.stringify(msg.meta))
        } catch (e) {
          console.error('[ConversationsStore] Failed to serialize meta:', e)
        }
      }
      dbMsgs().update(data.msgId, dbData).catch((e) => { console.error('[ConversationsStore] DB update failed:', e) })
    }
  }

  async function deleteMessage(convId, msgId) {
    if (window.electronAPI?.db) {
      await dbMsgs().delete(msgId)
    }
    const msgs = messages.value[convId]
    if (msgs) {
      messages.value[convId] = msgs.filter(m => m.id !== msgId)
      msgsTotalCount.value[convId] = Math.max(0, (msgsTotalCount.value[convId] || 0) - 1)
    }
  }

  async function clearMessages(convId) {
    if (!convId) return
    return withConversationWrite(convId, async () => {
      const result = window.electronAPI?.db
        ? await dbMsgs().clear(convId)
        : { deletedCount: messages.value[convId]?.length || 0 }
      invalidateHistoryLoads(convId)
      messages.value[convId] = []
      msgsTotalCount.value[convId] = 0
      allMsgsLoaded.value[convId] = true
      clearAgentSteps(convId)
      pendingAuthRequests.value = pendingAuthRequests.value.filter(item => item.convId !== convId)
      return result
    })
  }

  return {
    conversations, groups, currentConvId, currentGroupId, messages, messagesLoading, messagesLoadErrors, loaded,
    currentConv, currentMessages, conversationsByGroup, contextLength, savingContextLength, setContextLength,
    streamingRuns, streamingConvId, streamingMsgId, streamingContent, streamingThinking, isStreaming, streamingToolCalls,
    streamingIteration, streamingUsage, streamingStartTime, agentSteps, runState, isCompressing,
    msgsTotalCount, allMsgsLoaded,
    pendingAuthRequests,
    streamingSubAgents, streamingTodos,
    streamingSteps,
    loadFromDb, loadMessages, loadMoreMessages, createConv, createBranch, updateConv, deleteConv,
    addMessage, updateMessage, setCurrentConv,
    createGroup, updateGroup, deleteGroup,
    getStreamingState, getStreamingStateByRunId, isConvStreaming, isConversationBusy, withConversationWrite,
    startStreaming, setStreamingMsgId, appendToStreamingMsg, appendToStreamingThinking, updateStreamingUsage,
    addStreamingToolCall, appendStreamingToolInput, completeStreamingToolCall, errorStreamingToolCall,
    addStreamingSubAgent, updateStreamingSubAgent, completeStreamingSubAgent, errorStreamingSubAgent, updateStreamingTodos,
    addStreamingStep,
    setRunState, setStreamingIteration, setIsCompressing, addAgentStep, clearAgentSteps,
    addAuthRequest, removeAuthRequest, getPendingAuthRequestsForMessage,
    titleAnimation, titleTypewriterMap, getDisplayTitle,
    finalizeStreamingMsg, finishRetry, deleteMessage, clearMessages,
  }
}, {
  persist: {
    pick: ['currentConvId', 'currentGroupId'],
  },
})
