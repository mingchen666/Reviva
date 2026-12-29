// Zero is the persisted default mode. An explicit 30 stays distinct in the UI.
export const DEFAULT_CONTEXT_LENGTH = 30
export const MAX_CONTEXT_LENGTH = 50

export function normalizeContextLength(value) {
  const count = Number(value)
  return Number.isInteger(count) && count > 0 ? Math.min(count, MAX_CONTEXT_LENGTH) : 0
}

export function _toCtxPaths(ctxItems) {
  return (ctxItems || []).filter(i => i.path || i.dataUrl || i.mediaId || i.media_id).map(i => ({
    id: i.id || '',
    path: i.path || '',
    originalPath: i.originalPath || '',
    dataUrl: i.dataUrl || '',
    name: i.name,
    originalName: i.originalName || '',
    size: i.size || 0,
    mime: i.mime || i.typeHint || '',
    type: i.type || (i.isDirectory ? 'folder' : 'file'),
    source: i.source || '',
    isDirectory: !!i.isDirectory,
    mediaId: i.mediaId || i.media_id || '',
  }))
}

function _isDoneTodo(status) {
  const value = String(status || '').toLowerCase().replace('-', '_')
  return value === 'completed' || value === 'done'
}

function _isActiveTodo(status) {
  const value = String(status || '').toLowerCase().replace('-', '_')
  return value === 'in_progress' || value === 'running' || value === 'pending' || value === 'todo'
}

function _todoStatusLabel(status) {
  const value = String(status || '').toLowerCase().replace('-', '_')
  if (value === 'completed' || value === 'done') return '已完成'
  if (value === 'in_progress' || value === 'running') return '进行中'
  if (value === 'cancelled' || value === 'blocked') return '暂停'
  return '待办'
}

function _tryParseToolArgs(value) {
  if (value === undefined || value === null) return {}
  if (typeof value === 'object') return value
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!text) return {}
  try { return JSON.parse(text) } catch (_) { return null }
}

function _isValidToolArgs(args) {
  return !!args && typeof args === 'object' && !Array.isArray(args)
}

function _hasToolResult(tc) {
  return tc && Object.prototype.hasOwnProperty.call(tc, 'result') && tc.result !== undefined && tc.result !== null
}

function _isTerminalToolStatus(status) {
  const value = String(status || '').toLowerCase()
  return value === 'completed' || value === 'done' || value === 'error' || value === 'failed'
}

function _sanitizeReplayableToolCalls(toolCalls) {
  if (!Array.isArray(toolCalls)) return []
  return toolCalls
    .map(tc => {
      const id = String(tc?.id || '').trim()
      const name = String(tc?.name || '').trim()
      const args = _tryParseToolArgs(tc?.input ?? tc?.args)
      if (!id || !name || !_isValidToolArgs(args)) return null
      if (!_hasToolResult(tc)) return null
      return {
        ...tc,
        id,
        name,
        input: args,
        result: tc.result,
        status: tc.status || 'completed',
      }
    })
    .filter(Boolean)
}

function _messageHasContinuityMeta(msg) {
  const meta = msg?.meta || {}
  return !!(
    (Array.isArray(meta.todos) && meta.todos.length) ||
    (Array.isArray(meta.steps) && meta.steps.length) ||
    (Array.isArray(meta.toolCalls) && meta.toolCalls.length) ||
    (Array.isArray(meta.subAgents) && meta.subAgents.length)
  )
}

export function _shouldIncludeInAgentContext(msg) {
  if (!msg) return false
  if (msg.status === 'streaming' || msg.status === 'pending') return false
  if (msg.status === 'completed' || !msg.status) return true
  if (msg.status === 'cancelled' || msg.status === 'error') {
    return !!(msg.content || msg.thinkingContent || _messageHasContinuityMeta(msg))
  }
  return false
}

function _hasContinuationWork(msg) {
  const meta = msg?.meta || {}
  const todos = Array.isArray(meta.todos) ? meta.todos : []
  const toolCalls = Array.isArray(meta.toolCalls) ? meta.toolCalls : []
  const subAgents = Array.isArray(meta.subAgents) ? meta.subAgents : []
  const interrupted = msg?.status === 'cancelled' || msg?.status === 'error'
  return !!(
    interrupted ||
    todos.some(todo => !_isDoneTodo(todo.status) || _isActiveTodo(todo.status)) ||
    toolCalls.some(tc => !_isTerminalToolStatus(tc.status) || String(tc.status || '').toLowerCase() === 'error') ||
    subAgents.some(sa => sa.status === 'running' || sa.status === 'error')
  )
}

function _appendContinuityContext(msg, content) {
  if (!_hasContinuationWork(msg)) return content || ''

  const todos = Array.isArray(msg?.meta?.todos) ? msg.meta.todos : []
  const unfinished = todos.filter(todo => !_isDoneTodo(todo.status))
  const lines = todos.slice(0, 20).map(todo => {
    const text = todo.content || todo.task || todo.text || todo.title || ''
    return text ? `- [${_todoStatusLabel(todo.status)}] ${text}` : ''
  }).filter(Boolean)
  const toolCalls = Array.isArray(msg?.meta?.toolCalls) ? msg.meta.toolCalls : []
  const pendingTools = toolCalls
    .filter(tc => !_isTerminalToolStatus(tc.status))
    .slice(0, 8)
    .map(tc => `- [${tc.status || 'running'}] ${tc.name || 'tool'}`)
  const failedTools = toolCalls
    .filter(tc => String(tc.status || '').toLowerCase() === 'error')
    .slice(0, 8)
    .map(tc => `- [error] ${tc.name || 'tool'}`)

  const note = [
    '[Reviva 上轮任务状态]',
    msg.status === 'cancelled' || msg.status === 'error'
      ? '上一轮任务没有完整结束。用户如果表达“继续/接着/往下做”，先沿用已有进度和未完成项继续；不要重新生成一套无关计划。'
      : '上一轮任务仍有可延续事项。用户如果要求继续，应优先从未完成项继续；若用户明确提出新方向，则按新方向处理。',
    unfinished.length ? `未完成 todo 数量: ${unfinished.length}` : (todos.length ? 'todo 已全部完成。' : '上一轮没有可用 todo，请结合已有内容和工具结果判断下一步。'),
    lines.length ? 'todo 状态:' : '',
    ...lines,
    pendingTools.length ? '未完成工具调用:' : '',
    ...pendingTools,
    failedTools.length ? '失败工具调用:' : '',
    ...failedTools,
  ].filter(Boolean).join('\n')

  return `${content || ''}\n\n${note}`.trim()
}

export function _toAgentPlainMessage(m) {
  const replayableToolCalls = m.role === 'assistant' ? _sanitizeReplayableToolCalls(m.meta?.toolCalls) : []
  const ctxItems = m.role === 'user'
    ? (m.meta?.ctx?.length ? m.meta.ctx : (m.meta?.attachments || []))
    : []
  const resolvedContent = m.role === 'user' && typeof m.meta?.resolvedContent === 'string'
    ? m.meta.resolvedContent
    : m.content || ''
  const base = {
    role: m.role,
    content: _appendContinuityContext(m, resolvedContent),
    ...(ctxItems.length ? { attachments: _toCtxPaths(ctxItems) } : {}),
    ...(replayableToolCalls.length ? { toolCalls: replayableToolCalls } : {}),
    ...(m.meta?.toolResult ? { toolCallId: m.meta.toolCallId, toolResult: true } : {}),
  }
  // Embed user-attached file/folder references directly into the message content for the model
  // Only include names — virtual paths are injected by the main process in the system prompt
  if (ctxItems.length) {
    const ctxRefs = ctxItems.map(i => {
      if (i.type === 'image') return `📷 ${i.name}`
      if (i.mediaId || i.media_id) return `🎬 ${i.name}（mediaId: ${i.mediaId || i.media_id}）`
      if (i.type === 'folder' || i.type === 'local_folder') return `📁 ${i.name}`
      if (i.type === 'kb') return `📚 ${i.name}`
      if (i.type === 'cloud_kb') return `📚 云端知识库检索范围:${i.name}（使用 kb_search，不是本地文件）`
      if (i.type === 'cloud_doc') return `📚 云端知识库文档检索范围:${i.name}（使用 kb_search，不是本地文件）`
      if (i.type === 'kb_source') return `📚 知识源:${i.name}（使用 kb_search 检索）`
      if (i.type === 'mcp_source') return `📚 MCP 知识源:${i.name}（使用 mcp:${i.serverId} 提供的工具检索）`
      return `📄 ${i.name}`
    })
    base.content = (base.content || '') + '\n\n[附件: ' + ctxRefs.join(', ') + ']'
  }
  return base
}

export function knowledgeSources(allToolCalls) {
  const kbSources = []
  const seenKbSourceKeys = new Set()
  let kbRefIdx = 1
  for (const tc of allToolCalls) {
    if (!tc.result) continue
    let parsed = null
    try { parsed = JSON.parse(tc.result) } catch (_) { continue }
    // kb_search tool
    if (tc.name === 'kb_search' && parsed.status === 'ok' && parsed.result) {
      const hits = parsed.result.items || parsed.result.hits || parsed.result.chunks || parsed.result.results || []
      const scopeName = parsed.scope?.kb_name || parsed.scope?.name || ''
      for (const hit of hits) {
        if (!hit) continue
        const docName = hit.document_name || hit.doc_name || hit.source || hit.title || hit.metadata?.document_name || scopeName
        const snippet = hit.content || hit.text || hit.snippet || hit.chunk || ''
        const documentId = hit.metadata?.document_id || ''
        const dedupeKey = [
          documentId,
          docName,
          String(snippet).replace(/\s+/g, ' ').trim().slice(0, 240),
        ].join('|').toLowerCase()
        if (seenKbSourceKeys.has(dedupeKey)) continue
        seenKbSourceKeys.add(dedupeKey)
        kbSources.push({
          refId: kbRefIdx++,
          docName,
          score: hit.score ?? hit.relevance_score ?? 0,
          snippet,
          recallType: hit.recall_type || '',
          documentId,
        })
      }
    }
  }
  return kbSources
}
