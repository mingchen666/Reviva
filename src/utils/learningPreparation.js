import { sourceKey, sourceRef } from './learningSourceRefs.js'

export const preparationVersion = 1
export const preparationFields = {
  outcome: '学习成果', priorKnowledge: '已有基础', topic: '主题范围', exclusions: '不包含的内容',
  depth: '学习深度', exercises: '练习偏好', sourceRoles: '主要与辅助资料', notes: '额外说明',
}
export const preparationPolicies = [
  { value: 'sources_only', label: '仅使用所选资料' },
  { value: 'on_demand', label: '资料优先，按需补充' },
]
const kinds = new Set(['single', 'multiple', 'text', 'source', 'chapter_scope', 'page_range', 'time_range'])
const fields = new Set([...Object.keys(preparationFields), 'sources', 'webSearchPolicy', 'timeRanges'])
const plainText = (value, max = 4000) => {
  if (typeof value !== 'string' || value.length > max || /<\/?[a-z][^>]*>/i.test(value)) throw new Error('需求数据格式无效，请使用纯文本。')
  return value.trim()
}
export const preparationAction = '按确认范围取样，起草、核查并在必要时修订和复核学习路径；生成后由你编辑并保存草稿。'

export function initialPreparation(goal) {
  return {
    outcome: goal.description || '', priorKnowledge: goal.prior_knowledge || '', topic: goal.name || '',
    exclusions: '', depth: '理解概念并能实际应用', exercises: '结合例子与适量练习', sourceRoles: '', notes: '',
    sources: (goal.sources || []).map(sourceRef), timeRanges: {}, webSearchPolicy: goal.web_search_policy || (goal.learning_mode === 'review' ? 'sources_only' : 'on_demand'),
    provenance: { outcome: 'goal', priorKnowledge: 'goal', topic: 'goal', depth: 'suggestion', exercises: 'suggestion', webSearchPolicy: 'goal' },
  }
}

// Schema shared by the UI, demo and main process. References are resolved again
// by LearningSpaceService; accepting a shape here never grants read permission.
export function normalizePreparationDraft(input, goal) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('学习需求无效')
  const base = initialPreparation(goal), draft = { ...base, provenance: { ...base.provenance } }
  for (const field of Object.keys(preparationFields)) {
    if (input[field] !== undefined) draft[field] = plainText(input[field])
    if (['user', 'goal', 'suggestion'].includes(input.provenance?.[field])) draft.provenance[field] = input.provenance[field]
  }
  if (input.sources !== undefined) {
    if (!Array.isArray(input.sources) || input.sources.length > 30) throw new Error('本次资料最多 30 项')
    draft.sources = input.sources.map(sourceRef)
  }
  if (input.webSearchPolicy !== undefined) {
    if (!preparationPolicies.some(item => item.value === input.webSearchPolicy)) throw new Error('来源策略无效')
    draft.webSearchPolicy = input.webSearchPolicy
  }
  const media = new Set(draft.sources.filter(source => source.type === 'media').map(sourceKey))
  if (input.timeRanges != null && (typeof input.timeRanges !== 'object' || Array.isArray(input.timeRanges))) throw new Error('音视频时间范围无效')
  draft.timeRanges = {}
  for (const [key, range] of Object.entries(input.timeRanges || {})) {
    if (!media.has(key)) continue
    if (!Number.isSafeInteger(range?.startMs) || range.startMs < 0 || !Number.isSafeInteger(range?.endMs) || range.endMs <= range.startMs) throw new Error('请输入有效的音视频开始和结束时间。')
    draft.timeRanges[key] = { startMs: range.startMs, endMs: range.endMs }
  }
  return draft
}

// Absorb all explicit clauses in a single answer, including the no-model path.
export function absorbPreparationText(draft, request = '') {
  const result = structuredClone(draft)
  const clauses = plainText(request || '', 5000).split(/[，。；\n,;]+/).map(item => item.trim()).filter(Boolean)
  for (const clause of clauses) {
    const set = (field, value) => { result[field] = value; result.provenance[field] = 'user' }
    if (/^(?:我)?(?:已经|已)?(?:会|学过|了解|掌握|有.+基础)|基础[：:]|零基础/.test(clause)) set('priorKnowledge', clause)
    if (/(?:不需要|不学|不包含|不要|排除|跳过)/.test(clause)) set('exclusions', [result.exclusions, clause].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join('；'))
    if (/(?:想|希望|目标|最后|最终).*(?:能|完成|做出|独立|掌握|理解|通过)|成果[：:]/.test(clause)) set('outcome', clause)
    if (/^(?:我)?(?:想学|学习|复习|主题[：:])/.test(clause)) set('topic', clause.replace(/^(?:我)?(?:想学|学习|复习|主题[：:])/, ''))
    if (/练习|实操|项目实践|小测/.test(clause) && !/不需要|不学|不要/.test(clause)) set('exercises', clause)
    if (/深入|入门|浅尝|深度[：:]|只需了解/.test(clause)) set('depth', clause)
  }
  const media = result.sources.filter(source => source.type === 'media')
  const timed = request.match(/(\d+(?:\.\d+)?)\s*(小时|分钟|分|秒)?\s*(?:到|至|[-–~])\s*(\d+(?:\.\d+)?)\s*(小时|分钟|分|秒)/)
  const explicitTimeSpan = /视频|录音|音频|片段|时间段|第\s*\d/.test(request) || /^\s*(?:从)?\d/.test(request)
  if (media.length === 1 && timed && explicitTimeSpan) {
    const unit = value => value === '小时' ? 3600000 : ['分钟', '分'].includes(value) ? 60000 : 1000
    const startMs = Math.round(Number(timed[1]) * unit(timed[2] || timed[4])), endMs = Math.round(Number(timed[3]) * unit(timed[4]))
    if (endMs > startMs) result.timeRanges = { ...result.timeRanges, [sourceKey(media[0])]: { startMs, endMs } }
  }
  return result
}

export function validatePreparationProposal(proposal, draft, catalog = []) {
  if (!proposal || typeof proposal !== 'object' || Array.isArray(proposal)) throw new Error('整理需求的回复格式无效，请重试或手动编辑。')
  const patch = {}
  for (const [field, value] of Object.entries(proposal.fields || {})) {
    if (!Object.hasOwn(preparationFields, field)) throw new Error('需求建议包含不支持的字段')
    patch[field] = plainText(value)
  }
  const known = new Map(catalog.map(item => [item.sourceKey, item]))
  const questions = proposal.questions ?? []
  if (!Array.isArray(questions) || questions.length > 12) throw new Error('需求问题格式无效')
  const ids = new Set()
  const validated = questions.map(question => {
    if (!question || !fields.has(question.field) || !kinds.has(question.kind)) throw new Error('需求问题类型无效')
    // Keep the source picker authoritative even when the model returns a generic question kind.
    const kind = question.field === 'sources' && ['single', 'multiple', 'text'].includes(question.kind) ? 'source' : question.kind
    const key = question.sourceKey || ''
    if (key && !known.has(key)) throw new Error('需求问题引用了不存在的资料')
    if (['chapter_scope', 'page_range', 'time_range'].includes(kind) && !key) throw new Error('范围问题缺少资料引用')
    if (['source', 'chapter_scope', 'page_range'].includes(kind) && question.field !== 'sources') throw new Error('资料问题字段无效')
    if (question.field === 'timeRanges' && kind !== 'time_range') throw new Error('时间范围必须通过时间控件回答')
    if (question.field === 'webSearchPolicy' && kind !== 'single') throw new Error('来源策略必须为单选')
    if (kind === 'time_range' && (question.field !== 'timeRanges' || known.get(key)?.type !== 'media')) throw new Error('时间问题必须引用已选音视频资料')
    if (['chapter_scope', 'page_range'].includes(kind) && !['pdf', 'docx'].includes(known.get(key)?.format)) throw new Error('该资料不支持章节范围')
    if (kind === 'page_range' && known.get(key)?.format !== 'pdf') throw new Error('Word 请使用章节或正文位置范围，不使用不稳定的页码。')
    const conflict = question.conflict === true
    if (conflict && (kind !== 'single' || !Object.hasOwn(preparationFields, question.field) || !draft[question.field])) throw new Error('冲突问题格式无效')
    const id = `${conflict ? 'conflict:' : ''}${question.field}${key ? ':' + key : ''}`
    if (ids.has(id)) throw new Error('需求问题重复')
    ids.add(id)
    const options = question.field === 'sources' ? [] : question.options ?? []
    if (!Array.isArray(options) || options.length > 20 || (['single', 'multiple'].includes(kind) && !options.length)) throw new Error('问题选项无效')
    const values = new Set()
    const safeOptions = options.map(option => {
      const value = plainText(option?.value, 240), label = plainText(option?.label, 240)
      if (!value || !label || values.has(value)) throw new Error('问题选项重复或为空')
      if (question.field === 'webSearchPolicy' && !preparationPolicies.some(item => item.value === value)) throw new Error('来源策略选项无效')
      if (kind === 'source' && !known.has(value)) throw new Error('资料选项引用无效')
      values.add(value)
      return { value, label }
    })
    const label = plainText(question.label, 240)
    if (!label) throw new Error('问题标题不能为空')
    if (conflict && !safeOptions.some(option => option.value === draft[question.field])) throw new Error('冲突问题必须保留当前答案')
    return {
      id, field: question.field, kind, label,
      description: plainText(question.description || '', 600), options: safeOptions,
      value: draft[question.field] ?? '', required: question.required !== false, source: 'suggestion', ...(conflict ? { conflict: true } : {}), ...(key ? { sourceKey: key } : {}),
      ...(question.group ? { group: plainText(question.group, 80) } : {}),
    }
  })
  // A model may only suggest an existing, bounded chapter, never raw paths,
  // fabricated page positions or replacement scopes.
  const selections = (proposal.selections || []).map(selection => {
    const source = known.get(selection.sourceKey)
    if (!source || !Array.isArray(selection.chapterIds) || !selection.chapterIds.length) throw new Error('章节建议无效')
    const ranges = selection.chapterIds.map(id => {
      const chapter = source.chapters?.find(item => item.id === id)
      if (!chapter) throw new Error('章节建议引用了不存在的章节')
      return { title: chapter.title, start: chapter.start, end: chapter.end }
    }).sort((a, b) => a.start - b.start)
    return { sourceKey: source.sourceKey, learningScope: { format: source.format, stamp: source.stamp, mode: 'chapters', ranges } }
  })
  let selectedKeys
  if (proposal.sourceKeys !== undefined) {
    if (!Array.isArray(proposal.sourceKeys) || proposal.sourceKeys.length > 30 || proposal.sourceKeys.some(key => !known.has(key))) throw new Error('资料建议引用无效')
    selectedKeys = [...new Set(proposal.sourceKeys)]
  }
  return { patch, questions: validated, selections, selectedKeys }
}

export function fallbackPreparationQuestions(draft, request = '') {
  const questions = []
  if (!draft.outcome) questions.push({ field: 'outcome', kind: 'text', label: '学完后希望能做什么？', description: '用成果确定路径终点。', required: true })
  if (draft.sources.length > 1 && /这本|这份|该教材/.test(request)) {
    questions.push({ field: 'sources', kind: 'source', label: '你指的是哪份资料？', description: '选择本次参与的资料，避免混淆教材。', required: true })
  }
  return questions
}

export function preparationSummary(draft) {
  return Object.entries(preparationFields).filter(([field]) => draft[field]).map(([field, label]) => ({ field, label, value: draft[field], source: draft.provenance?.[field] || 'user' }))
}

// Older drafts only contain readable text. New checkbox edits retain the exact
// selected values in the flow as well, so punctuation inside an option is safe.
export function preparationChoiceValues(question, value) {
  const options = new Set((question.options || []).map(option => option.value))
  if (question.kind === 'single') return options.has(value) ? [value] : []
  if (question.kind !== 'multiple') return []
  if (Array.isArray(value)) return value.filter(item => options.has(item))
  if (options.has(value)) return [value]
  return String(value || '').split('；').filter(item => options.has(item))
}

// Groups are presentation batches, not model requests. Legacy questions without
// group metadata follow their topic; each batch has at most one text answer.
export function preparationQuestionGroups(questions = []) {
  const topics = {
    outcome: '学习目标与基础', topic: '学习目标与基础', priorKnowledge: '学习目标与基础',
    depth: '学习方式', exercises: '学习方式',
    sources: '资料与范围', sourceRoles: '资料与范围', timeRanges: '资料与范围', webSearchPolicy: '资料与范围',
    notes: '补充要求', exclusions: '补充要求',
  }
  const topicsInOrder = new Map()
  for (const question of questions) {
    const label = question.group || topics[question.field] || '补充要求'
    let batches = topicsInOrder.get(label)
    if (!batches) { batches = []; topicsInOrder.set(label, batches) }
    let batch = batches.at(-1)
    const text = question.kind === 'text'
    if (!batch || (text && batch.questions.some(item => item.kind === 'text')) ||
        (!text && batch.questions.filter(item => item.kind !== 'text').length >= 3)) {
      batch = { id: `${encodeURIComponent(label)}:${batches.length}`, label, questions: [] }
      batches.push(batch)
    }
    batch.questions.push(question)
  }
  return [...topicsInOrder.values()].flat()
}

export function answeredPreparationSourceQuestions(questions, previous, selected) {
  const before = new Map(previous.map(source => [sourceKey(source), source]))
  const after = new Map(selected.map(source => [sourceKey(source), source]))
  return questions.filter(question => {
    if (question.kind === 'source') return true
    if (!['chapter_scope', 'page_range'].includes(question.kind)) return false
    const source = after.get(question.sourceKey), old = before.get(question.sourceKey)
    return source?.learningScope && source.learningScope !== old?.learningScope
  })
}

export function boundPreparationSources(selected, authorized) {
  if (!Array.isArray(selected) || selected.length > 30) throw new Error('本次资料无效')
  const known = new Map(authorized.map(source => [sourceKey(source), source]))
  return selected.map(source => {
    const original = known.get(sourceKey(source))
    if (!original) throw new Error('资料未关联到当前学习目标，请在目标设置中添加。')
    const child = source.learningScope, parent = original.learningScope
    if (parent && (!child || parent.stamp !== child.stamp || parent.format !== child.format || !child.ranges?.every(range => parent.ranges.some(allowed => range.start >= allowed.start && range.end <= allowed.end)))) {
      throw new Error('本次范围不能超出目标已授权的章节，请在目标设置中修改。')
    }
    return { ...sourceRef(original), ...(child ? { learningScope: structuredClone(child) } : {}) }
  })
}
