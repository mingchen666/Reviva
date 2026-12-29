import { absorbPreparationText, fallbackPreparationQuestions, initialPreparation, normalizePreparationDraft, preparationAction, preparationVersion, validatePreparationProposal } from '../utils/learningPreparation.js'
import { assertLearningModeUnchanged } from '../utils/learningGoalMode.js'
import { createConceptDemo } from './learningConceptDemo.js'

// In-memory backend for the learning-space page's explicit example mode.
// It never receives a native IPC client, model credentials, or persistence API.
export function createLearningSpaceDemo({ delayScale = 1 } = {}) {
  const clone = value => JSON.parse(JSON.stringify(value))
  let disposed = false
  const activeChats = new Map()
  const activePaths = new Map()
  const pathListeners = new Set()
  const preparations = new Map()
  const ensureActive = () => { if (disposed) throw Error('示例模式已结束。') }
  const delay = async ms => {
    if (delayScale > 0) await new Promise(resolve => setTimeout(resolve, ms * delayScale))
    ensureActive()
  }
  let serial = 0
  const id = prefix => `${prefix}-demo-${++serial}`
  const today = () => new Date().toISOString()
  const lecture = String.raw`## 从移动理解向量

把向量想象成一次**有方向、有长度的移动**。向右走两步，再向上走一步，就对应一个向量。

向量不依赖起点。只要方向和长度相同，它们就表示同一个向量。

### 两个基本操作

- **数乘**：改变移动的长度；负数会反转方向。
- **相加**：把第二次移动接在第一次移动的终点。

给定向量 $u$ 与 $v$，$a \cdot u + b \cdot v$ 就是它们的线性组合。

### 用一个例子串起来

取 $u=(1,0)$、$v=(0,1)$，那么 $2u+3v=(2,3)$：先向右走两步，再向上走三步。

$$2u+3v=(2,3)$$

| 操作 | 几何含义 | 例子 |
| --- | --- | --- |
| $2u$ | 把长度变为两倍 | $(1,0)$ 变为 $(2,0)$ |
| $-u$ | 长度相同，方向相反 | 向右变为向左 |
| $u+v$ | 连续进行两次移动 | 先向右，再向上 |

### 线性组合的组成

${'```'}mermaid
flowchart LR
  u[向量 u] -->|数乘 a| au[a·u]
  v[向量 v] -->|数乘 b| bv[b·v]
  au --> sum[相加]
  bv --> sum
  sum --> result[线性组合 a·u + b·v]
${'```'}

### 线性组合思维导图

${'```'}mermaid
mindmap
  root((线性组合))
    基本运算
      向量数乘
      向量相加
    几何理解
      缩放长度
      改变方向
      连续移动
    计算结果
      按坐标分别计算
${'```'}

### 用代码计算一个例子

下面这段 Python 代码计算 $2u+3v$：

${'```'}python
u = (1, 0)
v = (0, 1)
a, b = 2, 3

result = (
    a * u[0] + b * v[0],
    a * u[1] + b * v[1],
)
print(result)  # (2, 3)
${'```'}

> 想一想：如果两个向量始终平行，只改变它们的系数，能到达整个平面吗？

你可以选中“线性组合”等词，体验拓展节点和请导师解释。`
  const matrixLecture = String.raw`## 把矩阵看成一次空间变换

一个二维矩阵告诉我们：**原来的两个基向量，分别会被送到哪里**。

设变换把 $(1,0)$ 变成 $(2,0)$，把 $(0,1)$ 变成 $(1,1)$。这两个结果就是矩阵的两列：

$$
A=\begin{pmatrix}2&1\\0&1\end{pmatrix}
$$

### 为什么只看两个基向量就够了？

任意向量都能写为两个基向量的线性组合。线性变换保持相加与数乘，所以只要知道基向量的去向，就能知道其他向量的去向。

例如，$(2,3)$ 在变换后成为 $2(2,0)+3(1,1)=(7,3)$。

> 试着用自己的话解释：矩阵的“列”为什么可以看作新坐标轴的方向？`
  const nodes = [
    { id: 'vector', goal_id: 'algebra', title: '向量与线性组合', summary: '从几何直觉出发，理解相加、数乘和线性组合。', lecture, status: 'completed', is_branch: 0 },
    { id: 'matrix', goal_id: 'algebra', title: '矩阵与线性变换', summary: '看懂矩阵的每一列如何改变空间。', lecture: matrixLecture, status: 'in_progress', is_branch: 0 },
    { id: 'equation', goal_id: 'algebra', title: '从方程组理解解空间', summary: '把求解方程组转成寻找向量组合。', lecture: '## 方程组也在寻找一种组合\n\n矩阵方程 $Ax=b$ 问的是：怎样组合矩阵 $A$ 的列，才能到达向量 $b$？\n\n如果目标向量不在这些列能到达的范围内，方程组就没有解。\n\n> 先试着画出两列向量，再考虑它们能覆盖哪些位置。', status: 'not_started', is_branch: 0 },
    { id: 'span', goal_id: 'algebra', title: '拓展：张成空间', summary: '一组向量的所有线性组合，究竟能到达哪里？', lecture: '## 张成空间：所有能到达的位置\n\n一组向量的所有线性组合构成它们的**张成空间**。\n\n- 一个非零向量张成一条直线。\n- 两个不平行的二维向量张成整个平面。\n- 两个平行向量仍只能张成一条直线。\n\n> 结合主线中“连续移动”的比喻，解释为什么平行向量无法覆盖整个平面。', status: 'not_started', is_branch: 1 },
  ]
  const messages = [
    { id: 'welcome-user', role: 'user', content: '我会计算矩阵，但还不理解它为什么能表示变换。', agentId: 'builtin-tutor' },
    { id: 'welcome-tutor', role: 'assistant', content: '我们先从**向量是一次移动**开始。\n\n当你能解释数乘和相加，就可以把矩阵的两列理解成两个基向量的新去向。先读左侧讲义，再用一个例子讲给我听。', agentId: 'builtin-tutor' },
    { id: 'example-question', role: 'user', content: '如果两个向量平行，不管怎么组合，是不是都只能在一条直线上移动？', agentId: 'builtin-tutor' },
    { id: 'example-explanation', role: 'assistant', content: '对，你抓住了关键：**平行向量的组合，仍然留在同一条直线上。**\n\n比如 $u=(1,0)$、$v=(2,0)$，它们的任意组合都是：\n\n$$a u+b v=(a+2b,0)$$\n\n第二个坐标总是 0，所以到不了 $(0,1)$。\n\n- 改变系数，只能改变沿直线移动的距离与方向。\n- 想覆盖整个平面，还需要一个不平行的方向。\n\n试着想一想：如果把 $v$ 换成 $(0,1)$，要怎样组合才能到达 $(2,3)$？', agentId: 'builtin-tutor' },
  ]
  const goals = [
    { id: 'algebra', name: '看懂线性代数中的向量与矩阵', description: '能用几何语言解释线性变换，并把矩阵与方程组联系起来。', prior_knowledge: '会解二元一次方程组，会进行简单的矩阵运算。', status: 'active', teaching_mode: 'balanced', default_agent_id: 'builtin-tutor', conversation_id: 'conv-algebra', sources: [{ type: 'note', id: 'source', name: '线性代数学习摘录' }], nodes, edges: [{ from_node_id: 'vector', to_node_id: 'matrix' }, { from_node_id: 'matrix', to_node_id: 'equation' }, { from_node_id: 'vector', to_node_id: 'span' }], evidence: [{ id: 'recall-vector', node_id: 'vector', kind: 'user_recall', detail: { quote: '线性组合就是先分别缩放几个向量，再把它们相加。', state: 'understood' }, created_at: today() }], messages },
    { id: 'sql', name: '用 SQL 回答日常业务问题', description: '能独立查询数据、做分组统计，并解释多表关联的结果。', prior_knowledge: '使用过 Excel，没有数据库经验。', status: 'active', teaching_mode: 'balanced', default_agent_id: 'builtin-tutor', conversation_id: 'conv-sql', sources: [], nodes: [], edges: [], evidence: [], messages: [] },
    { id: 'statistics', name: '理解抽样与统计推断', description: '分清样本与总体，理解估计中的不确定性。', status: 'paused', teaching_mode: 'socratic', default_agent_id: 'socratic', conversation_id: 'conv-statistics', sources: [], nodes: [{ id: 'sampling', goal_id: 'statistics', title: '样本如何代表总体', summary: '从一次问卷调查理解抽样。', lecture: '## 从一小部分推断整体\n\n样本是否有代表性，比单纯增加数量更重要。\n\n想象你在健身房门口调查“每周锻炼几次”，会得到怎样的偏差？', status: 'not_started' }], edges: [], evidence: [], messages: [] },
  ]
  const hashLecture = content => {
    let hash = 2166136261
    for (const character of String(content || '')) hash = Math.imul(hash ^ character.codePointAt(0), 16777619)
    return `demo-${(hash >>> 0).toString(16)}-${String(content || '').length}`
  }
  const ensureDemoDocument = node => {
    if (node?.lecture) node.documentId ||= `demo-document-${node.id}`
    if (node?.documentId) node.lectureHash = hashLecture(node.lecture || '')
    return node
  }
  const documentsFor = goal => goal.nodes.filter(node => node.documentId).map(node => ({
    id: node.documentId, documentId: node.documentId, created_goal_id: goal.id, created_node_id: node.id,
    goal_id: goal.id, node_id: node.id, node_title: node.title, use_type: 'primary_lecture',
    relative_path: '示例模式 · 仅在本次预览中保存', content: String(node.lecture || ''),
    content_hash: node.lectureHash || hashLecture(node.lecture || ''), revision_count: 1,
    status: 'available', usage_count: 1,
  }))
  for (const goal of goals) goal.nodes.forEach(ensureDemoDocument)
  const notes = {
    vector: [{ id: 'note-vector', title: '用移动理解向量', content: '数乘是在改变一次移动的长度；相加是把移动接起来。\n\n我还想弄清：为什么两个平行向量只能到达一条直线上的位置？' }, { id: 'note-question', title: '留给导师的问题', content: '零向量的方向该怎么理解？' }],
    matrix: [{ id: 'note-matrix', title: '矩阵的列就是线索', content: '第一列是 (1,0) 经过变换后的结果，第二列是 (0,1) 的结果。' }],
  }
  const attempts = {}
  const noteFolders = [{ id: 'folder-demo-learning', parent_id: '', name: '学习笔记', path: '学习笔记' }]
  const quizzes = new Map()
  const chunkListeners = new Set()
  const errorListeners = new Set()
  const findGoal = goalId => {
    ensureActive()
    const goal = goals.find(item => item.id === goalId)
    if (!goal) throw Error('模拟目标不存在，请刷新预览。')
    return goal
  }
  const findNode = (goalId, nodeId) => {
    const node = findGoal(goalId).nodes.find(item => item.id === nodeId)
    if (!node) throw Error('模拟知识点不存在。')
    return node
  }
  const checkEdge = (goal, from, to) => {
    if (!goal.nodes.some(node => node.id === from) || !goal.nodes.some(node => node.id === to)) throw Error('请选择当前目标内的知识点。')
    const visited = new Set()
    const reachesSource = current => {
      if (current === from) return true
      if (visited.has(current)) return false
      visited.add(current)
      return goal.edges.filter(edge => edge.from_node_id === current).some(edge => reachesSource(edge.to_node_id))
    }
    if (from === to || reachesSource(to)) throw Error('这条依赖会形成环，请调整前置知识点。')
  }
  const conceptDemo = createConceptDemo({ goals, clone, id, findGoal, findNode, checkEdge })
  const generalPath = goal => {
    const sql = /sql|查询|数据库/i.test(goal.name)
    const algebra = /向量|矩阵|代数/.test(goal.name)
    const titles = sql ? ['从表中选择数据', '筛选与排序', '分组统计', '连接两张表'] : algebra ? ['向量与线性组合', '矩阵与线性变换', '线性方程组', '独立性与基'] : ['明确问题与基本概念', '用例子建立直觉', '把概念用到一个问题', '复述、检查与回顾']
    return titles.map((title, index) => ({ title, summary: ['建立起点，先理解这个知识点在解决什么问题。', '用具体例子解释规则，再比较容易混淆的情况。', '独立完成一个小问题，并解释自己的选择。', '用自己的话串起主线，检查理解中的缺口。'][index], lecture: sql ? [`## 从表中选择数据\n\n把数据库里的表看成一份结构清晰的表格。先用 SELECT 选择你关心的列，再用 FROM 指定表。\n\n\`\`\`sql\nSELECT name, city FROM customers;\n\`\`\`\n\n这条查询回答的是：每位客户叫什么、来自哪里？`, '## 筛选与排序\n\nWHERE 决定保留哪些行，ORDER BY 决定结果的顺序。\n\n先把业务问题翻译成筛选条件，再检查边界情况。', '## 分组统计\n\nGROUP BY 将相同类别的行放在一起，再用 COUNT、SUM 或 AVG 回答每组有多少、总计多少或平均多少。', '## 连接两张表\n\nJOIN 通过共同的键把两张表关联起来。先确认一行代表什么，再检查连接是否意外地重复了数据。'][index] : `## ${title}\n\n这一节围绕“${goal.name}”展开。\n\n先找一个你熟悉的例子，说明这个概念解决了什么问题。接着比较两种情况，最后用自己的话解释结论。\n\n> 这是一份模拟路径草稿，你可以修改标题、讲义和前置关系再保存。`, dependsOn: index ? [index - 1] : [] }))
  }
  const sessionMessages = new Map()
  // 示例图片只保存在本次示例的内存里，结构与主进程一致：消息只带附件元数据，图片内容通过 readAttachment 读取。
  const attachmentData = new Map()
  const prepareSessions = goal => {
    goal.sessions = [{ goal_id: goal.id, conversation_id: goal.conversation_id, title: '学习对话', archived: 0 }]
    sessionMessages.set(goal.conversation_id, goal.messages)
  }
  goals.forEach(prepareSessions)
  const session = (goal, conversationId) => { const value = goal.sessions.find(item => item.conversation_id === conversationId); if (!value) throw Error('导师会话不属于当前学习目标'); return value }
  const activate = (goal, conversationId) => { if (session(goal, conversationId).archived) throw Error('请先恢复已归档的会话'); goal.conversation_id = conversationId; goal.messages = sessionMessages.get(conversationId) }
  const conceptSourcesFor = conceptId => conceptDemo.sourcesFor(conceptId).map(source => {
    const sourceGoal = goals.find(item => item.id === source.goal_id)
    const sourceNode = sourceGoal?.nodes.find(item => item.id === source.node_id)
    const document = source.document_id ? goals.flatMap(documentsFor).find(item => item.id === source.document_id) : null
    return {
      ...source,
      document_path: document?.relative_path || '',
      document_status: source.document_id ? document?.status || 'missing' : '',
      source_goal_name: sourceGoal?.name || '',
      source_node_title: sourceNode?.title || '',
    }
  })
  const publicGoal = goal => {
    const { messages, ...rest } = goal
    return clone({ ...rest, nodes: goal.nodes.map(node => ({ ...node, conceptSources: conceptSourcesFor(node.concept_id) })), documents: documentsFor(goal) })
  }
  const api = {
    list: async () => { ensureActive(); return goals.map(publicGoal) },
    get: async goalId => publicGoal(findGoal(goalId)),
    getMessages: async (goalId, { beforeId = '', limit = 30, conversationId } = {}) => {
      const goal = findGoal(goalId)
      session(goal, conversationId || goal.conversation_id)
      const messages = sessionMessages.get(conversationId || goal.conversation_id)
      const end = beforeId ? messages.findIndex(message => message.id === beforeId) : messages.length
      if (end < 0) throw Error('历史消息位置已失效，请重新加载对话')
      const start = Math.max(0, end - limit)
      return { messages: clone(messages.slice(start, end)), hasMore: start > 0, beforeId: messages[start]?.id || '' }
    },
    createSession: async (goalId, title = '新对话') => {
      const goal = findGoal(goalId), conversationId = id('conversation')
      if (!title.trim()) throw Error('会话名称不能为空')
      goal.sessions.push({ goal_id: goalId, conversation_id: conversationId, title: title.trim(), archived: 0 })
      sessionMessages.set(conversationId, [])
      activate(goal, conversationId)
      return publicGoal(goal)
    },
    switchSession: async (goalId, conversationId) => { const goal = findGoal(goalId); activate(goal, conversationId); return publicGoal(goal) },
    renameSession: async (goalId, conversationId, title) => { const goal = findGoal(goalId); if (!title.trim()) throw Error('会话名称不能为空'); session(goal, conversationId).title = title.trim(); return publicGoal(goal) },
    archiveSession: async (goalId, conversationId, archived) => {
      const goal = findGoal(goalId); session(goal, conversationId).archived = archived ? 1 : 0
      if (archived && goal.conversation_id === conversationId) {
        const next = goal.sessions.find(item => !item.archived)
        if (next) activate(goal, next.conversation_id)
        else return api.createSession(goalId)
      }
      return publicGoal(goal)
    },
    updateUserMessage: async (goalId, messageId, content) => {
      const goal = findGoal(goalId)
      const item = goal.messages.find(message => message.id === messageId)
      if (!item || item.role !== 'user') throw Error('只能编辑当前导师对话中的用户消息。')
      const next = String(content || '').trim()
      if (!next) throw Error('消息内容不能为空。')
      item.content = next
      return clone(item)
    },
    deleteMessage: async (goalId, messageId) => {
      const goal = findGoal(goalId)
      const index = goal.messages.findIndex(message => message.id === messageId)
      if (index < 0) throw Error('消息不存在或已经删除。')
      if (activeChats.size) throw Error('导师正在回复，请等本轮结束后再操作消息')
      const [removed] = goal.messages.splice(index, 1)
      for (const attachment of removed.meta?.attachments || []) attachmentData.delete(attachment.id)
      return { success: true }
    },
    readAttachment: async (goalId, attachmentId) => {
      findGoal(goalId)
      const attachment = attachmentData.get(attachmentId)
      if (!attachment || attachment.goalId !== goalId) throw Error('图片附件不存在或已从当前目标移除。')
      return clone({ id: attachment.id, name: attachment.name, mimeType: attachment.mimeType, sizeBytes: attachment.sizeBytes, dataUrl: attachment.dataUrl })
    },
    readSource: async (goalId, request) => { const goal = findGoal(goalId); if (!(goal.sources || []).some(item => `${item.type === 'document' ? 'doc' : item.type}:${item.id}` === request.sourceKey)) throw Error('资料未关联到当前学习目标'); return { chunks: [{ content: '这是一段示例资料，用于体验来源阅读，不代表真实解析结果。', locator: {}, citation: { label: '示例资料' } }] } },
    listAgents: async () => [{ id: 'builtin-tutor', name: '学习导师' }, { id: 'concept', name: '概念解释器' }, { id: 'socratic', name: '苏格拉底导师' }, { id: 'feynman', name: '费曼学习教练' }],
    listSourceOptions: async () => [{ value: 'note:source', type: 'note', id: 'source', name: '线性代数学习摘录', label: '笔记 · 线性代数学习摘录' }, { value: 'doc:reference', type: 'document', id: 'reference', name: '向量与矩阵入门', label: '文档 · 向量与矩阵入门' }],
    createGoal: async data => {
      await delay(450)
      const goal = { ...clone(data), id: id('goal'), default_agent_id: data.default_agent_id || 'builtin-tutor', conversation_id: id('conversation'), status: 'active', nodes: [], edges: [], evidence: [], messages: [] }
      goals.unshift(goal)
      prepareSessions(goal)
      return publicGoal(goal)
    },
    updateGoal: async (goalId, patch) => { const goal = findGoal(goalId); assertLearningModeUnchanged(goal, patch); Object.assign(goal, clone(patch)); return publicGoal(goal) },
    deleteGoal: async goalId => { const goal = findGoal(goalId); for (const node of goal.nodes) { delete notes[node.id]; delete attempts[node.id] }; goals.splice(goals.indexOf(goal), 1); return { success: true } },
    searchConcepts: async (...args) => conceptDemo.searchConcepts(...args).map(concept => ({ ...concept, sources: conceptSourcesFor(concept.id) })),
    getDocument: async documentId => {
      const record = goals.flatMap(goal => documentsFor(goal)).find(item => item.id === documentId)
      if (!record) throw Error('示例讲义不存在。')
      return clone({ ...record, usages: goals.flatMap(goal => goal.nodes.filter(node => node.documentId === documentId).map(node => ({ goal_id: goal.id, node_id: node.id, goal_name: goal.name, node_title: node.title }))) })
    },
    listDocuments: async goalId => clone(documentsFor(findGoal(goalId))),
    listDocumentAssets: async (goalId, nodeId, documentId) => {
      const node = findNode(goalId, nodeId)
      if (node.documentId !== documentId) throw Error('示例讲义身份已变化，请重新读取。')
      return []
    },
    saveDocument: async (goalId, nodeId, documentId, content, expectedHash) => {
      const node = findNode(goalId, nodeId)
      if (node.documentId !== documentId) throw Error('示例讲义身份已变化，请重新读取。')
      if (node.lectureHash !== expectedHash) throw Error('示例讲义已变化，请重新读取后再保存。')
      node.lecture = String(content ?? '').slice(0, 20000)
      node.lectureHash = hashLecture(node.lecture)
      return clone(documentsFor(findGoal(goalId)).find(item => item.id === documentId))
    },
    createNode: async (...args) => ensureDemoDocument(conceptDemo.createNode(...args)),
    updateNode: async (goalId, nodeId, patch) => {
      const node = findNode(goalId, nodeId)
      Object.assign(node, clone(patch), { id: nodeId, goal_id: goalId })
      if (Object.hasOwn(patch, 'lecture')) ensureDemoDocument(node)
      return clone(node)
    },
    deleteNode: async (goalId, nodeId) => { const goal = findGoal(goalId); findNode(goalId, nodeId); goal.nodes = goal.nodes.filter(node => node.id !== nodeId); goal.edges = goal.edges.filter(edge => edge.from_node_id !== nodeId && edge.to_node_id !== nodeId); goal.evidence = goal.evidence.filter(item => item.node_id !== nodeId); delete notes[nodeId]; delete attempts[nodeId]; return { success: true } },
    reorderNodes: async (goalId, orderedIds) => { const goal = findGoal(goalId); goal.nodes = orderedIds.map(nodeId => findNode(goalId, nodeId)); return clone(goal.nodes) },
    addEdge: async (goalId, from, to) => { const goal = findGoal(goalId); checkEdge(goal, from, to); if (!goal.edges.some(edge => edge.from_node_id === from && edge.to_node_id === to)) goal.edges.push({ from_node_id: from, to_node_id: to }); return clone(goal.edges) },
    removeEdge: async (goalId, from, to) => { const goal = findGoal(goalId); goal.edges = goal.edges.filter(edge => edge.from_node_id !== from || edge.to_node_id !== to); return clone(goal.edges) },
    listNotes: async (goalId, nodeId) => { findNode(goalId, nodeId); return clone(notes[nodeId] || []) },
    listNoteFolders: async goalId => { findGoal(goalId); return clone(noteFolders) },
    createNoteFolder: async (goalId, { parentId = '', name = '' } = {}) => {
      findGoal(goalId)
      name = String(name).trim()
      const parent = noteFolders.find(item => item.id === parentId)
      if (parentId && !parent) throw Error('笔记目录不存在。')
      if (!name || /[<>:"/\\|?*\x00-\x1f]/.test(name) || /^[. ]+$/.test(name) || /[. ]$/.test(name) || name.length > 80) throw Error('请输入有效的单层目录名称。')
      if (noteFolders.some(item => item.parent_id === parentId && item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) throw Error('同名笔记目录已存在。')
      await delay(250)
      const folder = { id: id('folder'), parent_id: parentId, name, path: parent ? `${parent.path}/${name}` : name }
      noteFolders.push(folder)
      return clone(folder)
    },
    saveNote: async (goalId, nodeId, data) => {
      findNode(goalId, nodeId)
      const previous = (notes[nodeId] || []).find(note => note.id === data.id)
      const folderId = data.folder_id ?? previous?.folder_id ?? ''
      if (folderId && !noteFolders.some(folder => folder.id === folderId)) throw Error('笔记目录不存在。')
      if (data.id && Object.entries(notes).some(([ownerId, list]) => ownerId !== nodeId && list.some(note => note.id === data.id))) throw Error('笔记不属于当前节点。')
      await delay(350)
      const note = { ...previous, title: data.title ?? previous?.title, content: data.content ?? previous?.content ?? '',
        id: data.id || id('note'), note_id: previous?.note_id || id('linked-note'), folder_id: folderId }
      notes[nodeId] = [note, ...(notes[nodeId] || []).filter(item => item.id !== note.id)]
      return clone(note)
    },
    listAttempts: async (goalId, nodeId) => { findNode(goalId, nodeId); return clone(attempts[nodeId] || []) },
    onPathProgress: listener => {
      pathListeners.add(listener)
      return () => pathListeners.delete(listener)
    },
    cancelPath: async requestId => {
      const run = activePaths.get(requestId)
      if (run) run.cancelled = true
      return !!run
    },
    // Demo preparation is synchronous and finishes before a cancel can arrive.
    cancelPreparation: async () => false,
    preparePath: async input => {
      const goal = findGoal(input.goalId)
      const normalized = normalizePreparationDraft(input.draft || initialPreparation(goal), goal)
      const draft = input.manual ? normalized : absorbPreparationText(normalized, input.answer ?? input.request ?? '')
      const questions = validatePreparationProposal({ questions: fallbackPreparationQuestions(draft, input.request).filter(question => !(input.answered || []).includes(question.field)) }, draft).questions
      const prepared = { id: id('preparation'), goalId: goal.id, version: preparationVersion, revision: serial, status: questions.length ? 'questions' : 'review', draft, questions, action: preparationAction, warnings: [] }
      preparations.set(prepared.id, { ...prepared, goalVersion: JSON.stringify(goal.sources), policy: goal.web_search_policy })
      return clone(prepared)
    },
    confirmPath: async input => {
      const goal = findGoal(input.goalId), prepared = preparations.get(input.id)
      if (!prepared || prepared.goalId !== goal.id || prepared.version !== input.version || prepared.revision !== input.revision || prepared.status !== 'review' || prepared.goalVersion !== JSON.stringify(goal.sources) || prepared.policy !== goal.web_search_policy) throw Error('示例确认已失效，请重新整理。')
      prepared.status = 'confirmed'
      return clone(prepared)
    },
    generatePath: async input => {
      const goal = findGoal(input.goalId)
      const prepared = preparations.get(input.confirmation?.id)
      if (!prepared || prepared.status !== 'confirmed' || prepared.goalId !== goal.id || prepared.goalVersion !== JSON.stringify(goal.sources)) throw Error('请先确认本次学习计划。')
      prepared.status = 'running'
      const requestId = input.requestId || id('path-request')
      const run = { cancelled: false }
      activePaths.set(requestId, run)
      const sourceCount = goal.sources?.length || 0
      try {
        for (const [phase, duration] of [['sources', 200], ['draft', 650], ['review', 250]]) {
          const progress = { requestId, goalId: goal.id, phase, sourceCount, sourcesDone: phase === 'sources' ? 0 : sourceCount, sourcesRead: 0 }
          pathListeners.forEach(listener => listener(progress))
          await delay(duration)
          if (run.cancelled) return { cancelled: true }
        }
        return { nodes: generalPath(findGoal(input.goalId)) }
      } finally {
        activePaths.delete(requestId)
      }
    },
    savePathDraft: async (goalId, draft) => {
      await delay(500)
      return conceptDemo.savePathDraft(goalId, draft).map(ensureDemoDocument)
    },
    generateQuiz: async input => {
      const node = findNode(input.goalId, input.nodeId)
      await delay(800)
      const isVector = /向量|线性组合|张成/.test(node.title)
      const questions = isVector ? [
        { q: '只要方向和长度相同，向量就相同，与起点无关。', type: 'bool', answer: 'true', explanation: '向量描述的是移动的方向和长度。' },
        { q: '线性组合包含哪些基本操作？', type: 'single', options: ['A. 数乘与相加', 'B. 只改变方向', 'C. 只进行相加'], answer: 'A', explanation: '先分别数乘，再把结果相加。' },
        { q: '两个平行的非零二维向量可以张成整个平面。', type: 'bool', answer: 'false', explanation: '它们的所有线性组合仍在同一条直线上。' },
      ] : [
        { q: `学习“${node.title}”时，哪种做法更能检查理解？`, type: 'single', options: ['A. 只记住术语', 'B. 用自己的例子解释并检验', 'C. 反复阅读标题'], answer: 'B', explanation: '自己解释和应用，才能暴露理解中的缺口。' },
        { q: '读过一遍讲义，就足以说明已经掌握。', type: 'bool', answer: 'false', explanation: '还需要通过复述、应用或作答留下直接证据。' },
      ]
      const quiz = { id: id('quiz'), goal_id: input.goalId, node_id: node.id, questions }
      quizzes.set(quiz.id, quiz)
      return clone(quiz)
    },
    submitQuiz: async input => {
      const goal = findGoal(input.goalId)
      const quiz = quizzes.get(input.quizId)
      if (!quiz || quiz.goal_id !== goal.id || quiz.node_id !== input.nodeId) throw Error('请重新生成模拟小测。')
      const correct = quiz.questions.filter((question, index) => String(input.answers[index] ?? '').toLowerCase() === String(question.answer).toLowerCase()).length
      const attempt = { id: id('attempt'), score: Math.round(correct / quiz.questions.length * 100), correct, total: quiz.questions.length, node_id: input.nodeId, answers: clone(input.answers), created_at: today() }
      attempts[input.nodeId] = [attempt, ...(attempts[input.nodeId] || [])]
      goal.evidence.push({ id: id('evidence'), node_id: input.nodeId, kind: 'quiz_attempt', detail: { score: attempt.score }, created_at: today() })
      return clone(attempt)
    },
    recordEvidence: async (goalId, nodeId, data) => { const goal = findGoal(goalId); findNode(goalId, nodeId); const evidence = { ...clone(data), id: id('evidence'), node_id: nodeId, created_at: today() }; goal.evidence.push(evidence); return clone(evidence) },
    chat: async input => {
      const goal = findGoal(input.goalId)
      const node = input.nodeId ? findNode(goal.id, input.nodeId) : null
      const prompt = String(input.userText || '')
      const mode = input.teachingMode || goal.teaching_mode
      let answer
      if (/平行|张成/.test(prompt)) answer = '如果两个向量平行，它们始终沿着同一条直线。无论怎样缩放和相加，结果都还在这条直线上，所以不能覆盖整个平面。\n\n你可以拿 u = (1, 0)、v = (2, 0) 试一试：a·u + b·v 的第二个坐标总是 0。'
      else if (mode === 'socratic' && !/直接|告诉我|答案/.test(prompt)) answer = `我们围绕“${node?.title || goal.name}”想一个具体问题：如果把例子里的一个条件改变，你觉得结果会怎样？\n\n先说出你的直觉和理由。我会根据你的回答补上关键一步。`
      else if (mode === 'feynman' && !/直接|告诉我|答案/.test(prompt)) answer = `试着把“${node?.title || goal.name}”教给一个刚接触它的人，只用两三句话，再举一个自己的例子。\n\n我会帮你找出解释里的缺口，然后针对那一步补讲。`
      else if (/sql|查询|数据库/i.test(goal.name)) answer = '把查询想成从一份表格里回答一个问题。\n\nSELECT name, city 是选择要看的列；FROM customers 指定客户表；WHERE city = \'上海\' 只保留上海的客户。\n\n你可以先说一个想回答的业务问题，再试着把“看哪些列”和“保留哪些行”分开。\n\n这是一条预设的模拟回复，用于体验导师对话。'
      else if (/矩阵|变换/.test(prompt) || node?.id === 'matrix') answer = '把矩阵看成一次改变空间的规则：第一列告诉你 (1, 0) 去了哪里，第二列告诉你 (0, 1) 去了哪里。\n\n例如，两列是 (2, 0) 与 (1, 1)，那么向量 (2, 3) 就会变成 2(2, 0) + 3(1, 1) = (7, 3)。\n\n你能解释一下，为什么只知道两个基向量的去向就够了吗？'
      else answer = `我们先抓住“${node?.title || goal.name}”里的一个关键点：把抽象规则放回一个你能描述的例子。\n\n在线性组合中，数乘改变每次移动的长度，相加把这些移动接起来。比如 2(1, 0) + 3(0, 1) = (2, 3)。\n\n这是模拟导师回复。你可以继续试“两个向量平行会怎样”或切换本轮教学方式，查看交互效果。`
      const retryIndex = input.retryUserMessageId ? goal.messages.findIndex(item => item.id === input.retryUserMessageId && item.role === 'user') : -1
      if (input.retryUserMessageId && retryIndex < 0) throw Error('待重试的用户消息不存在。')
      if (retryIndex >= 0) {
        goal.messages.splice(retryIndex + 1)
        goal.messages[retryIndex].content = prompt
      } else {
        const attachments = (input.attachments || []).map(item => ({ id: id('attachment'), name: String(item.name || '粘贴图片'), mimeType: item.mimeType, sizeBytes: Number(item.sizeBytes) || 0 }))
        attachments.forEach((item, index) => attachmentData.set(item.id, { ...item, goalId: goal.id, dataUrl: input.attachments[index].dataUrl }))
        goal.messages.push({ id: input.msgId || id('message'), role: 'user', content: prompt, agentId: input.agentId, ...(attachments.length ? { meta: { attachments } } : {}) })
      }
      const assistant = { id: id('message'), role: 'assistant', content: '', agentId: input.agentId, status: 'streaming' }
      goal.messages.push(assistant)
      const run = { cancelled: false }
      activeChats.set(input.requestId, run)
      try {
        await delay(350)
        for (let offset = 0; offset < answer.length && !run.cancelled; offset += 10) {
          const text = answer.slice(offset, offset + 10)
          assistant.content += text
          for (const listener of chunkListeners) listener({ requestId: input.requestId, chunk: { type: 'content', text } })
          await delay(24)
        }
        if (run.cancelled) Object.assign(assistant, { status: 'error', errorCode: 'ABORTED', errorMessage: '已停止生成' })
        else assistant.status = 'completed'
        return { success: !run.cancelled, cancelled: run.cancelled, msgId: assistant.id, content: assistant.content, error: assistant.errorMessage, ...(run.cancelled ? { code: 'ABORTED' } : {}) }
      } finally {
        activeChats.delete(input.requestId)
      }
    },
  }
  return {
    api,
    chat: { cancel: async requestId => { const run = activeChats.get(requestId); if (run) run.cancelled = true }, onChunk: listener => { chunkListeners.add(listener); return listener }, onError: listener => { errorListeners.add(listener); return listener }, removeListener: (type, listener) => (type === 'chunk' ? chunkListeners : errorListeners).delete(listener) },
    snapshot: () => clone({ goals, notes, attempts }),
    dispose: () => { disposed = true; chunkListeners.clear(); errorListeners.clear(); pathListeners.clear() },
  }
}
