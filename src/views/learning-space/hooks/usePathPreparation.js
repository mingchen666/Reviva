import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { initialPreparation, preparationChoiceValues, preparationQuestionGroups, preparationSummary } from '../../../utils/learningPreparation.js'
import { getWorkspaceStorageKey } from '../../../utils/workspaceStorage.js'

const plain = value => JSON.parse(JSON.stringify(value))

export function usePathPreparation({ store, goal, request, modelRequest, generate }) {
  const key = () => `${getWorkspaceStorageKey('path-preparation')}:${store.isDemo ? 'demo:' + store.sessionId : 'real'}:${goal.value.id}`
  const restored = store.getPathPreparationDraft?.(key())
  const flowId = restored?.flowId || `preparation_${Date.now()}_${Math.random().toString(36).slice(2)}`
  if (restored?.request && !request.value) request.value = restored.request
  const show = ref(false), stage = ref(restored?.stage || 'editing'), error = ref(''), notice = ref('')
  const draft = ref(restored?.draft || initialPreparation(goal.value))
  const prepared = ref(restored?.prepared || null)
  const questions = ref(restored?.questions || [])
  const answer = ref(restored?.answer || '')
  const history = ref(restored?.history || '')
  const lastRequest = ref(restored?.lastRequest || '')
  const attemptedRequest = ref(restored?.attemptedRequest ?? null)
  const answered = ref(restored?.answered || [])
  const choiceAnswers = ref(restored?.choiceAnswers || {})
  const questionGroupId = ref(restored?.questionGroupId || '')
  const groupNotes = ref(restored?.groupNotes || {})
  const questionGroups = computed(() => preparationQuestionGroups(questions.value))
  watch(questionGroups, groups => {
    if (!groups.some(group => group.id === questionGroupId.value)) questionGroupId.value = groups[0]?.id || ''
  }, { immediate: true, flush: 'sync' })
  const cancelling = ref(false), failure = ref('')
  const busy = computed(() => ['preparing', 'confirmed', 'running'].includes(stage.value))
  const needsOrganization = computed(() => attemptedRequest.value !== request.value)
  const summary = computed(() => preparationSummary(draft.value))
  let revision = 0, disposed = false, accepting = false, activeRun = null
  const binding = key()
  const current = (version, client, session) => !disposed && key() === binding && revision === version && client === store.api && session === store.sessionId
  function remember() {
    store.setPathPreparationDraft?.(binding, plain({ flowId, request: request.value, draft: draft.value, prepared: prepared.value, questions: questions.value, answer: answer.value,
      history: history.value, answered: answered.value, choiceAnswers: choiceAnswers.value, questionGroupId: questionGroupId.value, groupNotes: groupNotes.value,
      lastRequest: lastRequest.value, attemptedRequest: attemptedRequest.value,
      stage: busy.value ? (questions.value.length ? 'questions' : 'editing') : stage.value }))
  }
  function stopObsoleteRun() {
    const run = activeRun
    activeRun = null
    cancelling.value = false
    if (run) Promise.resolve().then(() => run.client.cancelPreparation?.(run.id)).catch(() => {})
  }
  function invalidate() {
    if (accepting) return
    ++revision
    stopObsoleteRun()
    prepared.value = null
    stage.value = questions.value.length ? 'questions' : 'editing'
    error.value = ''; notice.value = ''; failure.value = ''
  }
  watch(draft, invalidate, { deep: true, flush: 'sync' })
  watch(answer, () => { if (!questions.value.length) invalidate() }, { flush: 'sync' })
  watch(request, () => { questions.value = []; answered.value = []; choiceAnswers.value = {}; groupNotes.value = {}; invalidate() }, { flush: 'sync' })
  watch([draft, request, stage, questions, answer, history, answered, choiceAnswers, questionGroupId, groupNotes, lastRequest, attemptedRequest], remember, { deep: true, flush: 'sync' })
  watch(() => JSON.stringify([goal.value.name, goal.value.description, goal.value.prior_knowledge, goal.value.sources, goal.value.web_search_policy, goal.value.default_agent_id, goal.value.learning_mode]), () => {
    invalidate()
    error.value = '目标或资料范围已修改，请检查本次选择并重新整理；其他回答已保留。'
  })

  function open() { show.value = true }
  function edit(field, value) {
    if (busy.value) return
    for (const [id, answer] of Object.entries(choiceAnswers.value)) if (answer.field === field) delete choiceAnswers.value[id]
    draft.value[field] = value
    if (field !== 'sources') draft.value.provenance[field] = 'user'
  }
  function editQuestion(question, value) {
    if (busy.value) return
    edit(question.field, value)
    const range = question.kind === 'time_range' ? value?.[question.sourceKey] : null
    const hasAnswer = question.kind === 'time_range'
      ? Number.isSafeInteger(range?.startMs) && range.startMs >= 0 && Number.isSafeInteger(range?.endMs) && range.endMs > range.startMs
      : Array.isArray(value) ? value.length > 0 : typeof value === 'string' ? !!value.trim() : value != null
    if (hasAnswer && !answered.value.includes(question.id)) answered.value.push(question.id)
    else if (!hasAnswer) answered.value = answered.value.filter(id => id !== question.id)
  }
  function choiceValues(question) {
    const saved = choiceAnswers.value[question.id], value = draft.value[question.field]
    return preparationChoiceValues(question, question.kind === 'multiple' && saved?.text === value ? saved.values : value)
  }
  function toggle(question, value) {
    if (busy.value || question.kind !== 'multiple' || !question.options?.some(option => option.value === value)) return
    const existing = choiceValues(question)
    const selected = existing.includes(value) ? existing.filter(item => item !== value) : [...existing, value]
    const text = selected.join('；')
    editQuestion(question, text)
    choiceAnswers.value[question.id] = { field: question.field, text, values: selected }
  }
  function selectQuestionGroup(id) {
    if (!busy.value && questionGroups.value.some(group => group.id === id)) questionGroupId.value = id
  }
  function editGroupNote(id, value) {
    if (busy.value || !questionGroups.value.some(group => group.id === id) || typeof value !== 'string') return
    groupNotes.value[id] = value.slice(0, 4000)
    invalidate()
  }
  function groupNoteText() {
    return questionGroups.value.map(group => groupNotes.value[group.id]?.trim() ? `【${group.label}】${groupNotes.value[group.id].trim()}` : '').filter(Boolean).join('\n')
  }
  async function organize(manual = false, force = false) {
    if (busy.value) return false
    // Without new information, retain the current questions and their wording.
    // Manual review remains an explicit way to take over the visible form.
    if (!manual && !force && ['questions', 'review'].includes(stage.value) && prepared.value && request.value === lastRequest.value && !answer.value.trim() && !groupNoteText()) return prepared.value.status === 'review'
    const configured = manual ? {} : modelRequest(goal.value.default_agent_id)
    if (!configured) return false
    const client = store.api, session = store.sessionId, version = ++revision
    const run = { id: `preparation_${Date.now()}_${Math.random().toString(36).slice(2)}`, client, version, session }
    activeRun = manual ? null : run
    attemptedRequest.value = request.value
    stage.value = manual ? 'confirmed' : 'preparing'
    error.value = ''; notice.value = ''; failure.value = ''
    try {
      if (!client.preparePath) throw new Error('当前桌面实例尚未加载生成前确认接口，请重新打开应用。')
      const supplemental = [answer.value, groupNoteText()].filter(Boolean).join('\n')
      const utterance = [request.value !== lastRequest.value ? request.value : '', supplemental].filter(Boolean).join('\n')
      const combined = [request.value, history.value, supplemental].filter(Boolean).join('\n')
      const result = await client.preparePath(plain({ goalId: goal.value.id, flowId, requestId: run.id, draft: draft.value, request: combined, answer: utterance, answered: answered.value, manual, ...configured }))
      if (!current(version, client, session)) return false
      if (result.cancelled) {
        prepared.value = null
        stage.value = questions.value.length ? 'questions' : 'editing'
        notice.value = '已取消整理，输入和回答已保留。'
        return false
      }
      error.value = ''; notice.value = ''; failure.value = ''
      accepting = true
      draft.value = result.draft
      questions.value = result.questions
      questionGroupId.value = questionGroups.value[0]?.id || ''
      prepared.value = result
      history.value = [history.value, supplemental].filter(Boolean).join('\n').slice(-3500)
      answer.value = ''; groupNotes.value = {}; lastRequest.value = request.value
      stage.value = result.status
      accepting = false
      remember()
      return result.status === 'review'
    } catch (cause) {
      if (current(version, client, session)) {
        prepared.value = null; stage.value = 'failed'; failure.value = manual ? 'confirm' : 'organize'
        error.value = cause.message || '整理失败，输入已保留。'
      }
      return false
    } finally {
      accepting = false
      if (activeRun === run) { activeRun = null; cancelling.value = false }
    }
  }
  async function cancel() {
    const run = activeRun
    if (!run || cancelling.value || stage.value !== 'preparing') return !busy.value
    cancelling.value = true
    try {
      if (!run.client.cancelPreparation) throw new Error('当前桌面实例不支持取消整理，请重新打开应用。')
      await run.client.cancelPreparation(run.id)
      if (current(run.version, run.client, run.session)) {
        ++revision; prepared.value = null
        stage.value = questions.value.length ? 'questions' : 'editing'
        error.value = ''; notice.value = '已取消整理，输入和回答已保留。'
      }
      return !busy.value
    } catch (cause) {
      if (current(run.version, run.client, run.session)) error.value = cause.message || '暂时无法取消，请重试。'
      return false
    } finally {
      if (activeRun === run) {
        if (stage.value !== 'preparing') activeRun = null
        cancelling.value = false
      }
    }
  }
  function reviewManually() {
    if (busy.value) return
    answer.value = [answer.value, groupNoteText()].filter(Boolean).join('\n')
    groupNotes.value = {}
    questions.value = []
    invalidate()
  }
  async function confirm() {
    if (busy.value) return
    // Edits invalidate the issued review. Revalidate the exact visible form,
    // without another model call or a second confirmation dialog.
    if (!prepared.value && !await organize(true)) return
    if (prepared.value?.status !== 'review') return
    const client = store.api, session = store.sessionId, version = ++revision
    stage.value = 'confirmed'; error.value = ''; notice.value = ''; failure.value = ''
    try {
      const { id, revision: snapshotRevision, version: schemaVersion } = prepared.value
      const confirmation = await client.confirmPath({ id, revision: snapshotRevision, version: schemaVersion, goalId: goal.value.id })
      if (!current(version, client, session)) return
      stage.value = 'running'
      show.value = false
      await generate({ id: confirmation.id, revision: confirmation.revision, version: confirmation.version })
      if (current(version, client, session)) { prepared.value = null; stage.value = 'review' }
    } catch (cause) {
      if (current(version, client, session)) { prepared.value = null; stage.value = 'failed'; failure.value = 'confirm'; error.value = cause.message || '确认失败，输入已保留。' }
    }
  }
  function back() { if (!busy.value) show.value = false }
  onBeforeUnmount(() => { remember(); disposed = true; ++revision; stopObsoleteRun() })
  return { show, stage, error, notice, failure, request, draft, prepared, questions, questionGroups, questionGroupId, groupNotes, answer, busy, cancelling, needsOrganization, summary, open, edit, editQuestion, choiceValues, toggle, selectQuestionGroup, editGroupNote, organize, cancel, reviewManually, confirm, back }
}
