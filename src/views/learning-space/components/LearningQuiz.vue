<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { vLearningReveal } from '../utils/learningMotion.js'
import { isQuizAnswer, quizAnswerValue, quizOptionLabel, quizOptions } from '../utils/quizAnswers.js'

const props = defineProps({
  quiz: { type: Object, default: null },
  answers: { type: Object, required: true },
  result: { type: Object, default: null },
  questionIndex: { type: Number, required: true },
  answeredCount: { type: Number, required: true },
  generating: Boolean,
  submitting: Boolean,
  disabled: Boolean,
  generationError: { type: String, default: '' },
  submitError: { type: String, default: '' },
  canComplete: Boolean,
})
const emit = defineEmits([
  'update:questionIndex', 'answer', 'generate', 'submit', 'lecture', 'review', 'ask', 'complete',
  'scroll', 'interrupt-restore',
])

const reader = ref(null)
const questionHeading = ref(null)
const resultHeading = ref(null)
const direction = ref(1)
const wrongOnly = ref(false)
const openReviewIndex = ref(-1)
const questions = computed(() => props.quiz?.questions || [])
const total = computed(() => questions.value.length)
const question = computed(() => questions.value[props.questionIndex])
const locked = computed(() => props.generating || props.submitting || props.disabled)
const firstUnanswered = computed(() => questions.value.findIndex((_, index) => props.answers[index] === undefined))
const answeredCurrent = computed(() => props.answers[props.questionIndex] !== undefined)
const hasNext = computed(() => props.questionIndex + 1 < total.value)
const showSubmit = computed(() => firstUnanswered.value === -1 || (!hasNext.value && firstUnanswered.value === props.questionIndex))
const progress = computed(() => total.value ? props.answeredCount / total.value * 100 : 0)

function choicesFor(item) {
  return quizOptions(item).map((option, index) => {
    const value = quizAnswerValue(item, option, index)
    const label = quizOptionLabel(item, option)
    return {
      value,
      key: item.type === 'single' ? value : '',
      text: item.type === 'single' ? label.replace(/^\s*[A-Za-z][.、]\s*/, '') || label : label,
    }
  })
}

const choices = computed(() => question.value ? choicesFor(question.value) : [])
const reviewed = computed(() => props.result ? questions.value.map((item, index) => ({
  item, index, correct: isQuizAnswer(props.answers[index], item.answer),
})) : [])
const wrongQuestions = computed(() => reviewed.value.filter(entry => !entry.correct))
const correctCount = computed(() => props.result?.correct ?? total.value - wrongQuestions.value.length)
const reviewRows = computed(() => wrongOnly.value ? wrongQuestions.value : reviewed.value)
const openReviewOptions = computed(() => {
  const entry = reviewed.value[openReviewIndex.value]
  if (!entry) return []
  return choicesFor(entry.item).map(choice => ({
    ...choice,
    correct: isQuizAnswer(choice.value, entry.item.answer),
    chosen: isQuizAnswer(props.answers[entry.index], choice.value),
  }))
})

watch(() => props.result, () => {
  wrongOnly.value = false
  openReviewIndex.value = wrongQuestions.value[0]?.index ?? reviewed.value[0]?.index ?? -1
}, { immediate: true })

function setWrongOnly(filter) {
  wrongOnly.value = filter
  if (!reviewRows.value.some(entry => entry.index === openReviewIndex.value)) {
    openReviewIndex.value = reviewRows.value[0]?.index ?? -1
  }
}

function focusHeading() {
  if (!reader.value) return
  emit('interrupt-restore')
  reader.value.scrollTop = 0
  const heading = props.result ? resultHeading.value : questionHeading.value
  heading?.focus({ preventScroll: true })
}

async function openQuestion(index) {
  if (locked.value || !questions.value[index]) return
  direction.value = index - props.questionIndex
  emit('update:questionIndex', index)
  await nextTick()
  focusHeading()
}

defineExpose({ reader, focusHeading })
</script>

<template>
  <section id="learning-panel-quiz" class="learning-quiz" role="tabpanel" aria-labelledby="learning-tab-quiz">
    <div ref="reader" class="learning-reader learning-quiz-reader thin-scroll min-h-0 flex-1 overflow-y-auto"
      @scroll.passive="emit('scroll')" @wheel.passive="emit('interrupt-restore')"
      @pointerdown="emit('interrupt-restore')" @keydown="emit('interrupt-restore')">
      <div v-learning-reveal="result ? 'result' : quiz ? 'questions' : 'start'" class="learning-quiz-frame">
        <div v-if="generationError && quiz" class="learning-inline-alert" role="alert">
          <i class="ri-error-warning-line" aria-hidden="true" />
          <span>{{ generationError }} 原题和作答已保留。</span>
        </div>

        <template v-if="!quiz">
          <div class="learning-quiz-entry">
            <span class="learning-quiz-entry-icon" aria-hidden="true">
              <i :class="generating ? 'ri-loader-4-line learning-task-spinner' : 'ri-questionnaire-line'" />
            </span>
            <h3>本节小测</h3>
            <p role="status">{{ generating ? '正在根据本节内容出题…' : '用单选题和判断题检验理解，提交后查看答案解析。' }}</p>
            <div v-if="generationError" class="learning-inline-alert" role="alert">
              <i class="ri-error-warning-line" aria-hidden="true" /><span>{{ generationError }}</span>
            </div>
            <button v-if="generating" type="button" class="learning-page-button" @click="emit('lecture')">
              回到讲义
            </button>
            <button v-else type="button" class="learning-submit-button" :disabled="locked" @click="emit('generate')">
              {{ generationError ? '重新生成' : '生成小测' }}<i class="ri-arrow-right-line" aria-hidden="true" />
            </button>
          </div>
        </template>

        <template v-else-if="result">
          <header class="learning-quiz-result">
            <div class="learning-quiz-result-heading">
              <h3 ref="resultHeading" tabindex="-1">小测结果</h3>
              <div class="learning-quiz-result-score">
                <p class="learning-quiz-score"><span class="sr-only">得分 </span>{{ result.score }}<span>%</span></p>
                <div>
                  <strong>答对 {{ correctCount }} / {{ total }} 题</strong>
                  <p v-if="wrongQuestions.length">{{ wrongQuestions.length }} 道错题已加入复习清单</p>
                </div>
              </div>
            </div>
            <div class="learning-quiz-result-actions">
              <button type="button" class="learning-page-button" :disabled="locked" :aria-busy="generating" @click="emit('generate')">
                <i :class="generating ? 'ri-loader-4-line learning-task-spinner' : 'ri-refresh-line'" aria-hidden="true" />
                {{ generating ? '正在出题…' : generationError ? '重新生成' : '再做一组' }}
              </button>
              <button v-if="wrongQuestions.length" type="button" class="learning-submit-button" @click="emit('review')">
                查看复习清单<i class="ri-arrow-right-line" aria-hidden="true" />
              </button>
              <button v-else-if="canComplete" type="button" class="learning-submit-button" :disabled="locked" @click="emit('complete')">
                <i class="ri-check-line" aria-hidden="true" />标为已完成
              </button>
            </div>
          </header>

          <div class="learning-quiz-review-head">
            <h4>答案解析</h4>
            <div v-if="wrongQuestions.length" class="learning-quiz-review-filter" role="group" aria-label="筛选答案">
              <button type="button" :aria-pressed="!wrongOnly" @click="setWrongOnly(false)">全部 {{ total }}</button>
              <button type="button" :aria-pressed="wrongOnly" @click="setWrongOnly(true)">错题 {{ wrongQuestions.length }}</button>
            </div>
          </div>
          <div class="learning-quiz-review-list">
            <article v-for="entry in reviewRows" :key="entry.index" class="learning-quiz-review-row"
              :data-state="entry.correct ? 'correct' : 'incorrect'">
              <h5>
                <button type="button" class="learning-quiz-review-toggle"
                  :aria-expanded="openReviewIndex === entry.index" :aria-controls="'learning-quiz-review-' + entry.index"
                  @click="openReviewIndex = openReviewIndex === entry.index ? -1 : entry.index">
                  <span class="learning-quiz-review-number">{{ entry.index + 1 }}</span>
                  <span class="learning-quiz-review-question">{{ entry.item.q }}</span>
                  <span class="learning-quiz-verdict">
                    <i :class="entry.correct ? 'ri-check-line' : 'ri-close-line'" aria-hidden="true" />
                    {{ entry.correct ? '答对' : '答错' }}
                  </span>
                  <i class="ri-arrow-down-s-line learning-quiz-review-chevron" aria-hidden="true" />
                </button>
              </h5>
              <div v-show="openReviewIndex === entry.index" :id="'learning-quiz-review-' + entry.index" class="learning-quiz-review-body">
                <template v-if="openReviewIndex === entry.index">
                  <ul class="learning-quiz-options" :class="{ 'is-boolean': entry.item.type === 'bool' }">
                    <li v-for="choice in openReviewOptions" :key="choice.value" class="learning-quiz-option"
                      :data-state="choice.correct ? 'correct' : choice.chosen ? 'incorrect' : undefined">
                      <span v-if="choice.key" class="learning-quiz-choice">{{ choice.key }}</span>
                      <span class="learning-quiz-option-text">{{ choice.text }}</span>
                      <span v-if="choice.correct || choice.chosen" class="learning-quiz-option-status">
                        <i :class="choice.correct ? 'ri-check-line' : 'ri-close-line'" aria-hidden="true" />
                        {{ choice.correct ? '正确答案' : '你的选择' }}
                      </span>
                    </li>
                  </ul>
                  <p v-if="entry.item.explanation" class="learning-quiz-explanation">{{ entry.item.explanation }}</p>
                  <button type="button" class="learning-page-button learning-page-button-quiet learning-quiz-ask"
                    @click="emit('ask', entry.item, entry.index)">
                    <i class="ri-sparkling-line" aria-hidden="true" />{{ entry.correct ? '追问导师' : '请导师讲解这题' }}
                    <i class="ri-arrow-right-line" aria-hidden="true" />
                  </button>
                </template>
              </div>
            </article>
          </div>
        </template>

        <template v-else-if="question">
          <div class="learning-quiz-progress">
            <span role="status">已答 <strong>{{ answeredCount }} / {{ total }}</strong> 题</span>
            <div class="learning-quiz-progress-track" aria-hidden="true">
              <div :style="{ width: progress + '%' }" />
            </div>
            <button type="button" class="learning-page-button learning-page-button-quiet learning-quiz-regenerate"
              :disabled="locked" :aria-busy="generating" @click="emit('generate')">
              <i :class="generating ? 'ri-loader-4-line learning-task-spinner' : 'ri-refresh-line'" aria-hidden="true" />
              {{ generating ? '正在出题…' : generationError ? '重新生成' : '重新出题' }}
            </button>
          </div>

          <article v-learning-reveal="{ key: questionIndex, axis: 'x', direction }" class="learning-quiz-question">
            <p id="learning-quiz-question-meta" class="learning-quiz-question-meta">
              <strong>第 {{ questionIndex + 1 }} 题</strong>
              <span aria-hidden="true">·</span>
              <span>{{ question.type === 'bool' ? '判断题' : '单选题' }}</span>
            </p>
            <h3 :id="'learning-quiz-q-' + questionIndex" ref="questionHeading" tabindex="-1" aria-describedby="learning-quiz-question-meta">{{ question.q }}</h3>
            <div class="learning-quiz-options" :class="{ 'is-boolean': question.type === 'bool' }" role="radiogroup"
              :aria-labelledby="'learning-quiz-q-' + questionIndex">
              <label v-for="choice in choices" :key="choice.value" class="learning-quiz-option">
                <input type="radio" class="sr-only" :name="'learning-quiz-answer-' + questionIndex"
                  :value="choice.value" :disabled="locked" :checked="isQuizAnswer(answers[questionIndex], choice.value)"
                  @change="emit('answer', questionIndex, choice.value)" />
                <span class="learning-quiz-choice">
                  <template v-if="choice.key">{{ choice.key }}</template>
                  <i v-else class="ri-check-line learning-quiz-choice-check" aria-hidden="true" />
                </span>
                <span class="learning-quiz-option-text">{{ choice.text }}</span>
                <i v-if="choice.key" class="ri-check-line learning-quiz-choice-check" aria-hidden="true" />
              </label>
            </div>
          </article>
        </template>
      </div>
    </div>

    <footer v-if="question && !result" class="learning-quiz-footer" aria-label="小测作答操作">
      <div class="learning-quiz-frame">
        <p v-if="submitError" class="learning-inline-alert" role="alert">
          <i class="ri-error-warning-line" aria-hidden="true" /><span>{{ submitError }} 答案已保留，可再次提交。</span>
        </p>
        <div class="learning-quiz-footer-row">
          <button type="button" class="learning-page-button learning-page-button-quiet learning-quiz-previous"
            :disabled="questionIndex === 0 || locked" @click="openQuestion(questionIndex - 1)">
            <i class="ri-arrow-left-line" aria-hidden="true" />上一题
          </button>
          <nav class="learning-quiz-steps" aria-label="跳转到题目">
            <button v-for="(_, index) in questions" :key="index" type="button" :disabled="locked"
              :aria-current="index === questionIndex ? 'step' : undefined"
              :data-answered="answers[index] !== undefined"
              :aria-label="'第 ' + (index + 1) + ' 题，' + (answers[index] !== undefined ? '已答' : '未答')"
              @click="openQuestion(index)">{{ index + 1 }}</button>
          </nav>
          <div class="learning-quiz-advance">
            <button v-if="showSubmit" type="button" class="learning-submit-button"
              :disabled="locked || firstUnanswered >= 0" :aria-busy="submitting" @click="emit('submit')">
              <i v-if="submitting" class="ri-loader-4-line learning-task-spinner" aria-hidden="true" />
              {{ submitting ? '正在提交…' : '提交答案' }}
            </button>
            <button v-else-if="hasNext" type="button" :class="answeredCurrent ? 'learning-submit-button' : 'learning-page-button'"
              :disabled="locked" @click="openQuestion(questionIndex + 1)">
              {{ answeredCurrent ? '下一题' : '跳过本题' }}<i class="ri-arrow-right-line" aria-hidden="true" />
            </button>
            <button v-else type="button" class="learning-page-button" :disabled="locked" @click="openQuestion(firstUnanswered)">
              去答第 {{ firstUnanswered + 1 }} 题<i class="ri-arrow-right-line" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.learning-quiz {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}

.learning-quiz-reader {
  padding-block: clamp(12px, 3vh, 28px) 28px;
}

.learning-quiz-frame {
  box-sizing: border-box;
  width: min(100%, 640px);
  margin-inline: auto;
}

.learning-quiz-entry {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding-block: clamp(22px, 10vh, 92px) 22px;
  text-align: center;
}

.learning-quiz-entry-icon {
  display: grid;
  width: 54px;
  height: 54px;
  place-items: center;
  color: var(--ui-accent-soft-text);
  font-size: 30px;
  line-height: 1;
}

.learning-quiz-entry h3 {
  margin: 2px 0 0;
  font-size: 22px;
  font-weight: 680;
}

.learning-quiz-entry > p {
  margin: 0;
  color: var(--ui-text-sub);
  font-size: 14px;
  line-height: 1.6;
}

.learning-quiz-entry > button {
  margin-top: 8px;
}

.learning-quiz-progress {
  display: flex;
  align-items: center;
  gap: clamp(8px, 2cqi, 22px);
  padding: 4px 6px 4px 14px;
  border: 1px solid var(--ui-border-card);
  border-radius: 10px;
  background: var(--ui-bg-1);
  color: var(--ui-text-sub);
  font-size: 13px;
  white-space: nowrap;
}

.learning-quiz-progress strong {
  color: var(--ui-text-main);
  font-variant-numeric: tabular-nums;
}

.learning-quiz-progress-track {
  height: 5px;
  flex: 1;
  overflow: hidden;
  border-radius: 999px;
  background: var(--ui-border-card);
}

.learning-quiz-progress-track > div {
  height: 100%;
  border-radius: inherit;
  background: var(--ui-accent);
  transition: width 220ms cubic-bezier(.25, 1, .5, 1);
}

.learning-space .learning-quiz-regenerate {
  min-height: 32px;
  padding-inline: 8px;
}

.learning-quiz-question {
  margin-top: clamp(19px, 5vh, 52px);
  margin-inline: 2px;
}

.learning-quiz-question-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0 0 8px;
  color: var(--ui-text-sub);
  font-size: 13px;
}

.learning-quiz-question-meta strong {
  color: var(--ui-accent-text);
  font-weight: 660;
}

.learning-quiz-question h3 {
  margin: 0 0 clamp(14px, 3.4vh, 30px);
  color: var(--ui-text-main);
  font-size: clamp(18px, 3.4cqi, 25px);
  font-weight: 680;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-line;
}

.learning-quiz :is(h3, h4)[tabindex='-1']:focus {
  outline: none;
}

.learning-quiz-options {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.learning-quiz-options.is-boolean {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.learning-quiz-option {
  position: relative;
  display: flex;
  min-height: 48px;
  min-width: 0;
  align-items: center;
  gap: 12px;
  padding: 8px 12px;
  border: 1px solid var(--ui-control-border);
  border-radius: 10px;
  background: var(--learning-paper);
  color: var(--ui-text-main);
  font-size: 14px;
  line-height: 1.55;
}

label.learning-quiz-option {
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease;
}

label.learning-quiz-option:hover:not(:has(input:disabled)) {
  border-color: var(--ui-accent-soft-border);
  background: var(--ui-fill-hover);
}

label.learning-quiz-option:has(input:disabled) {
  cursor: default;
}

label.learning-quiz-option:has(input:checked) {
  border-color: var(--ui-accent-soft-border);
  background: var(--ui-accent-soft);
}

label.learning-quiz-option:has(input:focus-visible) {
  outline: 2px solid var(--ui-focus-ring);
  outline-offset: -2px;
}

.learning-quiz-option-text {
  min-width: 0;
  flex: 1;
  overflow-wrap: anywhere;
}

.learning-quiz-choice {
  display: grid;
  width: 25px;
  height: 25px;
  flex: none;
  place-items: center;
  border: 1px solid var(--ui-control-border);
  border-radius: 6px;
  background: var(--learning-paper);
  color: var(--ui-text-sub);
  font-size: 12px;
  font-weight: 650;
  line-height: 1;
}

.learning-quiz-choice-check {
  visibility: hidden;
  flex: none;
  font-size: 16px;
  line-height: 1;
}

.learning-quiz-option:has(input:checked) .learning-quiz-choice {
  border-color: var(--ui-accent);
  background: var(--ui-accent);
  color: var(--ui-on-accent);
}

.learning-quiz-option:has(input:checked) > .learning-quiz-choice-check {
  color: var(--ui-accent-text);
}

.learning-quiz-option:has(input:checked) .learning-quiz-choice-check {
  visibility: visible;
}

.learning-quiz-footer {
  flex: none;
  padding: 11px clamp(18px, 6cqi, 48px);
  border-top: 1px solid var(--ui-border-card);
  background: var(--learning-paper);
}

.learning-quiz-footer .learning-inline-alert {
  margin: 0 0 8px;
}

.learning-quiz-footer-row {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 10px;
}

.learning-quiz-previous {
  justify-self: start;
}

.learning-quiz-advance {
  justify-self: end;
}

.learning-quiz-steps {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 5px;
}

.learning-quiz-steps button {
  position: relative;
  width: 31px;
  height: 32px;
  border: 1px solid var(--ui-control-border);
  border-radius: 7px;
  color: var(--ui-text-sub);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.learning-quiz-steps button[data-answered='true']::after {
  position: absolute;
  inset: auto 3px 3px auto;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  content: '';
}

.learning-quiz-steps button:hover:not(:disabled),
.learning-quiz-review-filter button:hover {
  background: var(--ui-fill-hover);
}

.learning-quiz-steps button[aria-current='step'] {
  border-color: var(--ui-accent-soft-border);
  background: var(--ui-accent-soft);
  color: var(--ui-accent-soft-text);
  font-weight: 680;
}

.learning-quiz-result {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  justify-content: space-between;
  gap: 14px 20px;
  padding: clamp(15px, 3cqi, 24px);
  border: 1px solid var(--ui-accent-soft-border);
  border-radius: 13px;
  background: var(--ui-accent-soft);
}

.learning-quiz-result-heading h3 {
  margin: 0 0 8px;
  color: var(--ui-accent-soft-text);
  font-size: 14px;
  font-weight: 640;
}

.learning-quiz-result-score {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 18px;
  color: var(--ui-text-main);
  font-size: 14px;
}

.learning-quiz-result-score p {
  margin: 4px 0 0;
  color: var(--ui-text-sub);
  font-size: 12px;
  line-height: 1.5;
}

.learning-quiz-result-score .learning-quiz-score {
  margin: 0;
  color: var(--ui-accent-soft-text);
  font-size: clamp(36px, 6cqi, 51px);
  font-variant-numeric: tabular-nums;
  font-weight: 680;
  letter-spacing: -.06em;
  line-height: .98;
}

.learning-quiz-score > span {
  margin-inline-start: 2px;
  font-size: .5em;
}

.learning-quiz-result-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.learning-space .learning-quiz-result-actions :is(.learning-page-button, .learning-submit-button) {
  min-height: 36px;
  min-width: 0;
  padding-inline: 10px;
}

.learning-quiz-review-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-block: 23px 10px;
}

.learning-quiz-review-head h4 {
  margin: 0;
  color: var(--ui-text-main);
  font-size: 16px;
  font-weight: 650;
}

.learning-quiz-review-filter {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--ui-border-card);
  border-radius: 9px;
  background: var(--ui-bg-1);
}

.learning-quiz-review-filter button {
  min-height: 28px;
  padding-inline: 9px;
  border-radius: 6px;
  color: var(--ui-text-sub);
  font-size: 12px;
}

.learning-quiz-review-filter button[aria-pressed='true'] {
  background: var(--ui-accent-soft);
  color: var(--ui-accent-soft-text);
  font-weight: 650;
}

.learning-quiz-review-list {
  display: grid;
  gap: 7px;
}

.learning-quiz-review-row {
  border: 1px solid var(--ui-border-card);
  border-radius: 10px;
}

.learning-quiz-review-row h5 {
  margin: 0;
}

.learning-quiz-review-toggle {
  display: grid;
  width: 100%;
  min-height: 46px;
  grid-template-columns: 20px minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 8px;
  padding: 8px 11px;
  border-radius: 9px;
  color: var(--ui-text-main);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.5;
  text-align: start;
}

.learning-quiz-review-toggle:hover {
  background: var(--ui-fill-hover);
}

.learning-quiz-review-toggle .learning-quiz-review-chevron {
  color: var(--ui-text-sub);
  font-size: 16px;
  transition: transform 160ms ease;
}

.learning-quiz-review-toggle[aria-expanded='true'] .learning-quiz-review-chevron {
  transform: rotate(180deg);
}

.learning-quiz-review-question {
  overflow-wrap: anywhere;
}

.learning-quiz-review-number {
  color: var(--ui-text-sub);
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.learning-quiz-review-row[data-state='correct'],
.learning-quiz-option[data-state='correct'] { --quiz-feedback: var(--success); }

.learning-quiz-review-row[data-state='incorrect'],
.learning-quiz-option[data-state='incorrect'] { --quiz-feedback: var(--error); }

.learning-quiz-verdict,
.learning-quiz-option-status {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 3px;
  color: color-mix(in srgb, var(--quiz-feedback) 47%, var(--ui-text-main));
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.learning-quiz-verdict i,
.learning-quiz-option-status i {
  font-size: 15px;
  line-height: 1;
}

.learning-quiz-review-body {
  padding: 3px 11px 10px;
}

.learning-quiz-review-body .learning-quiz-option {
  min-height: 38px;
  font-size: 13px;
}

.learning-quiz-review-body .learning-quiz-option[data-state] {
  border-color: color-mix(in srgb, var(--quiz-feedback) 31%, var(--ui-border-card));
  background: color-mix(in srgb, var(--quiz-feedback) 8%, var(--learning-paper));
}

.learning-quiz-explanation {
  margin: 10px 0 0;
  padding-inline: 2px;
  color: var(--ui-text-sub);
  font-size: 13px;
  line-height: 1.65;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.learning-space .learning-quiz-ask {
  min-height: 32px;
  margin-top: 4px;
  padding-inline: 6px;
  color: var(--ui-accent-text);
}

@container learning-page (max-width: 485px) {
  .learning-quiz-footer-row {
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .learning-quiz-steps {
    grid-column: 1 / -1;
    grid-row: 1;
  }
  .learning-quiz-progress {
    padding-inline-start: 10px;
  }
}

@container learning-page (max-width: 370px) {
  .learning-quiz-options.is-boolean {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-height: 700px) {
  .learning-quiz-reader {
    padding-block: 12px 16px;
  }
  .learning-quiz-question {
    margin-top: 18px;
  }
  .learning-quiz-question h3 {
    margin-bottom: 16px;
    font-size: clamp(18px, 3.4cqi, 22px);
  }
  .learning-quiz-question .learning-quiz-options {
    gap: 6px;
  }
  label.learning-quiz-option {
    min-height: 43px;
    padding-block: 7px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .learning-quiz-progress-track > div,
  .learning-quiz-option,
  .learning-quiz-review-chevron { transition: none; }
}

@media (forced-colors: active) {
  .learning-quiz-option:has(input:checked),
  .learning-quiz-steps button[aria-current='step'] { border-color: Highlight; }
}
</style>
