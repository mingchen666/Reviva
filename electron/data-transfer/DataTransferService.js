import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'

const FORMAT = 'reviva-transfer'
const PROTOCOL_VERSION = { major: 1, minor: 0 }
const CATEGORY_IDS = ['providers', 'settings', 'conversations', 'notes', 'memories', 'usage']

const CATEGORY_META = {
  providers: { label: '模型服务商', description: '服务商、模型和连接参数' },
  settings: { label: '设置', description: '可保留的设置；独立服务与敏感项尚未完整，暂不可整类恢复' },
  conversations: { label: '对话', description: '普通对话、分组、消息和过程记录' },
  notes: { label: '笔记', description: '笔记目录、正文、排序和显示信息' },
  memories: { label: '记忆', description: '语义、程序和情节记忆' },
  usage: { label: '用量统计', description: '模型调用记录和 Token 明细' },
}

const SENSITIVE_KEY = /(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|passwd|secret|cookie|credential|proxyPass|proxy_pass|^token$|^password$|^passphrase$|^authorization$|^x-api-key$)/i
const LOCAL_PATH_KEY = /^(?:path|filePath|file_path|realPath|absolutePath|archivePath)$/i

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex')
}

export function canonicalJson(value) {
  if (Array.isArray(value)) return '[' + value.map(item => item === undefined ? 'null' : canonicalJson(item)).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).filter(key => value[key] !== undefined).sort().map(key => JSON.stringify(key) + ':' + canonicalJson(value[key])).join(',') + '}'
  return JSON.stringify(value)
}

function jsonl(records) {
  return records.map(item => JSON.stringify(item)).join('\n') + (records.length ? '\n' : '')
}

function sanitize(value, seen = new WeakSet()) {
  if (Array.isArray(value)) return value.map(item => sanitize(item, seen))
  if (!value || typeof value !== 'object') return value
  if (seen.has(value)) return null
  seen.add(value)
  const result = {}
  for (const [key, item] of Object.entries(value)) {
    if (SENSITIVE_KEY.test(key) || LOCAL_PATH_KEY.test(key)) continue
    result[key] = sanitize(item, seen)
  }
  seen.delete(value)
  return result
}

function iso(value) {
  if (!value) return null
  const raw = String(value)
  const date = new Date(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(raw)
    ? `${raw.replace(' ', 'T')}Z`
    : raw)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export const TRANSFER_CATEGORIES = CATEGORY_IDS.map(id => ({ id, ...CATEGORY_META[id] }))

export class DataTransferService {
  constructor({ dbService, noteFileService, workDirService, appVersion = '' } = {}) {
    this._db = dbService
    this._noteFileService = noteFileService
    this._workDir = workDirService
    this._appVersion = String(appVersion || '')
  }

  getCategories() {
    return TRANSFER_CATEGORIES.map(item => ({ ...item }))
  }

  async getSummary() {
    const db = this._db?.db
    if (!db) throw new Error('数据库尚未初始化')
    const providers = this._readProviders()
    const settings = this._readSettings()
    const conversations = this._readConversations(db)
    const folders = db.prepare('SELECT COUNT(*) AS count FROM note_folders').get()?.count || 0
    const notes = db.prepare('SELECT COUNT(*) AS count FROM notes').get()?.count || 0
    const memories = db.prepare('SELECT COUNT(*) AS count FROM memories').get()?.count || 0
    const usage = db.prepare('SELECT COUNT(*) AS count FROM token_usage').get()?.count || 0
    return {
      providers: { count: providers.length + providers.reduce((sum, item) => sum + item.models.length, 0), countsByKind: { provider: providers.length, model: providers.reduce((sum, item) => sum + item.models.length, 0) } },
      settings: { count: settings.length, countsByKind: { setting: settings.length } },
      conversations: {
        count: conversations.groups.length + conversations.items.length + conversations.items.reduce((sum, item) => sum + item.messages.length, 0),
        countsByKind: {
          conversationGroup: conversations.groups.length,
          conversation: conversations.items.length,
          message: conversations.items.reduce((sum, item) => sum + item.messages.length, 0),
          reference: 0,
        },
      },
      notes: { count: folders + notes, countsByKind: { noteFolder: folders, note: notes } },
      memories: { count: memories, countsByKind: { memory: memories } },
      usage: { count: usage, countsByKind: { usage } },
    }
  }

  async exportPackage({ categories = CATEGORY_IDS, outputPath, includeCredentials = false } = {}) {
    const selected = [...new Set(Array.isArray(categories) ? categories : [])].filter(id => CATEGORY_IDS.includes(id))
    if (!selected.length) throw new Error('至少选择一类数据')
    if (!outputPath) throw new Error('缺少导出文件路径')
    const db = this._db?.db
    if (!db) throw new Error('数据库尚未初始化')

    const collected = await this._collect(selected, db, { includeCredentials })
    const files = {}
    for (const id of selected) files[`data/${id}.jsonl`] = Buffer.from(jsonl(collected[id].records), 'utf8')
    const credentials = collected.providers?.credentials || []
    if (credentials.length) files['data/credentials.jsonl'] = Buffer.from(jsonl(credentials), 'utf8')
    const entities = Object.values(collected).flatMap(category => category.records)
    const entityIds = new Set(entities.map(entity => entity.id))
    const external = new Map()
    const refKinds = { providerRef: 'provider', modelRef: 'model', agentRef: 'agent', conversationRef: 'conversation', sourceConversationRef: 'conversation', messageRef: 'message' }
    for (const entity of entities) for (const [field, entityKind] of Object.entries(refKinds)) {
      const id = entity.data[field]
      if (id && !entityIds.has(id)) external.set(id, { kind: 'externalEntity', id, entityKind, sourceWorkspaceId: this._workspaceId(), displayName: '', state: 'unresolved' })
    }
    if (external.size) files['data/references.jsonl'] = Buffer.from(jsonl([...external.values()]), 'utf8')

    const manifest = {
      format: FORMAT,
      protocolVersion: PROTOCOL_VERSION,
      packageId: crypto.randomUUID(),
      exportedAt: new Date().toISOString(),
      source: {
        platform: 'desktop',
        appVersion: this._appVersion,
        workspaceId: this._workspaceId(),
      },
      categories: Object.fromEntries(selected.map(id => [id, {
        schemaVersion: 1,
        path: `data/${id}.jsonl`,
        count: collected[id].records.length,
        countsByKind: collected[id].countsByKind,
        scope: { mode: 'all' },
        completeSnapshot: id !== 'settings',
        requiredFeatures: [],
      }])),
      resourcePolicy: 'metadata-only',
      credentials: { mode: credentials.length ? 'plaintext' : 'omitted', count: credentials.length },
      requiredFeatures: [],
      files: Object.entries(files).map(([filePath, buffer]) => ({ path: filePath, bytes: buffer.byteLength, sha256: sha256(buffer) })),
      warnings: [
        ...(selected.includes('settings') ? [{ code: 'settings-incomplete', category: 'settings', entityId: '', message: '设置尚未完整导出独立 OCR/语音/图像与敏感配置；不可作为完整设置恢复，原值只能保留。' }] : []),
        ...(external.size ? [{ code: 'unresolved-references', category: '', entityId: '', message: '外部 Agent/模型引用仅保留描述，接收端不得凭本机 ID 或显示名称绑定。附件为 metadata-only。' }] : []),
        ...(credentials.length ? [{ code: 'plaintext-credentials', category: 'providers', entityId: '', message: '导出包包含明文模型服务商凭据，请仅通过可信方式传送并妥善保管。' }] : []),
        ...(selected.includes('usage') ? [{ code: 'usage-total-unknown', category: 'usage', entityId: '', message: '历史记录的调用粒度与 Token 包含关系可能未知：无法验证的 recordType/totalTokens 按 unknown/null 导出，不补算调用或相加细分。' }] : []),
      ],
    }

    const { default: JSZip } = await import('jszip')
    const zip = new JSZip()
    zip.file('manifest.json', JSON.stringify(manifest, null, 2))
    for (const [filePath, buffer] of Object.entries(files)) zip.file(filePath, buffer)
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } })
    const resolvedOutput = path.resolve(outputPath)
    await fs.mkdir(path.dirname(resolvedOutput), { recursive: true })
    await fs.writeFile(resolvedOutput, buffer)
    return {
      success: true,
      data: {
        path: resolvedOutput,
        fileName: path.basename(resolvedOutput),
        size: buffer.byteLength,
        categories: selected,
        counts: Object.fromEntries(selected.map(id => [id, collected[id].records.length])),
        credentialCount: credentials.length,
      },
    }
  }

  _workspaceId() {
    const saved = this._state('workspace')
    if (saved) return saved.id
    const value = { id: `workspace:${crypto.randomUUID()}` }
    this._saveState('workspace', value)
    return value.id
  }

  _state(key) {
    if (!this._exchangeReady) {
      this._db.db.prepare('CREATE TABLE IF NOT EXISTS data_transfer_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)').run()
      this._exchangeReady = true
    }
    const row = this._db.db.prepare('SELECT value FROM data_transfer_state WHERE key = ?').get(key)
    return row ? JSON.parse(row.value) : null
  }

  _saveState(key, value) {
    this._db.db.prepare('INSERT OR REPLACE INTO data_transfer_state (key, value) VALUES (?, ?)').run(key, JSON.stringify(value))
  }

  _publicId(kind, localId) {
    const key = 'identity:' + JSON.stringify([kind, String(localId)])
    const saved = this._state(key)
    if (saved) return saved.id
    const value = { id: `${kind}:${crypto.randomUUID()}` }
    this._saveState(key, value)
    return value.id
  }

  _envelope(kind, localId, data, { createdAt = null, updatedAt = null, extensions = {} } = {}) {
    const id = kind === 'setting' ? 'setting:' + localId : this._publicId(kind, localId)
    const content = { kind, id, createdAt, updatedAt, data, extensions }
    const revision = `revision:${sha256(canonicalJson(content))}`
    const key = 'revision:' + id, prior = this._state(key)
    if (prior?.revision !== revision) this._saveState(key, { revision, baseRevision: prior?.revision || null })
    return { ...content, revision, baseRevision: prior?.revision === revision ? prior.baseRevision : prior?.revision || null }
  }

  _modelRef(value, providerId = '') {
    if (!value) return null
    for (const provider of this._readProviders()) for (const model of provider.models || []) {
      if (value === `${provider.id}::${model.id}` || providerId === provider.id && value === model.id) return this._publicId('model', JSON.stringify([provider.id, model.id]))
    }
    return null
  }

  async _collect(selected, db, { includeCredentials = false } = {}) {
    const result = {}
    if (selected.includes('providers')) result.providers = this._collectProviders({ includeCredentials })
    if (selected.includes('settings')) {
      const settings = this._readSettings()
      result.settings = {
        records: settings.map(item => this._envelope('setting', `${item.namespace}:${item.key}`, item, { extensions: { desktop: { sourceKey: item.key } } })),
        countsByKind: { setting: settings.length },
      }
    }
    if (selected.includes('conversations')) result.conversations = this._collectConversations(db)
    if (selected.includes('notes')) result.notes = await this._collectNotes(db)
    if (selected.includes('memories')) result.memories = this._collectMemories(db)
    if (selected.includes('usage')) result.usage = this._collectUsage(db)
    return result
  }

  _readProviders() {
    const value = this._db.getSetting?.('providers')
    const parsed = typeof value === 'string' ? this._parseJson(value) : value
    return Array.isArray(parsed) ? parsed.filter(item => item && typeof item === 'object' && !Array.isArray(item) && item.id) : []
  }

  _collectProviders({ includeCredentials = false } = {}) {
    const records = []
    const credentials = []
    const providers = this._readProviders()
    for (const provider of providers) {
      const { models = [], apiKey, ...safeProvider } = provider
      const providerRef = this._publicId('provider', provider.id)
      const providerCredentialRef = this._credentialRef(providerRef, 'apiKey', apiKey)
      if (includeCredentials && providerCredentialRef) {
        credentials.push({ id: providerCredentialRef, ownerRef: providerRef, field: 'apiKey', value: apiKey })
      }
      records.push(this._envelope('provider', provider.id, {
        name: String(provider.name || provider.id),
        apiFormat: String(provider.apiFormat || 'openai'),
        baseUrl: String(provider.baseUrl || ''),
        enabled: provider.enabled !== false,
        authPolicy: String(provider.authPolicy || 'provider-first'),
        presetKey: provider.presetKey || null,
        ...(providerCredentialRef ? { credentialRef: providerCredentialRef } : {}),
      }, { extensions: { desktop: sanitize(safeProvider) } }))
      for (const model of models) {
        const { apiKey: modelApiKey, ...safeModel } = model
        const modelRef = this._publicId('model', JSON.stringify([provider.id, model.id]))
        const modelCredentialRef = this._credentialRef(modelRef, 'apiKey', modelApiKey)
        if (includeCredentials && modelCredentialRef) {
          credentials.push({ id: modelCredentialRef, ownerRef: modelRef, field: 'apiKey', value: modelApiKey })
        }
        records.push(this._envelope('model', JSON.stringify([provider.id, model.id]), {
          providerRef,
          modelKey: String(model.model || model.modelKey || model.id || ''),
          name: String(model.name || model.id || ''),
          enabled: model.enabled !== false,
          capabilities: Object.fromEntries(Object.entries(model.capabilities || {}).map(([key, value]) => [{ tool_calling: 'toolCalling', vector: 'embedding' }[key] || key, value])),
          contextTokens: Number.isFinite(model.contextTokens) ? model.contextTokens : null,
          maxOutputTokens: Number.isFinite(model.maxOutputTokens) ? model.maxOutputTokens : null,
          authPolicy: String(model.authPolicy || provider.authPolicy || 'provider-first'),
          ...(modelCredentialRef ? { credentialRef: modelCredentialRef } : {}),
        }, { extensions: { desktop: sanitize(safeModel) } }))
      }
    }
    return {
      records,
      credentials,
      countsByKind: { provider: providers.length, model: records.length - providers.length },
    }
  }

  _credentialRef(ownerRef, field, value) {
    if (typeof value !== 'string' || !value.trim()) return ''
    return `credential:${sha256(`${ownerRef}\u0000${field}`).slice(0, 32)}`
  }

  _readSettings() {
    const all = this._db.getAllSettings?.() || {}
    const excluded = new Set(['workdir_root', 'mediaBilibiliCookieValue'])
    const sharedKeys = { themeMode: 'appearance.mode', themeId: 'appearance.theme', fontSize: 'appearance.fontScale', reducedMotion: 'appearance.reducedMotion', answerStyle: 'answerStyle', creationTools: 'creationTools' }
    const result = []
    for (const [key, value] of Object.entries(all)) {
      if (key === 'providers' || excluded.has(key) || SENSITIVE_KEY.test(key) || LOCAL_PATH_KEY.test(key)) continue
      if (key === 'accentColor' || key === 'customAccentHex') continue
      if (key === 'defaultModels') {
        const defaults = typeof value === 'string' ? this._parseJson(value) : value
        for (const [slot, ref] of Object.entries(defaults || {})) {
          const modelRef = this._modelRef(ref)
          if (ref && !modelRef) result.push({ namespace: 'desktop', key: `unresolvedDefaultModels.${slot}`, value: sanitize(ref) })
          else result.push({ namespace: 'shared', key: `defaultModels.${slot}`, value: modelRef })
        }
      } else result.push({ namespace: sharedKeys[key] ? 'shared' : 'desktop', key: sharedKeys[key] || key, value: sanitize(value) })
    }
    if ('accentColor' in all || 'customAccentHex' in all) result.push({ namespace: 'shared', key: 'appearance.accent', value: { preset: all.accentColor || 'theme', customHex: all.customAccentHex || null } })
    return result
  }

  _readConversations(db, { includeMessages = true } = {}) {
    const rows = db.prepare("SELECT * FROM conversations WHERE COALESCE(architecture, '') != 'learning-space' ORDER BY updated_at ASC, id ASC").all()
    const groups = db.prepare('SELECT * FROM conv_groups ORDER BY sort_order, created_at ASC').all()
    const items = rows.map(row => ({ row, messages: includeMessages ? db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC').all(row.id) : [] }))
    return { groups, items }
  }

  _collectConversations(db) {
    const { groups, items } = this._readConversations(db)
    const records = []
    for (const group of groups) records.push(this._envelope('conversationGroup', group.id, { name: group.name || '', order: Number(group.sort_order) || 0 }, { createdAt: iso(group.created_at), updatedAt: iso(group.created_at) }))
    for (const { row, messages } of items) {
      const messageRecords = messages.map((message, messageIndex) => {
        const meta = typeof message.meta === 'string' ? this._parseJson(message.meta) : (message.meta || {})
        return this._envelope('message', message.id, {
          conversationRef: this._publicId('conversation', row.id), order: messageIndex,
          role: message.role || 'user', content: message.content || '', status: message.status || 'completed',
          reasoning: message.thinking_content || '',
          modelRef: this._modelRef(message.model_id, message.provider_id),
          usageSnapshot: {
            inputTokens: this._numberOrNull(message.input_tokens), outputTokens: this._numberOrNull(message.output_tokens),
            cacheReadTokens: this._numberOrNull(message.cache_read_tokens), cacheWriteTokens: this._numberOrNull(message.cache_write_tokens), thinkingTokens: this._numberOrNull(message.thinking_tokens),
          },
        }, { createdAt: iso(message.created_at), updatedAt: iso(message.created_at), extensions: { desktop: sanitize({ meta, providerId: message.provider_id || '', modelId: message.model_id || '', agentId: message.agent_id || '', parentMsgId: message.parent_msg_id || '', runId: message.run_id || '', stepIndex: message.step_index || 0, errorMessage: message.error_message || '', errorCode: message.error_code || '', latencyMs: message.latency_ms || null, cost: message.cost ?? null }) } })
      })
      const messageRefs = messageRecords.map(({ id, revision }) => ({ id, revision }))
      const historyDigest = sha256(canonicalJson({ messages: messageRefs, references: [] }))
      records.push(this._envelope('conversation', row.id, {
        title: row.title || '',
        snapshotComplete: true,
        messageCount: messages.length,
        referenceCount: 0,
        historyDigest,
        groupRef: row.group_id ? this._publicId('conversationGroup', row.group_id) : null,
        agentRef: row.agent_id ? this._publicId('agent', row.agent_id) : null,
        modelRef: this._modelRef(row.model),
        ...(Number.isInteger(row.context_length) && row.context_length >= 0 ? { contextLength: row.context_length } : {}),
        parentConversationRef: row.parent_conversation_id ? this._publicId('conversation', row.parent_conversation_id) : null,
        branchedFromMessageRef: row.branched_from_message_id ? this._publicId('message', row.branched_from_message_id) : null,
      }, { createdAt: iso(row.created_at), updatedAt: iso(row.updated_at) }))
      records.push(...messageRecords)
    }
    return { records, countsByKind: { conversationGroup: groups.length, conversation: items.length, message: items.reduce((sum, item) => sum + item.messages.length, 0), reference: 0 } }
  }

  async _collectNotes(db) {
    const folders = db.prepare('SELECT * FROM note_folders ORDER BY sort_order, created_at ASC').all()
    // listNotes() repairs missing files from the DB cache. Export must never
    // fabricate an empty file and call it a complete snapshot.
    const notes = db.prepare('SELECT * FROM notes ORDER BY created_at ASC').all()
    const records = folders.map(folder => this._envelope('noteFolder', folder.id, { name: folder.name || '', parentRef: folder.parent_id ? this._publicId('noteFolder', folder.parent_id) : null, order: Number(folder.sort_order) || 0, icon: folder.icon || null, color: folder.color || null }, { createdAt: iso(folder.created_at), updatedAt: iso(folder.updated_at) }))
    for (const note of notes) {
      let markdown = note.content
      if (note.file_path) {
        const resolved = this._noteFileService?.resolveNotePath?.(note.file_path)
        if (!resolved) throw new Error('无法安全读取笔记原文件，已停止完整导出。')
        const before = await fs.stat(resolved)
        if (!before.isFile()) throw new Error('笔记正文不是普通文件，已停止导出。')
        const bytes = await fs.readFile(resolved)
        markdown = bytes.toString('utf8')
        const after = await fs.stat(resolved)
        if (!Buffer.from(markdown, 'utf8').equals(bytes) || before.size !== after.size || before.mtimeMs !== after.mtimeMs) throw new Error('笔记正文编码无效或导出期间发生变化，请重试。')
      }
      if (typeof markdown !== 'string') throw new Error('笔记正文缺失，不能以空正文替代。')
      records.push(this._envelope('note', note.id, { title: note.title || '', folderRef: note.folder_id ? this._publicId('noteFolder', note.folder_id) : null, markdown, order: Number(note.sort_order) || 0, links: [], resourceRefs: [] }, { createdAt: iso(note.created_at), updatedAt: iso(note.updated_at) }))
    }
    return { records, countsByKind: { noteFolder: folders.length, note: notes.length } }
  }

  _collectMemories(db) {
    const rows = db.prepare('SELECT * FROM memories ORDER BY created_at ASC, id ASC').all()
    const records = rows.map(row => this._envelope('memory', row.id, { type: row.type || 'semantic', content: row.content || '', source: row.source || '', scope: { kind: 'shared' } }, { createdAt: iso(row.created_at), updatedAt: iso(row.updated_at) }))
    return { records, countsByKind: { memory: records.length } }
  }

  _collectUsage(db) {
    const rows = db.prepare('SELECT * FROM token_usage ORDER BY created_at ASC, id ASC').all()
    const records = rows.map(row => this._envelope('usage', row.id, {
      recordType: ['model_call', 'reply_summary', 'run_summary'].includes(row.record_type) ? row.record_type : 'unknown', occurredAt: iso(row.created_at),
      inputTokens: this._numberOrNull(row.input_tokens), outputTokens: this._numberOrNull(row.output_tokens),
      cacheReadTokens: this._numberOrNull(row.cache_read_tokens), cacheWriteTokens: this._numberOrNull(row.cache_write_tokens),
      thinkingTokens: this._numberOrNull(row.thinking_tokens), reportedTotalTokens: null, totalTokens: null,
      inputIncludesCacheRead: null, inputIncludesCacheWrite: null, outputIncludesThinking: null,
      status: 'unknown', providerRef: row.provider_id ? this._publicId('provider', row.provider_id) : null,
      modelRef: this._modelRef(row.model_id, row.provider_id), agentRef: row.agent_id ? this._publicId('agent', row.agent_id) : null,
      conversationRef: row.conversation_id ? this._publicId('conversation', row.conversation_id) : null,
      callIndex: this._numberOrNull(row.iteration), latencyMs: this._numberOrNull(row.latency_ms),
      cost: row.cost !== null && row.cost !== undefined && row.cost !== ''
        ? { amount: String(row.cost), currency: 'unknown', basis: 'unknown' }
        : null,
    }, { createdAt: iso(row.created_at), updatedAt: iso(row.created_at), extensions: { desktop: { runId: row.run_id || '' } } }))
    return { records, countsByKind: { usage: records.length } }
  }

  _parseJson(value) {
    try { return JSON.parse(value) } catch { return {} }
  }

  _numberOrNull(value) {
    if (value === null || value === undefined || value === '') return null
    const number = Number(value)
    return Number.isSafeInteger(number) && number >= 0 ? number : null
  }
}

