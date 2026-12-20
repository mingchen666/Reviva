import crypto from 'node:crypto'
import { BaseRepository } from './BaseRepository.js'
import { parseJSON, stringifyJSON, dynamicUpdate } from '../helpers.js'
import { assertLearningModeUnchanged } from '../../../src/utils/learningGoalMode.js'

const id = prefix => `${prefix}_${crypto.randomUUID()}`
const text = (value, limitOrFallback = '') => {
  const result = String(value ?? (typeof limitOrFallback === 'string' ? limitOrFallback : '')).trim()
  return typeof limitOrFallback === 'number' ? result.slice(0, limitOrFallback) : result
}
const goalFields = ['name','description','prior_knowledge','status','learning_mode','web_search_policy','default_agent_id','teaching_mode','conversation_id','sources_json','completed_at','updated_at']
const CONCEPT_SOURCE_TYPES = new Set(['legacy','manual','path','tutor','document_selection','concept_reuse'])

function parseGoal(row) {
  if (!row) return null
  return { ...row, sources: parseJSON(row.sources_json || '[]') || [] }
}
function parseNode(row) {
  return row ? { ...row } : null
}

export class LearningSpaceRepository extends BaseRepository {
  listGoals() { return this.db.prepare('SELECT * FROM learning_goals ORDER BY updated_at DESC, created_at DESC').all().map(parseGoal) }
  getGoal(goalId) { return parseGoal(this.db.prepare('SELECT * FROM learning_goals WHERE id = ?').get(goalId)) }
  createGoal(data = {}) {
    const goalId = text(data.id) || id('goal')
    const conversationId = text(data.conversation_id) || id('conv')
    const create = this.db.transaction(() => {
      this.db.prepare('INSERT INTO conversations (id,agent_id,title,architecture,group_id) VALUES (?,?,?,?,?)').run(conversationId, text(data.default_agent_id), text(data.name), 'learning-space', 'default')
      this.db.prepare(`INSERT INTO learning_goals (id,name,description,prior_knowledge,status,learning_mode,web_search_policy,default_agent_id,teaching_mode,conversation_id,sources_json)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(goalId, text(data.name), text(data.description), text(data.prior_knowledge), ['active','paused','completed'].includes(data.status) ? data.status : 'active', ['learning','review'].includes(data.learning_mode) ? data.learning_mode : 'learning', ['sources_only','on_demand'].includes(data.web_search_policy) ? data.web_search_policy : (data.learning_mode === 'review' ? 'sources_only' : 'on_demand'), text(data.default_agent_id), ['balanced','socratic','feynman'].includes(data.teaching_mode) ? data.teaching_mode : 'balanced', conversationId, stringifyJSON(Array.isArray(data.sources) ? data.sources : parseJSON(data.sources_json || '[]') || []))
      this.db.prepare('INSERT INTO learning_tutor_sessions (conversation_id,goal_id,title) VALUES (?,?,?)').run(conversationId, goalId, '学习对话')
    })
    create()
    return this.getGoal(goalId)
  }
  updateGoal(goalId, data = {}) {
    if (data.learning_mode !== undefined || data.learningMode !== undefined) {
      const goal = this.getGoal(goalId)
      if (!goal) throw new Error('学习目标不存在')
      assertLearningModeUnchanged(goal, data)
    }
    const patch = Object.fromEntries(Object.entries(data).filter(([key]) => ['name','description','prior_knowledge','status','learning_mode','web_search_policy','default_agent_id','teaching_mode','sources','sources_json','completed_at'].includes(key)))
    if (patch.name !== undefined && !text(patch.name, 160)) throw new Error('目标名称不能为空')
    if (Array.isArray(patch.sources)) { patch.sources_json = stringifyJSON(patch.sources); delete patch.sources }
    if (patch.status === 'completed' && patch.completed_at === undefined) patch.completed_at = new Date().toISOString()
    if (patch.status && !['active','paused','completed'].includes(patch.status)) throw new Error('目标状态无效')
    if (patch.teaching_mode && !['balanced','socratic','feynman'].includes(patch.teaching_mode)) throw new Error('教学方式无效')
    if (patch.learning_mode && !['learning','review'].includes(patch.learning_mode)) throw new Error('学习用途无效')
    if (patch.web_search_policy && !['sources_only','on_demand'].includes(patch.web_search_policy)) throw new Error('联网策略无效')
    patch.updated_at = new Date().toISOString()
    dynamicUpdate(this.db, 'learning_goals', goalId, patch, ['sources_json'])
    if (patch.default_agent_id !== undefined || patch.name !== undefined) {
      const goal = this.getGoal(goalId)
      this.db.prepare('UPDATE conversations SET agent_id = ? WHERE id IN (SELECT conversation_id FROM learning_tutor_sessions WHERE goal_id = ?)').run(goal.default_agent_id, goalId)
    }
    return this.getGoal(goalId)
  }
  deleteGoal(goalId) {
    const goal = this.getGoal(goalId)
    if (!goal) return { success: false }
    const remove = this.db.transaction(() => {
      const sessions = this.listSessions(goalId)
      for (const session of sessions) {
        this.db.prepare('DELETE FROM messages WHERE conversation_id = ?').run(session.conversation_id)
        this.db.prepare('DELETE FROM conversations WHERE id = ?').run(session.conversation_id)
      }
      this.db.prepare('DELETE FROM learning_goals WHERE id = ?').run(goalId)
    })
    remove()
    return { success: true }
  }

  listSessions(goalId) { return this.db.prepare('SELECT * FROM learning_tutor_sessions WHERE goal_id = ? ORDER BY archived, updated_at DESC, rowid DESC').all(goalId) }
  getSession(goalId, conversationId) {
    const session = this.db.prepare('SELECT * FROM learning_tutor_sessions WHERE goal_id = ? AND conversation_id = ?').get(goalId, conversationId)
    if (!session) throw new Error('导师会话不属于当前学习目标')
    return session
  }
  createSession(goalId, title = '新对话') {
    const goal = this.getGoal(goalId)
    if (!goal) throw new Error('学习目标不存在')
    const conversationId = id('conv')
    this.db.transaction(() => {
      this.db.prepare('INSERT INTO conversations (id,agent_id,title,architecture,group_id) VALUES (?,?,?,?,?)').run(conversationId, goal.default_agent_id, title, 'learning-space', 'default')
      this.db.prepare('INSERT INTO learning_tutor_sessions (conversation_id,goal_id,title) VALUES (?,?,?)').run(conversationId, goalId, title)
      this.switchSession(goalId, conversationId)
    })()
    return this.getSession(goalId, conversationId)
  }
  switchSession(goalId, conversationId) {
    const session = this.getSession(goalId, conversationId)
    if (session.archived) throw new Error('请先恢复已归档的会话')
    this.db.prepare('UPDATE learning_goals SET conversation_id = ?, updated_at = ? WHERE id = ?').run(conversationId, new Date().toISOString(), goalId)
    return session
  }
  renameSession(goalId, conversationId, title) {
    this.getSession(goalId, conversationId)
    this.db.transaction(() => {
      this.db.prepare('UPDATE learning_tutor_sessions SET title = ?, updated_at = ? WHERE goal_id = ? AND conversation_id = ?').run(title, new Date().toISOString(), goalId, conversationId)
      this.db.prepare('UPDATE conversations SET title = ? WHERE id = ?').run(title, conversationId)
    })()
    return this.getSession(goalId, conversationId)
  }
  archiveSession(goalId, conversationId, archived = true) {
    this.getSession(goalId, conversationId)
    this.db.transaction(() => {
      this.db.prepare('UPDATE learning_tutor_sessions SET archived = ?, updated_at = ? WHERE goal_id = ? AND conversation_id = ?').run(archived ? 1 : 0, new Date().toISOString(), goalId, conversationId)
      if (archived && this.getGoal(goalId).conversation_id === conversationId) {
        const next = this.listSessions(goalId).find(item => !item.archived)
        if (next) this.switchSession(goalId, next.conversation_id)
        else this.createSession(goalId)
      }
    })()
    return this.getSession(goalId, conversationId)
  }

  listNodes(goalId) { return this.db.prepare('SELECT * FROM learning_nodes WHERE goal_id = ? ORDER BY sort_order, created_at').all(goalId).map(parseNode) }
  getNode(nodeId) { return parseNode(this.db.prepare('SELECT * FROM learning_nodes WHERE id = ?').get(nodeId)) }
  getConcept(conceptId) {
    const row = this.db.prepare('SELECT * FROM learning_concepts WHERE id = ?').get(text(conceptId, 160))
    return row ? { ...row, aliases: parseJSON(row.aliases_json || '[]') || [] } : null
  }
  listConceptUsages(conceptId) {
    return this.db.prepare(`
      SELECT n.id AS node_id, n.goal_id, n.title AS node_title, n.summary AS node_summary,
        n.status, g.name AS goal_name
      FROM learning_nodes n LEFT JOIN learning_goals g ON g.id = n.goal_id
      WHERE n.concept_id = ? ORDER BY g.name COLLATE NOCASE, n.sort_order, n.created_at
    `).all(text(conceptId, 160))
  }
  listConceptSources(conceptId) {
    return this.db.prepare(`SELECT s.*, d.relative_path AS document_path, d.status AS document_status
      FROM learning_concept_sources s LEFT JOIN learning_documents d ON d.id = s.document_id
      WHERE s.concept_id = ? ORDER BY s.created_at DESC, s.rowid DESC`)
      .all(text(conceptId, 160))
      .map(row => ({ ...row, source_ref: parseJSON(row.source_ref_json || '{}') || {}, anchor: parseJSON(row.anchor_json || '{}') || {} }))
  }
  listConceptSourcesForGoal(goalId) {
    return this.db.prepare(`SELECT s.*, d.relative_path AS document_path, d.status AS document_status,
        g.name AS source_goal_name, n.title AS source_node_title
      FROM learning_concept_sources s
      JOIN (SELECT DISTINCT concept_id FROM learning_nodes WHERE goal_id = ? AND concept_id <> '') used
        ON used.concept_id = s.concept_id
      LEFT JOIN learning_documents d ON d.id = s.document_id
      LEFT JOIN learning_goals g ON g.id = s.goal_id
      LEFT JOIN learning_nodes n ON n.id = s.node_id
      WHERE s.source_type <> 'legacy'
      ORDER BY s.concept_id, s.created_at DESC, s.rowid DESC`)
      .all(text(goalId, 160))
      .map(row => ({ ...row, source_ref: parseJSON(row.source_ref_json || '{}') || {}, anchor: parseJSON(row.anchor_json || '{}') || {} }))
  }
  getDocument(documentId) {
    return this.db.prepare('SELECT * FROM learning_documents WHERE id = ?').get(text(documentId, 160)) || null
  }
  listLearningDocuments() {
    return this.db.prepare('SELECT * FROM learning_documents ORDER BY created_at, id').all()
  }
  getPrimaryDocument(goalId, nodeId) {
    return this.db.prepare(`SELECT d.*, u.goal_id AS use_goal_id, u.node_id AS use_node_id
      FROM learning_document_uses u JOIN learning_documents d ON d.id = u.document_id
      WHERE u.goal_id = ? AND u.node_id = ? AND u.use_type = 'primary_lecture'`).get(goalId, nodeId) || null
  }
  listDocumentsForGoal(goalId) {
    return this.db.prepare(`SELECT d.*, u.node_id, u.use_type, n.title AS node_title,
      (SELECT COUNT(*) FROM learning_document_uses all_uses WHERE all_uses.document_id = d.id) AS usage_count
      FROM learning_document_uses u JOIN learning_documents d ON d.id = u.document_id
      LEFT JOIN learning_nodes n ON n.id = u.node_id
      WHERE u.goal_id = ? ORDER BY d.updated_at DESC, d.id`).all(goalId)
  }
  listDocumentUsages(documentId) {
    return this.db.prepare(`SELECT u.goal_id, u.node_id, u.use_type, g.name AS goal_name, n.title AS node_title
      FROM learning_document_uses u LEFT JOIN learning_goals g ON g.id = u.goal_id
      LEFT JOIN learning_nodes n ON n.id = u.node_id
      WHERE u.document_id = ? ORDER BY g.name COLLATE NOCASE, n.sort_order`).all(text(documentId, 160))
  }
  countDocumentUsages(documentId) {
    return Number(this.db.prepare('SELECT COUNT(*) AS count FROM learning_document_uses WHERE document_id = ?').get(text(documentId, 160))?.count || 0)
  }
  registerLearningDocument(data = {}) {
    const documentId = text(data.id, 160) || id('ldoc')
    const goalId = text(data.goalId, 160), nodeId = text(data.nodeId, 160)
    this._assertNode(goalId, nodeId)
    const relativePath = text(data.relativePath, 500).replace(/\\/g, '/')
    if (!/^(?:docs\/learning-space|learning-space)\//.test(relativePath) || relativePath.split('/').some(segment => !segment || segment === '.' || segment === '..')) {
      throw new Error('学习文档相对路径无效')
    }
    const existingPath = this.db.prepare('SELECT * FROM learning_documents WHERE relative_path = ?').get(relativePath)
    if (existingPath && existingPath.id !== documentId) throw new Error('学习文档路径已被其他身份占用')
    const current = this.getPrimaryDocument(goalId, nodeId)
    if (current && current.id !== documentId) throw new Error('当前节点已关联另一份正式讲义')
    const created = this.db.transaction(() => {
      this.db.prepare(`INSERT OR IGNORE INTO learning_documents
        (id,created_goal_id,created_node_id,relative_path,content_hash,status)
        VALUES (?,?,?,?,?,'available')`).run(documentId, goalId, nodeId, relativePath, text(data.contentHash, 128))
      const saved = this.getDocument(documentId)
      if (!saved || saved.relative_path !== relativePath) throw new Error('学习文档索引身份冲突')
      this.db.prepare(`INSERT OR IGNORE INTO learning_document_uses (id,document_id,goal_id,node_id,use_type)
        VALUES (?,?,?,?,'primary_lecture')`).run(id('ldocuse'), documentId, goalId, nodeId)
      this.db.prepare("UPDATE learning_nodes SET lecture = '', updated_at = ? WHERE id = ? AND goal_id = ?")
        .run(new Date().toISOString(), nodeId, goalId)
    })
    created()
    return this.getPrimaryDocument(goalId, nodeId)
  }
  linkLearningDocument(goalId, nodeId, documentId, { useType = 'primary_lecture' } = {}) {
    this._assertNode(goalId, nodeId)
    const document = this.getDocument(documentId)
    if (!document) throw new Error('学习文档不存在')
    if (!['primary_lecture', 'supplement'].includes(useType)) throw new Error('学习文档用途无效')
    const link = this.db.transaction(() => {
      if (useType === 'primary_lecture') this.db.prepare("DELETE FROM learning_document_uses WHERE goal_id = ? AND node_id = ? AND use_type = 'primary_lecture'").run(goalId, nodeId)
      this.db.prepare(`INSERT INTO learning_document_uses (id,document_id,goal_id,node_id,use_type)
        VALUES (?,?,?,?,?)`).run(id('ldocuse'), documentId, goalId, nodeId, useType)
      if (useType === 'primary_lecture') this.db.prepare("UPDATE learning_nodes SET lecture = '', updated_at = ? WHERE id = ? AND goal_id = ?").run(new Date().toISOString(), nodeId, goalId)
    })
    link()
    return this.getPrimaryDocument(goalId, nodeId)
  }
  updateLearningDocument(documentId, { contentHash, status = 'available' } = {}) {
    const current = this.getDocument(documentId)
    if (!current) throw new Error('学习文档不存在')
    this.db.prepare(`UPDATE learning_documents SET content_hash = ?, status = ?, revision_count = revision_count + 1,
      updated_at = ? WHERE id = ?`).run(text(contentHash, 128), ['available','missing'].includes(status) ? status : 'available', new Date().toISOString(), documentId)
    return this.getDocument(documentId)
  }
  updateLearningDocumentPath(documentId, relativePath) {
    const current = this.getDocument(documentId)
    if (!current) throw new Error('学习文档不存在')
    const normalized = text(relativePath, 500).replace(/\\/g, '/')
    if (!/^learning-space\//.test(normalized) || normalized.split('/').some(segment => !segment || segment === '.' || segment === '..')) {
      throw new Error('学习文档相对路径无效')
    }
    const existing = this.db.prepare('SELECT * FROM learning_documents WHERE relative_path = ?').get(normalized)
    if (existing && existing.id !== current.id) throw new Error('学习文档路径已被其他身份占用')
    if (current.relative_path === normalized) return current
    const result = this.db.prepare(`UPDATE learning_documents SET relative_path = ?, revision_count = revision_count + 1,
      updated_at = ? WHERE id = ? AND relative_path = ?`)
      .run(normalized, new Date().toISOString(), current.id, current.relative_path)
    if (result.changes !== 1 && this.getDocument(current.id)?.relative_path !== normalized) {
      throw new Error('学习文档路径已变化，请重试迁移')
    }
    return this.getDocument(current.id)
  }
  rollbackCreatedNodes(goalId, nodeIds = []) {
    const ids = [...new Set((Array.isArray(nodeIds) ? nodeIds : []).map(value => text(value, 160)).filter(Boolean))]
    const rollback = this.db.transaction(() => {
      const concepts = ids.map(nodeId => this.db.prepare('SELECT concept_id FROM learning_nodes WHERE id = ? AND goal_id = ?').get(nodeId, goalId)?.concept_id).filter(Boolean)
      for (const nodeId of ids) this.db.prepare('DELETE FROM learning_nodes WHERE id = ? AND goal_id = ?').run(nodeId, goalId)
      for (const nodeId of ids) this.db.prepare('DELETE FROM learning_concept_sources WHERE goal_id = ? AND node_id = ? AND source_type <> \'legacy\'').run(goalId, nodeId)
      const remove = this.db.prepare(`DELETE FROM learning_concepts WHERE id = ?
        AND NOT EXISTS (SELECT 1 FROM learning_nodes WHERE concept_id = learning_concepts.id)
        AND NOT EXISTS (SELECT 1 FROM learning_concept_sources WHERE concept_id = learning_concepts.id)`)
      for (const conceptId of concepts) remove.run(conceptId)
    })
    rollback()
  }
  setLearningDocumentStatus(documentId, status) {
    if (!['available','missing'].includes(status)) throw new Error('学习文档状态无效')
    this.db.prepare('UPDATE learning_documents SET status = ?, updated_at = ? WHERE id = ?').run(status, new Date().toISOString(), documentId)
    return this.getDocument(documentId)
  }
  searchConcepts(goalId, query = '', limit = 20) {
    if (!this.getGoal(goalId)) throw new Error('学习目标不存在')
    const needle = text(query, 240).normalize('NFKC')
    const match = `%${needle}%`
    const rows = this.db.prepare(`
      SELECT c.* FROM learning_concepts c
      WHERE (? = '' OR c.title LIKE ? COLLATE NOCASE OR c.summary LIKE ? COLLATE NOCASE
        OR c.domain LIKE ? COLLATE NOCASE OR c.aliases_json LIKE ? COLLATE NOCASE)
      ORDER BY CASE WHEN c.title = ? COLLATE NOCASE THEN 0 ELSE 1 END,
        c.updated_at DESC, c.created_at DESC
      LIMIT ?
    `).all(needle, match, match, match, match, needle, Math.max(1, Math.min(50, Math.trunc(Number(limit) || 20))))
    return rows.map(row => {
      const concept = { ...row, aliases: parseJSON(row.aliases_json || '[]') || [] }
      const usages = this.listConceptUsages(row.id)
      return {
        ...concept,
        usages,
        sources: this.listConceptSources(row.id),
        currentNodeId: usages.find(usage => usage.goal_id === goalId)?.node_id || '',
      }
    })
  }
  findNodeByConcept(goalId, conceptId) {
    return parseNode(this.db.prepare('SELECT * FROM learning_nodes WHERE goal_id = ? AND concept_id = ?').get(goalId, conceptId))
  }
  _createConcept(data = {}) {
    const conceptId = text(data.conceptId || data.concept_id, 160) || id('concept')
    const title = text(data.title, 160)
    if (!title) throw new Error('概念名称不能为空')
    const aliases = Array.isArray(data.aliases) ? [...new Set(data.aliases.map(value => text(value, 160)).filter(Boolean))].slice(0, 20) : []
    this.db.prepare(`INSERT INTO learning_concepts (id,title,summary,domain,aliases_json) VALUES (?,?,?,?,?)`)
      .run(conceptId, title, text(data.summary, 800), text(data.domain, 120), stringifyJSON(aliases))
    return this.getConcept(conceptId)
  }
  _recordConceptSource(conceptId, goalId, nodeId, data = {}) {
    const sourceType = CONCEPT_SOURCE_TYPES.has(data.sourceType) ? data.sourceType : 'manual'
    const sourceRef = data.sourceRef && typeof data.sourceRef === 'object' && !Array.isArray(data.sourceRef) ? data.sourceRef : {}
    const anchor = data.anchor && typeof data.anchor === 'object' && !Array.isArray(data.anchor) ? data.anchor : {}
    this.db.prepare(`INSERT INTO learning_concept_sources
      (id,concept_id,source_type,goal_id,node_id,document_id,source_ref_json,anchor_json)
      VALUES (?,?,?,?,?,?,?,?)`).run(
      id('source'), conceptId, sourceType, goalId, nodeId,
      text(data.documentId, 160), stringifyJSON(sourceRef), stringifyJSON(anchor),
    )
  }
  _resolveConcept(goalId, node, sourceType) {
    const conceptId = text(node.conceptId || node.concept_id, 160)
    const explicitlyNew = node.createNewConcept === true || node.create_new_concept === true
    if (conceptId && explicitlyNew) throw new Error('概念不能同时选择复用和新建')
    if (conceptId) {
      const concept = this.getConcept(conceptId)
      if (!concept) throw new Error('所选概念不存在，请重新检索')
      return { concept, created: false, sourceType: sourceType === 'legacy' ? 'legacy' : 'concept_reuse' }
    }
    if (!explicitlyNew) {
      const candidates = this.searchConcepts(goalId, node.title, 12)
      if (candidates.length) throw new Error(`已找到相似概念，请选择复用或明确新建概念：${candidates.map(item => `${item.title}（${item.id}）`).join('、')}`)
    }
    return { concept: this._createConcept({ title: node.title, summary: node.summary }), created: true, sourceType }
  }
  _assertConceptSourceNode(goalId, sourceNodeId) {
    if (!sourceNodeId) return
    this._assertNode(goalId, sourceNodeId)
  }
  _insertOrReuseNode(goalId, node, sortOrder, sourceType = 'manual') {
    const title = text(node.title, 160)
    if (!title) throw new Error('节点标题不能为空')
    const summary = text(node.summary, 800)
    const sourceNodeId = text(node.source_node_id || node.sourceNodeId, 160)
    this._assertConceptSourceNode(goalId, sourceNodeId)
    const resolution = this._resolveConcept(goalId, { ...node, title, summary }, sourceType)
    let existing = this.findNodeByConcept(goalId, resolution.concept.id)
    const nodeWasCreated = !existing
    if (!existing) {
      const nodeId = text(node.id, 160) || id('node')
      this.db.prepare(`INSERT INTO learning_nodes
        (id,goal_id,concept_id,title,summary,lecture,status,sort_order,is_branch)
        VALUES (?,?,?,?,?,?,?,?,?)`).run(
        nodeId, goalId, resolution.concept.id, title, summary, '',
        ['not_started','in_progress','completed'].includes(node.status) ? node.status : 'not_started',
        sortOrder, node.is_branch || sourceNodeId ? 1 : 0,
      )
      existing = this.getNode(nodeId)
    }
    this._recordConceptSource(resolution.concept.id, goalId, existing.id, {
      sourceType: sourceNodeId && sourceType === 'manual' ? 'document_selection' : sourceType,
      sourceRef: { ...(node.sourceRef && typeof node.sourceRef === 'object' ? node.sourceRef : {}), ...(sourceNodeId ? { sourceNodeId } : {}) },
      anchor: node.sourceAnchor || node.anchor || {},
      documentId: node.documentId || '',
    })
    const dependencyNodeId = text(node.parent_node_id || node.dependsOnNodeId, 160)
    if (dependencyNodeId) this._addEdgeInTransaction(goalId, dependencyNodeId, existing.id)
    return { node: this.getNode(existing.id), concept: resolution.concept, conceptCreated: resolution.created, nodeCreated: nodeWasCreated,
      lectureContent: String(node.lecture ?? '').slice(0, 20000) }
  }
  createNode(goalId, data = {}) {
    if (!this.getGoal(goalId)) throw new Error('学习目标不存在')
    const max = this.db.prepare('SELECT COALESCE(MAX(sort_order), -1) n FROM learning_nodes WHERE goal_id = ?').get(goalId).n
    let result
    this.db.transaction(() => {
      result = this._insertOrReuseNode(goalId, { ...data, title: text(data.title, '未命名节点') },
        Number.isFinite(Number(data.sort_order)) ? Number(data.sort_order) : max + 1, data.sourceType || 'manual')
    })()
    return { ...result.node, lectureContent: result.lectureContent, conceptAction: result.conceptCreated ? 'created' : 'reused', nodeAction: result.nodeCreated ? 'created' : 'reused', concept: result.concept }
  }
  savePathDraft(goalId, nodes = []) {
    if (!this.getGoal(goalId)) throw new Error('学习目标不存在')
    if (!Array.isArray(nodes) || nodes.length < 1 || nodes.length > 20) throw new Error('学习路径节点数量无效')
    const normalized = nodes.map((node, index) => {
      const title = text(node?.title, 160)
      if (!title) throw new Error(`第 ${index + 1} 个节点缺少标题`)
      const dependsOn = Array.isArray(node.dependsOn) ? [...new Set(node.dependsOn)] : []
      if (dependsOn.some(parent => !Number.isInteger(parent) || parent < 0 || parent >= index)) throw new Error('学习路径依赖关系无效')
      return { ...node, id: id('node'), title, summary: text(node.summary, 800), lecture: String(node.lecture ?? '').slice(0, 20000), dependsOn }
    })
    const base = Number(this.db.prepare('SELECT COALESCE(MAX(sort_order), -1) n FROM learning_nodes WHERE goal_id = ?').get(goalId).n)
    let saved = []
    const save = this.db.transaction(() => {
      saved = normalized.map((node, index) => this._insertOrReuseNode(goalId, node, base + index + 1, 'path'))
      normalized.forEach((node, index) => {
        for (const parentIndex of node.dependsOn) this._addEdgeInTransaction(goalId, saved[parentIndex].node.id, saved[index].node.id)
        for (const parentId of node.dependsOnNodeIds || []) this._addEdgeInTransaction(goalId, parentId, saved[index].node.id)
      })
    })
    save()
    return saved.map(result => ({ ...result.node, lectureContent: result.lectureContent, conceptAction: result.conceptCreated ? 'created' : 'reused', nodeAction: result.nodeCreated ? 'created' : 'reused', concept: result.concept }))
  }
  updateNode(nodeId, data = {}) {
    const patch = Object.fromEntries(Object.entries(data).filter(([key]) => ['title','summary','status','sort_order','is_branch'].includes(key)))
    if (patch.title !== undefined && !text(patch.title, 160)) throw new Error('节点标题不能为空')
    if (patch.is_branch !== undefined) patch.is_branch = patch.is_branch ? 1 : 0
    patch.updated_at = new Date().toISOString()
    if (patch.status && !['not_started','in_progress','completed'].includes(patch.status)) throw new Error('节点状态无效')
    dynamicUpdate(this.db, 'learning_nodes', nodeId, patch)
    return this.getNode(nodeId)
  }
  deleteNode(goalId, nodeId) {
    const node = this.getNode(nodeId)
    if (!node || node.goal_id !== goalId) throw new Error('节点不属于当前目标')
    this.db.prepare('DELETE FROM learning_nodes WHERE id = ? AND goal_id = ?').run(nodeId, goalId)
    return { success: true }
  }
  reorderNodes(goalId, orderedIds = []) {
    const nodes = this.listNodes(goalId); const known = new Set(nodes.map(n => n.id))
    if (orderedIds.length !== nodes.length || orderedIds.some(n => !known.has(n)) || new Set(orderedIds).size !== orderedIds.length) throw new Error('节点排序参数无效')
    const update = this.db.prepare('UPDATE learning_nodes SET sort_order = ?, updated_at = ? WHERE id = ? AND goal_id = ?')
    const now = new Date().toISOString(); const tx = this.db.transaction(() => orderedIds.forEach((nodeId, i) => update.run(i, now, nodeId, goalId))); tx(); return this.listNodes(goalId)
  }
  listEdges(goalId) { return this.db.prepare('SELECT goal_id, from_node_id, to_node_id FROM learning_edges WHERE goal_id = ? ORDER BY created_at').all(goalId) }
  _assertNode(goalId, nodeId) { const node = this.getNode(nodeId); if (!node || node.goal_id !== goalId) throw new Error('节点不属于当前目标'); return node }
  _wouldCycle(goalId, fromId, toId) {
    const edges = this.listEdges(goalId); const next = new Map(); for (const e of edges) (next.get(e.from_node_id) || next.set(e.from_node_id, []).get(e.from_node_id)).push(e.to_node_id)
    const seen = new Set([toId]); const stack = [toId]; while (stack.length) { const n = stack.pop(); for (const child of next.get(n) || []) { if (child === fromId) return true; if (!seen.has(child)) { seen.add(child); stack.push(child) } } } return false
  }
  _addEdgeInTransaction(goalId, fromNodeId, toNodeId) {
    this._assertNode(goalId, fromNodeId)
    this._assertNode(goalId, toNodeId)
    if (fromNodeId === toNodeId) throw new Error('不能连接节点自身')
    if (this.db.prepare('SELECT 1 FROM learning_edges WHERE goal_id = ? AND from_node_id = ? AND to_node_id = ?').get(goalId, fromNodeId, toNodeId)) return
    if (this._wouldCycle(goalId, fromNodeId, toNodeId)) throw new Error('该关系会形成学习路径环，操作已拒绝')
    this.db.prepare('INSERT INTO learning_edges (goal_id,from_node_id,to_node_id) VALUES (?,?,?)').run(goalId, fromNodeId, toNodeId)
  }
  addEdge(goalId, fromNodeId, toNodeId) { this.db.transaction(() => this._addEdgeInTransaction(goalId, fromNodeId, toNodeId))(); return this.listEdges(goalId) }
  removeEdge(goalId, fromNodeId, toNodeId) { this.db.prepare('DELETE FROM learning_edges WHERE goal_id = ? AND from_node_id = ? AND to_node_id = ?').run(goalId, fromNodeId, toNodeId); return this.listEdges(goalId) }

  listNotes(nodeId) { this._assertNode(this.getNode(nodeId)?.goal_id, nodeId); return this.db.prepare('SELECT * FROM learning_node_notes WHERE node_id = ? ORDER BY updated_at DESC').all(nodeId) }
  upsertNote(goalId, nodeId, data = {}) {
    this._assertNode(goalId, nodeId)
    const noteId = text(data.id) || id('note')
    const existing = this.db.prepare('SELECT id,node_id FROM learning_node_notes WHERE id = ?').get(noteId)
    if (existing && existing.node_id !== nodeId) throw new Error('笔记不属于当前节点')
    const linkedId = text(data.note_id)
    const title = text(data.title), content = linkedId ? '' : String(data.content ?? '')
    if (existing) dynamicUpdate(this.db, 'learning_node_notes', noteId, { note_id: linkedId, title, content, updated_at: new Date().toISOString() })
    else this.db.prepare('INSERT INTO learning_node_notes (id,node_id,note_id,title,content) VALUES (?,?,?,?,?)').run(noteId, nodeId, linkedId, title, content)
    return this.db.prepare('SELECT * FROM learning_node_notes WHERE id = ?').get(noteId)
  }

  createQuiz(goalId, nodeId, questions = []) {
    this._assertNode(goalId, nodeId)
    if (!Array.isArray(questions) || questions.length < 1 || questions.length > 20) throw new Error('小测题目数量无效')
    for (const [index, question] of questions.entries()) {
      const type = String(question?.type || '').toLowerCase()
      if (!question || !['single', 'bool'].includes(type) || !text(question.q, 2000)) throw new Error(`第 ${index + 1} 题格式无效`)
      if (type === 'single') {
        if (!Array.isArray(question.options) || question.options.length < 2 || question.options.length > 8) throw new Error(`第 ${index + 1} 题选项无效`)
        const valid = new Set(question.options.map((item, i) => String(item).trim().match(/^([A-Za-z])[\.、]/)?.[1]?.toUpperCase() || String.fromCharCode(65 + i)))
        if (!valid.has(text(question.answer, 4).toUpperCase())) throw new Error(`第 ${index + 1} 题答案无效`)
      } else if (!['true', 'false'].includes(String(question.answer).toLowerCase())) throw new Error(`第 ${index + 1} 题判断答案无效`)
    }
    const quizId = id('quiz')
    this.db.prepare('INSERT INTO learning_quizzes (id,goal_id,node_id,questions_json) VALUES (?,?,?,?)').run(quizId, goalId, nodeId, stringifyJSON(questions))
    return this.getQuiz(quizId)
  }
  getQuiz(quizId) { const r=this.db.prepare('SELECT * FROM learning_quizzes WHERE id = ?').get(quizId); return r ? { ...r, questions: parseJSON(r.questions_json) || [] } : null }
  listAttempts(goalId,nodeId) { return this.db.prepare('SELECT * FROM learning_quiz_attempts WHERE goal_id = ? AND node_id = ? ORDER BY created_at DESC, rowid DESC').all(goalId,nodeId).map(r=>({...r,answers:parseJSON(r.answers_json)||{}})) }
  listReviewItems(goalId, { status = '' } = {}) {
    const rows = status ? this.db.prepare('SELECT * FROM learning_review_items WHERE goal_id = ? AND status = ? ORDER BY updated_at DESC, rowid DESC').all(goalId, status) : this.db.prepare("SELECT * FROM learning_review_items WHERE goal_id = ? ORDER BY status = 'pending' DESC, updated_at DESC, rowid DESC").all(goalId)
    return rows.map(row => {
      const quiz = this.getQuiz(row.quiz_id)
      const question = quiz?.questions?.[row.question_index] || null
      const attempt = row.last_attempt_id ? this.db.prepare('SELECT * FROM learning_quiz_attempts WHERE id = ?').get(row.last_attempt_id) : null
      return { ...row, question, answers: parseJSON(attempt?.answers_json || '{}') || {}, lastAttempt: attempt ? { id: attempt.id, score: attempt.score, created_at: attempt.created_at } : null }
    }).filter(row => row.question)
  }
  updateReviewItem(goalId, itemId, { status, uncertain } = {}) {
    const row = this.db.prepare('SELECT * FROM learning_review_items WHERE id = ? AND goal_id = ?').get(itemId, goalId)
    if (!row) throw new Error('复习题目不存在')
    const nextStatus = status === undefined ? row.status : (status === 'pending' ? 'pending' : status === 'cleared' ? 'cleared' : '')
    if (!nextStatus) throw new Error('复习状态无效')
    const nextUncertain = uncertain === undefined ? Number(row.uncertain) : uncertain ? 1 : 0
    const finalStatus = nextUncertain ? 'pending' : nextStatus
    this.db.prepare('UPDATE learning_review_items SET status = ?, uncertain = ?, updated_at = ? WHERE id = ? AND goal_id = ?').run(finalStatus, nextUncertain, new Date().toISOString(), itemId, goalId)
    return this.db.prepare('SELECT * FROM learning_review_items WHERE id = ?').get(itemId)
  }
  confirmReviewList(goalId, scopeText, nodeIds) {
    if (this.getGoal(goalId)?.learning_mode !== 'review') throw new Error('仅复习模式的目标可确认复习范围，请新建复习目标。')
    const normalized = [...new Set((Array.isArray(nodeIds) ? nodeIds : []).map(value => String(value || '')).filter(Boolean))]
    if (!normalized.length) throw new Error('复习范围至少选择一个知识点')
    for (const nodeId of normalized) this._assertNode(goalId, nodeId)
    const listId = id('reviewlist')
    this.db.prepare('INSERT INTO learning_review_lists (id,goal_id,scope_text,items_json) VALUES (?,?,?,?)').run(listId, goalId, text(scopeText).slice(0, 2000), stringifyJSON(normalized))
    return this.getReviewList(goalId)
  }
  getReviewList(goalId) {
    const row = this.db.prepare('SELECT * FROM learning_review_lists WHERE goal_id = ? ORDER BY confirmed_at DESC, rowid DESC LIMIT 1').get(goalId)
    return row ? { ...row, nodeIds: parseJSON(row.items_json) || [] } : null
  }
  createAttachment(data = {}) {
    this.db.prepare('INSERT INTO learning_attachments (id,goal_id,conversation_id,message_id,name,mime_type,size_bytes) VALUES (?,?,?,?,?,?,?)').run(data.id, data.goalId, data.conversationId, data.messageId, text(data.name, 400) || '图片', data.mimeType, data.sizeBytes)
    return this.getAttachment(data.goalId, data.id)
  }
  getAttachment(goalId, attachmentId) { return this.db.prepare('SELECT * FROM learning_attachments WHERE goal_id = ? AND id = ?').get(goalId, attachmentId) || null }
  listAttachments(messageId) { return this.db.prepare('SELECT * FROM learning_attachments WHERE message_id = ? ORDER BY rowid').all(messageId) }
  submitQuiz(input = {}) {
    const quiz = this.getQuiz(input.quizId)
    if (!quiz || quiz.goal_id !== input.goalId || quiz.node_id !== input.nodeId) throw new Error('测验不属于当前目标或节点')
    const questions = quiz.questions
    const answers = input.answers && typeof input.answers === 'object' ? input.answers : {}
    let correct = 0
    const results = questions.map((question, index) => {
      const given = String(answers[index] ?? '')
      const expected = String(question.answer ?? '')
      const matches = String(question.type).toLowerCase() === 'bool' ? given.toLowerCase() === expected.toLowerCase() : given.toUpperCase() === expected.toUpperCase()
      if (matches) correct++
      return { index, given, correct: matches }
    })
    const attemptId = id('attempt')
    const score = questions.length ? Math.round(correct / questions.length * 100) : 0
    const record = this.db.transaction(() => {
      this.db.prepare('INSERT INTO learning_quiz_attempts (id,quiz_id,goal_id,node_id,answers_json,score,total,feedback,conversation_id) VALUES (?,?,?,?,?,?,?,?,?)').run(attemptId, quiz.id, input.goalId, input.nodeId, stringifyJSON(answers), score, questions.length, text(input.feedback), text(input.conversationId))
      const upsert = this.db.prepare(`INSERT INTO learning_review_items (id,goal_id,node_id,quiz_id,question_index,status,uncertain,last_attempt_id,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(quiz_id,question_index) DO UPDATE SET status=excluded.status, uncertain=CASE WHEN learning_review_items.uncertain=1 THEN 1 ELSE excluded.uncertain END, last_attempt_id=excluded.last_attempt_id, updated_at=excluded.updated_at`)
      for (const result of results) {
        const reviewStatus = result.correct ? 'cleared' : 'pending'
        const existing = this.db.prepare('SELECT id,uncertain FROM learning_review_items WHERE quiz_id = ? AND question_index = ?').get(quiz.id, result.index)
        upsert.run(existing?.id || id('review'), input.goalId, input.nodeId, quiz.id, result.index, reviewStatus, Number(existing?.uncertain || 0), attemptId, new Date().toISOString())
      }
      this.recordEvidence(input.goalId, input.nodeId, 'quiz_attempt', 'user', { attemptId, score, total: questions.length }, input.conversationId)
    })
    record()
    return { id: attemptId, quizId: quiz.id, goalId: input.goalId, nodeId: input.nodeId, score, total: questions.length, correct, answers, results }
  }
  recordEvidence(goalId,nodeId,kind,source,detail,conversationId='') { if (!this.getGoal(goalId)) throw new Error('学习目标不存在'); if (nodeId) this._assertNode(goalId,nodeId); const evidenceId=id('evidence'); this.db.prepare('INSERT INTO learning_evidence (id,goal_id,node_id,kind,source,detail_json,conversation_id) VALUES (?,?,?,?,?,?,?)').run(evidenceId,goalId,nodeId||null,text(kind),text(source),stringifyJSON(detail||{}),text(conversationId)); return this.getEvidence(evidenceId) }
  getEvidence(id) { const r=this.db.prepare('SELECT * FROM learning_evidence WHERE id = ?').get(id); return r ? {...r,detail:parseJSON(r.detail_json)||{}} : null }
  listEvidence(goalId) { return this.db.prepare('SELECT * FROM learning_evidence WHERE goal_id = ? ORDER BY created_at DESC').all(goalId).map(r=>({...r,detail:parseJSON(r.detail_json)||{}})) }
}
