import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import { isQuizAnswer, quizAnswerLabel } from '../utils/quizAnswers.js'
import { cleanErrorMessage } from '../utils/learningErrors.js'

export function useLearningQuiz({ store, goal, selectedNode, returningQuiz, inQuiz, pendingAction, modelRequest, runAction, loadReviewItems, prepareTutorDraft }) {
  const messageBox = useMessageBox()
  let disposed = false
  let attemptsRevision = 0
  let attemptsLoadedFor = null

  const quiz = ref(returningQuiz?.quiz || null)
  const quizAnswers = ref(returningQuiz?.quizAnswers || {})
  const quizResult = ref(returningQuiz?.quizResult || null)
  const quizQuestionIndex = ref(returningQuiz?.quizQuestionIndex ?? 0)
  const quizAttempts = ref([])
  const quizAttemptsLoading = ref(false)
  const quizAttemptsError = ref('')
  const quizBusy = ref(false)
  const quizError = ref(returningQuiz?.quizError || '')
  const quizSubmitError = ref(returningQuiz?.quizSubmitError || '')
  const quizPanel = ref(null)

  async function loadQuizAttempts({ force = false } = {}) {
    const goalId = goal.value?.id
    const nodeId = selectedNode.value?.id
    const client = store.api
    const session = store.sessionId
    if (!goalId || !nodeId) return
    if (!force && attemptsLoadedFor?.client === client && attemptsLoadedFor.session === session
      && attemptsLoadedFor.goalId === goalId && attemptsLoadedFor.nodeId === nodeId) return
    const revision = ++attemptsRevision
    quizAttemptsLoading.value = true
    quizAttemptsError.value = ''
    try {
      const attempts = await client.listAttempts(goalId, nodeId)
      if (disposed || revision !== attemptsRevision || client !== store.api || session !== store.sessionId
        || goal.value?.id !== goalId || selectedNode.value?.id !== nodeId) return
      quizAttempts.value = attempts
      attemptsLoadedFor = { client, session, goalId, nodeId }
    } catch (error) {
      if (!disposed && revision === attemptsRevision && client === store.api && session === store.sessionId
        && goal.value?.id === goalId && selectedNode.value?.id === nodeId) {
        quizAttemptsError.value = cleanErrorMessage(error, '加载学习记录失败，请重试。')
      }
    } finally {
      if (revision === attemptsRevision) quizAttemptsLoading.value = false
    }
  }

  watch([() => store.api, () => store.sessionId, () => goal.value?.id, () => selectedNode.value?.id], () => {
    ++attemptsRevision
    attemptsLoadedFor = null
    quizAttempts.value = []
    quizAttemptsLoading.value = false
    quizAttemptsError.value = ''
  }, { immediate: true })

  const quizAnsweredCount = computed(() => quiz.value?.questions.filter((_, index) => quizAnswers.value[index] !== undefined).length || 0)
  function resetQuiz(nextQuiz = null) {
    quiz.value = nextQuiz
    quizAnswers.value = {}
    quizResult.value = null
    quizQuestionIndex.value = 0
    quizError.value = ''
    quizSubmitError.value = ''
  }
  function answerQuizQuestion(index, value) {
    if (quizBusy.value || pendingAction.value || quizResult.value) return
    quizAnswers.value[index] = value
  }
  async function askQuizQuestion(question, index) {
    const yours = quizAnswerLabel(question, quizAnswers.value[index])
    const expected = quizAnswerLabel(question, question.answer)
    const correct = isQuizAnswer(quizAnswers.value[index], question.answer)
    const prompt = correct
      ? `请帮我进一步梳理这道小测题背后的核心思路：\n题目：${question.q}\n正确答案：${expected}`
      : `我在「${selectedNode.value?.title || '本节'}」的小测里答错了这道题，请帮我讲清楚为什么：\n题目：${question.q}\n我的选择：${yours}\n正确答案：${expected}`
    await prepareTutorDraft(prompt)
  }

  async function generateQuiz() {
    if (quizBusy.value || pendingAction.value || !selectedNode.value) return
    const previousQuiz = quiz.value
    const goalId = goal.value.id, nodeId = selectedNode.value.id
    const client = store.api, session = store.sessionId
    const current = () => !disposed && client === store.api && session === store.sessionId && goal.value?.id === goalId && selectedNode.value?.id === nodeId
    if (quizAnsweredCount.value && !quizResult.value && !quizError.value && !await messageBox.confirm({ title: '重新出一组题？', message: '新题生成后，会替换当前题目和未提交的答案。', confirmText: '重新出题', cancelText: '继续作答' })) return
    if (!current() || quizBusy.value || pendingAction.value || previousQuiz !== quiz.value) return
    const configured = modelRequest(goal.value.default_agent_id)
    if (!configured) return
    quizBusy.value = true
    quizError.value = ''
    try {
      const generated = await client.generateQuiz({ goalId, nodeId, count: 5, ...configured })
      if (!current()) return
      if (!Array.isArray(generated?.questions) || !generated.questions.length) throw new Error('导师没有返回可用的题目，请重新生成。')
      resetQuiz(generated)
      await nextTick()
      if (current() && inQuiz.value) quizPanel.value?.focusHeading()
    } catch (error) {
      if (current()) quizError.value = cleanErrorMessage(error, '生成小测失败，请重试。')
    } finally { quizBusy.value = false }
  }

  async function submitQuiz() {
    if (!quiz.value || quizResult.value || quizAnsweredCount.value !== quiz.value.questions.length || quizBusy.value || pendingAction.value || !selectedNode.value) return
    const goalId = goal.value.id, nodeId = selectedNode.value.id
    const client = store.api, session = store.sessionId
    const current = () => !disposed && client === store.api && session === store.sessionId && goal.value?.id === goalId && selectedNode.value?.id === nodeId
    const answers = Object.fromEntries(Object.entries(quizAnswers.value).map(([index, answer]) => [index, quiz.value.questions[index]?.type === 'bool' ? String(answer).toLowerCase() : String(answer).toUpperCase()]))
    quizError.value = ''
    quizSubmitError.value = ''
    await runAction('submitQuiz', async () => {
      try {
        const result = await client.submitQuiz({ goalId, nodeId, quizId: quiz.value.id, answers, conversationId: goal.value.conversation_id })
        if (!current()) return
        quizResult.value = result
      } catch (error) {
        if (current()) quizSubmitError.value = cleanErrorMessage(error, '暂时无法提交小测。')
        return
      }
      await nextTick()
      if (current() && inQuiz.value) quizPanel.value?.focusHeading()
      await store.refresh(goalId)
      if (!current()) return
      const attempts = await client.listAttempts(goalId, nodeId)
      if (!current()) return
      quizAttempts.value = attempts
      attemptsLoadedFor = { client, session, goalId, nodeId }
      quizAttemptsError.value = ''
      loadReviewItems({ force: true })
    }, '小测已提交，暂时无法刷新学习记录')
  }

  onBeforeUnmount(() => {
    disposed = true
    ++attemptsRevision
  })

  return {
    quiz, quizAnswers, quizResult, quizQuestionIndex, quizAttempts, quizAttemptsLoading, quizAttemptsError, quizBusy, quizError, quizSubmitError, quizPanel, quizAnsweredCount,
    resetQuiz, answerQuizQuestion, askQuizQuestion, generateQuiz, submitQuiz, loadQuizAttempts,
  }
}
