<script setup>
import { computed, nextTick, ref, useId, watch } from 'vue'
import LearningSpaceDialog from './LearningSpaceDialog.vue'
import LearningPreparationMaterials from './LearningPreparationMaterials.vue'
import LearningSelect from './LearningSelect.vue'
import { vLearningReveal } from '../utils/learningMotion.js'
import { useLearningTaskElapsed } from '../hooks/useLearningTaskElapsed.js'
import { preparationChoiceValues, preparationFields, preparationPolicies, preparationQuestionGroups } from '../../../utils/learningPreparation.js'

const props = defineProps({ flow: { type: Object, required: true }, store: { type: Object, required: true }, goal: { type: Object, required: true } })
const formId = `preparation-${useId()}`
const questionName = question => `${formId}-${question.id}`
const questionHelp = question => `${questionName(question)}-help`
const questionKind = question => ({ single: '单选', multiple: '可多选', text: '文字回答' })[question.kind] || ''
const groups = computed(() => props.flow.questionGroups || preparationQuestionGroups(props.flow.questions))
const groupIndex = computed(() => Math.max(0, groups.value.findIndex(group => group.id === props.flow.questionGroupId)))
const activeGroup = computed(() => groups.value[groupIndex.value])
const isLastGroup = computed(() => groupIndex.value >= groups.value.length - 1)
const groupInstruction = computed(() => isLastGroup.value
  ? '完成本组后提交回答。可以返回修改已填写的内容。'
  : '完成本组后进入下一组。答案会保留，可以返回修改。')
const sourceQuestions = computed(() => (activeGroup.value?.questions || []).filter(question => ['source', 'chapter_scope', 'page_range', 'time_range'].includes(question.kind)))
const textQuestions = computed(() => (activeGroup.value?.questions || []).filter(question => !sourceQuestions.value.includes(question)))
const hasTextQuestion = computed(() => textQuestions.value.some(question => question.kind === 'text'))
const groupNote = computed(() => props.flow.groupNotes?.[activeGroup.value?.id] || '')
function selectGroup(index) {
  if (selectingScope.value || props.flow.busy || !groups.value[index]) return
  const id = groups.value[index].id
  if (props.flow.selectQuestionGroup) props.flow.selectQuestionGroup(id)
  else props.flow.questionGroupId = id
}
function editGroupNote(value) {
  if (!activeGroup.value) return
  if (props.flow.editGroupNote) props.flow.editGroupNote(activeGroup.value.id, value)
  else { props.flow.groupNotes ||= {}; props.flow.groupNotes[activeGroup.value.id] = value }
}
const extraFields = ref([])
const selectingScope = ref(false)
const coreKeys = ['outcome', 'topic', 'priorKnowledge', 'exclusions']
const coreFields = computed(() => coreKeys.filter(field => ['outcome', 'topic'].includes(field) || props.flow.draft[field] || extraFields.value.includes(field)))
const otherFields = computed(() => Object.keys(preparationFields).filter(field => !coreKeys.includes(field) && (props.flow.draft[field] || extraFields.value.includes(field))))
const availableFields = computed(() => Object.entries(preparationFields).filter(([field]) => ![...coreFields.value, ...otherFields.value].includes(field)).map(([value, label]) => ({ value, label })))
const screen = computed(() => props.flow.busy ? 'waiting' : props.flow.questions.length ? 'questions' : 'review')
const revealKey = computed(() => screen.value === 'questions' ? `questions:${activeGroup.value?.id}` : screen.value)
const organizing = computed(() => props.flow.stage === 'preparing')
const { label: elapsedLabel, slow } = useLearningTaskElapsed(() => props.flow.show && props.flow.busy)
const waitingTitle = computed(() => props.flow.cancelling ? '正在取消整理' : organizing.value ? '正在整理学习需求' : '正在确认学习范围')
const waitingDescription = computed(() => {
  if (props.flow.cancelling) return '正在停止这次整理，输入和已回答的信息会保留。'
  if (!organizing.value) return '核对已确认的计划，随后起草学习路径与讲义。'
  const topic = props.goal.name || '本次学习'
  const count = props.flow.draft.sources?.length || 0
  return count ? `结合 ${count} 项关联资料，梳理「${topic}」的学习范围。` : `梳理「${topic}」的目标、已有基础与偏好。`
})
const waitingHint = computed(() => organizing.value ? '等待较久，可继续等待，或取消后手动编辑。' : '核对用时较长，当前计划会保留。')
const organizeFailed = computed(() => props.flow.stage === 'failed' && props.flow.failure !== 'confirm')
const policyOptions = computed(() => preparationPolicies.map(item => ({
  ...item, disabled: item.value === 'on_demand' && props.goal.web_search_policy === 'sources_only',
})))
const subtitle = computed(() => screen.value === 'waiting' ? ''
  : screen.value === 'questions' ? '补充会影响学习安排的信息，也可以手动编辑计划。' : '核对本次学习成果和范围，确认后开始规划。')
const content = ref(null), heading = ref(null)
watch([() => props.flow.show, revealKey], async ([visible]) => {
  if (!visible) return
  await nextTick()
  if (!props.flow.show) return
  const scroll = content.value?.closest('.learning-dialog-content')
  if (scroll) scroll.scrollTop = 0
  heading.value?.focus({ preventScroll: true })
})
const hasValue = (question, value) => (props.flow.choiceValues?.(question) || preparationChoiceValues(question, props.flow.draft[question.field])).includes(value)
const beforeClose = () => organizing.value ? props.flow.cancel() : !props.flow.busy
</script>

<template>
  <LearningSpaceDialog :show="flow.show" title="本次学习计划" :subtitle="subtitle" width="46rem" panel-class="learning-preparation-dialog"
    :closable="!flow.busy || organizing" :before-close="beforeClose" :close-on-backdrop="false" @update:show="flow.show = $event">
    <section ref="content" v-learning-reveal="revealKey" class="learning-preparation" aria-label="路径生成前需求确认" :data-screen="screen" :data-group="screen === 'questions' ? groupIndex + 1 : undefined">
      <div v-if="flow.error" class="preparation-error" role="alert">
        <i class="ri-error-warning-line" aria-hidden="true" />
        <div><strong>{{ flow.busy ? '暂时无法取消整理' : flow.failure === 'confirm' ? '暂时无法开始规划' : '暂时没能整理需求' }}</strong>
          <p>输入和回答已保留。</p><details><summary>查看原因</summary><p>{{ flow.error }}</p></details>
        </div>
      </div>
      <div v-if="screen === 'waiting'" class="preparation-waiting" :data-state="flow.cancelling ? 'stopping' : 'active'">
        <div v-learning-reveal="waitingTitle" class="preparation-waiting-status">
          <span class="preparation-thinking-mark" aria-hidden="true"><i v-if="flow.cancelling" class="ri-stop-line" /><template v-else><span /><span /><span /></template></span>
          <div class="preparation-waiting-copy" role="status" aria-atomic="true">
            <h3 ref="heading" tabindex="-1" :aria-describedby="`${formId}-waiting-description`">{{ waitingTitle }}</h3>
          </div>
          <p :id="`${formId}-waiting-description`" class="preparation-waiting-description">{{ waitingDescription }}</p>
        </div>
        <div class="preparation-request-preview">
          <span>本次需求</span><p>{{ flow.request || goal.description || goal.name }}</p>
        </div>
        <span class="preparation-elapsed" role="timer" aria-live="off">{{ elapsedLabel }}</span>
        <p v-if="slow && !flow.cancelling" class="preparation-waiting-hint" role="status"><i class="ri-time-line" aria-hidden="true" /><span>{{ waitingHint }}</span></p>
      </div>
      <template v-else>
        <p v-if="flow.notice" class="preparation-notice" role="status"><i class="ri-information-line" aria-hidden="true" />{{ flow.notice }}</p>
        <div class="preparation-section-heading">
          <div v-if="screen === 'questions'" class="preparation-group-position" role="status" aria-atomic="true"><span>第 {{ groupIndex + 1 }} 组 / 共 {{ groups.length }} 组</span><span>本组 {{ activeGroup.questions.length }} 项</span></div>
          <h3 ref="heading" tabindex="-1">{{ screen === 'questions' ? activeGroup.label : '这次学什么' }}</h3>
          <p>{{ screen === 'questions' ? groupInstruction : '可以直接修改，按你确认的内容生成。' }}</p>
        </div>
        <details v-if="screen === 'questions' && flow.summary.length" class="preparation-summary preparation-disclosure">
          <summary>已明确的信息 <i class="ri-arrow-down-s-line" aria-hidden="true" /></summary>
          <dl><div v-for="item in flow.summary.filter(item => item.source !== 'suggestion')" :key="item.field"><dt>{{ item.label }}</dt><dd>{{ item.value }}</dd></div></dl>
        </details>
        <div v-if="screen === 'questions'" class="preparation-questions" aria-label="需要明确的问题">
          <fieldset v-for="(question, index) in textQuestions" :key="question.id" class="preparation-question" :aria-describedby="question.description ? questionHelp(question) : undefined">
            <legend><span class="preparation-question-number" aria-hidden="true">{{ index + 1 }}.</span>{{ question.label }}<small>{{ questionKind(question) }} · {{ question.required ? '需明确' : '可选' }}</small></legend>
            <p v-if="question.description" :id="questionHelp(question)">{{ question.description }}</p>
            <div v-if="['single', 'multiple'].includes(question.kind)" class="preparation-options">
              <label v-for="option in question.options" :key="option.value" class="preparation-option">
                <input :type="question.kind === 'single' ? 'radio' : 'checkbox'" :name="questionName(question)" :value="option.value" :checked="hasValue(question, option.value)"
                  :aria-describedby="question.description ? questionHelp(question) : undefined"
                  @change="question.kind === 'multiple' ? flow.toggle(question, option.value) : flow.editQuestion(question, option.value)">
                <span class="preparation-option-control" aria-hidden="true"><i class="ri-check-line" /></span>
                <span class="preparation-option-label">{{ option.label }}</span>
              </label>
            </div>
            <textarea v-else class="learning-field" :aria-label="question.label" :aria-describedby="question.description ? questionHelp(question) : undefined" :value="flow.draft[question.field]" rows="3" maxlength="4000" placeholder="在这里填写，支持换行。"
              @input="flow.editQuestion(question, $event.target.value)" />
          </fieldset>
        </div>
        <div v-else class="preparation-review" aria-label="可编辑生成确认单">
          <label v-for="field in coreFields" :key="field" class="preparation-field">
            <span>{{ preparationFields[field] }}<small v-if="flow.draft.provenance[field] === 'suggestion'">建议，可修改</small></span>
            <textarea class="learning-field" :value="flow.draft[field]" :aria-label="preparationFields[field]" rows="2" maxlength="4000" @input="flow.edit(field, $event.target.value)" />
          </label>
          <details class="preparation-disclosure preparation-preferences">
            <summary>深度、练习与其他要求 <i class="ri-arrow-down-s-line" aria-hidden="true" /></summary>
            <div class="preparation-extra-fields">
              <label v-for="field in otherFields" :key="field" class="preparation-field">
                <span>{{ preparationFields[field] }}<small v-if="flow.draft.provenance[field] === 'suggestion'">建议，可修改</small></span>
                <textarea class="learning-field" :value="flow.draft[field]" :aria-label="preparationFields[field]" :rows="field === 'notes' ? 3 : 2" maxlength="4000" @input="flow.edit(field, $event.target.value)" />
              </label>
              <LearningSelect v-if="availableFields.length" id="preparation-add-field" label="补充其他要求" placeholder="补充基础、限制或其他要求" :options="availableFields" @update:model-value="extraFields.push($event)" />
            </div>
          </details>
        </div>
        <LearningPreparationMaterials v-if="goal.sources?.length && (screen === 'review' || sourceQuestions.length)" :flow="flow" :store="store" :goal="goal" :questions="screen === 'questions' ? sourceQuestions : []" @scope-open="selectingScope = $event" />
        <label v-if="screen === 'questions' && !hasTextQuestion" class="preparation-field preparation-answer">本组补充（可选）
          <textarea :value="groupNote" class="learning-field" rows="3" maxlength="4000" placeholder="选项不适合，或还有其他想法，可以在这里补充。" @input="editGroupNote($event.target.value)" />
        </label>
        <p v-if="screen === 'questions' && flow.answer.trim()" class="preparation-hint">此前填写的补充已保留，提交时会一起整理。</p>
        <label v-if="screen === 'review' && flow.answer.trim()" class="preparation-field preparation-answer">补充回答
          <textarea v-model="flow.answer" class="learning-field" rows="2" maxlength="4000" placeholder="例如：会 Python 基础，希望独立完成项目，不需要理论推导。" />
        </label>
        <div v-if="screen === 'review'" class="preparation-field">
          <label for="preparation-source-policy">来源策略</label>
          <LearningSelect id="preparation-source-policy" label="来源策略" :model-value="flow.draft.webSearchPolicy" :options="policyOptions" @update:model-value="flow.edit('webSearchPolicy', $event)" />
        </div>
        <details v-if="screen === 'review'" class="preparation-disclosure preparation-original">
          <summary>本次需求 <i class="ri-arrow-down-s-line" aria-hidden="true" /></summary>
          <label class="preparation-field"><span class="preparation-hint">修改后可重新整理，也可以直接编辑计划。</span><textarea v-model="flow.request" class="learning-field" rows="2" maxlength="5000" aria-label="本次需求" /></label>
        </details>
        <p v-if="screen === 'review'" class="preparation-plan-hint"><i class="ri-information-line" aria-hidden="true" /><span>将生成可编辑的路径草稿，检查后再加入学习路径。<template v-if="goal.sources?.length">资料按有限片段取材，选择整本不代表已完整读取。</template></span></p>
      </template>
    </section>
    <template #footer-leading>
      <span v-if="flow.busy" class="preparation-footer-hint">{{ flow.cancelling ? '正在取消，输入会保留' : organizing ? '确认后生成草稿' : '确认完成后开始起草' }}</span>
      <button v-else-if="screen === 'questions' && groupIndex > 0" type="button" class="learning-flow-secondary" :disabled="selectingScope" @click="selectGroup(groupIndex - 1)"><i class="ri-arrow-left-line" aria-hidden="true" /><span>上一组</span></button>
      <button v-else type="button" class="learning-flow-secondary" @click="flow.back"><i class="ri-arrow-left-line" aria-hidden="true" /><span>返回</span></button>
      <span v-if="selectingScope" id="preparation-scope-hint" class="preparation-footer-hint" role="status">先应用或取消资料范围</span>
    </template>
    <template #footer>
      <div class="preparation-actions">
        <button v-if="organizing" type="button" class="learning-flow-secondary" :disabled="flow.cancelling" @click="flow.cancel">{{ flow.cancelling ? '正在取消…' : '取消整理' }}</button>
        <button v-else-if="flow.busy" type="button" class="learning-submit-button" disabled aria-busy="true"><i class="ri-loader-4-line learning-task-spinner" aria-hidden="true" /><span>正在确认…</span></button>
        <template v-else-if="screen === 'questions' || organizeFailed">
          <button type="button" class="learning-flow-secondary" :disabled="selectingScope" @click="flow.reviewManually">手动编辑计划</button>
          <button v-if="screen === 'questions' && !isLastGroup && !organizeFailed" type="button" class="learning-submit-button" :disabled="selectingScope" :aria-describedby="selectingScope ? 'preparation-scope-hint' : undefined" @click="selectGroup(groupIndex + 1)"><span>下一组</span><i class="ri-arrow-right-line" aria-hidden="true" /></button>
          <button v-else type="button" class="learning-submit-button" :disabled="selectingScope" :aria-describedby="selectingScope ? 'preparation-scope-hint' : undefined" @click="flow.organize(false)"><span>{{ organizeFailed ? '重试整理' : '提交回答并整理' }}</span><i class="ri-arrow-right-line" aria-hidden="true" /></button>
        </template>
        <template v-else>
          <button type="button" class="learning-flow-secondary" :disabled="selectingScope" @click="flow.organize(false, true)">重新整理</button>
          <button type="button" class="learning-submit-button" :disabled="!flow.draft.outcome.trim() || selectingScope" :aria-describedby="selectingScope ? 'preparation-scope-hint' : undefined" @click="flow.confirm"><span>确认并开始规划</span><i class="ri-arrow-right-line" aria-hidden="true" /></button>
        </template>
      </div>
    </template>
  </LearningSpaceDialog>
</template>

<style scoped>
:global(.learning-preparation-dialog) { height: min(40rem, 88vh); }
:global(.learning-preparation-dialog:has(.learning-preparation[data-screen='waiting']) > .learning-dialog-content) { padding-block: 0; }
.learning-preparation { display: grid; gap: 20px; color: var(--ui-text-main); }
.learning-preparation[data-screen='waiting'] { display: flex; min-height: 100%; flex-direction: column; gap: 0; }
.learning-preparation[data-screen='waiting'] > .preparation-error { margin-top: 12px; }
.learning-preparation h3 { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.5; }
.learning-preparation p { margin: 0; font-size: 13px; line-height: 1.65; overflow-wrap: anywhere; }
.learning-preparation h3[tabindex] { outline: none; }
.preparation-section-heading { display: grid; gap: 4px; }
.preparation-section-heading p, .preparation-hint { color: var(--ui-text-sub); }
.preparation-group-position { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 8px; color: var(--ui-text-sub); font-size: 12px; line-height: 20px; font-variant-numeric: tabular-nums; }
.preparation-field { min-width: 0; display: grid; gap: 8px; font-size: 13px; }
.preparation-field > span { font-weight: 500; }
.preparation-field small { margin-left: 8px; color: var(--ui-text-sub); font-size: 12px; font-weight: 400; }
.preparation-review, .preparation-questions, .preparation-extra-fields { display: grid; gap: 16px; }
.preparation-question { min-width: 0; margin: 0; padding: 12px 0 20px; border: 0; border-bottom: 1px solid var(--ui-border-card); }
.preparation-question legend { padding: 0; font-size: 14px; font-weight: 600; }
.preparation-question legend small { margin-left: 8px; color: var(--ui-text-sub); font-size: 12px; font-weight: 400; }
.preparation-question-number { margin-inline-end: 6px; color: var(--ui-text-sub); font-variant-numeric: tabular-nums; }
.preparation-question > p { margin-bottom: 12px; color: var(--ui-text-sub); }
.preparation-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.preparation-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.preparation-option { display: grid; grid-template-columns: 18px minmax(0, 1fr); min-width: 0; min-height: 48px; align-content: start; column-gap: 10px; padding: 12px 14px; border: 1px solid var(--ui-control-border); border-radius: var(--ui-radius-control, 10px); background: var(--learning-paper); color: var(--ui-text-main); cursor: pointer; font-size: 13px; font-weight: 500; line-height: 22px; transition: background-color 140ms ease, border-color 140ms ease; }
/* The real input shares its marker's grid cell. It stays focusable and clickable;
   the adjacent span supplies the same appearance on every desktop platform. */
.preparation-option > input { grid-area: 1 / 1; z-index: 1; width: 18px; height: 18px; margin: 2px 0 0; opacity: 0; cursor: pointer; }
.preparation-option-label { grid-area: 1 / 2; min-width: 0; overflow-wrap: anywhere; }
.preparation-option-control { display: grid; grid-area: 1 / 1; place-items: center; width: 18px; height: 18px; margin-top: 2px; box-sizing: border-box; border: 1.5px solid color-mix(in srgb, var(--ui-text-sub) 60%, var(--ui-control-border)); border-radius: 5px; background: var(--ui-control-bg-strong, var(--ui-bg-2)); color: var(--ui-on-accent); pointer-events: none; }
.preparation-option-control > i { display: grid; place-items: center; font-size: 14px; line-height: 1; opacity: 0; transform: scale(.7); transition: opacity 120ms ease, transform 120ms cubic-bezier(.25, 1, .5, 1); }
.preparation-option-control > i::before { display: block; line-height: 1; }
.preparation-option input:checked + .preparation-option-control { border-color: var(--ui-accent); background: var(--ui-accent); }
.preparation-option input:checked + .preparation-option-control > i { opacity: 1; transform: scale(1); }
.preparation-option:hover { border-color: color-mix(in srgb, var(--ui-text-sub) 45%, var(--ui-control-border)); background: var(--ui-fill-hover); }
.preparation-option:has(input:checked) { background: color-mix(in srgb, var(--ui-accent-soft) 65%, var(--learning-paper)); border-color: var(--ui-accent-soft-border); }
.preparation-option:has(input:focus) { border-color: var(--ui-focus-ring); }
.preparation-option:has(input:focus-visible) { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }
.preparation-option input:focus-visible { outline: none; }
.preparation-disclosure > summary { display: flex; align-items: center; justify-content: space-between; gap: 12px; list-style: none; cursor: pointer; font-size: 13px; color: var(--ui-text-sub); }
.preparation-disclosure > summary i { font-size: 18px; }
.preparation-disclosure[open] > summary i { transform: rotate(180deg); }
.preparation-disclosure > :not(summary) { margin-top: 12px; }
.preparation-preferences { padding-top: 4px; }
.preparation-summary dl { display: grid; gap: 8px; margin-bottom: 0; }
.preparation-summary dl > div { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 12px; font-size: 13px; line-height: 1.6; }
.preparation-summary dt { color: var(--ui-text-sub); }
.preparation-summary dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.preparation-error { display: flex; align-items: flex-start; gap: 12px; border: 1px solid color-mix(in srgb, var(--error) 30%, var(--ui-border-card)); border-radius: var(--ui-radius-control, 10px); padding: 16px; background: var(--ui-bg-1); }
.preparation-error > i { color: var(--error); font-size: 20px; }
.preparation-error > div { min-width: 0; display: grid; gap: 4px; font-size: 13px; }
.preparation-error p, .preparation-error summary { color: var(--ui-text-sub); }
.preparation-error details { margin-top: 4px; }
.preparation-error summary { cursor: pointer; font-size: 12px; }
.preparation-error details p { margin-top: 8px; white-space: pre-wrap; }
.learning-preparation :is(.preparation-notice, .preparation-plan-hint) { display: flex; align-items: flex-start; gap: 8px; color: var(--ui-text-sub); line-height: 20px; }
.preparation-notice i, .preparation-plan-hint i { display: inline-flex; width: 16px; height: 20px; flex: 0 0 16px; align-items: center; justify-content: center; font-size: 16px; line-height: 1; }
.preparation-notice i::before, .preparation-plan-hint i::before { display: block; line-height: 1; }
.learning-preparation .preparation-plan-hint { font-size: 12px; }
.preparation-actions { justify-content: flex-end; min-height: 40px; align-items: center; }
.preparation-footer-hint { display: block; color: var(--ui-text-sub); font-size: 12px; line-height: 1.5; }
.learning-preparation .learning-field { width: 100%; min-height: 44px; max-height: 240px; field-sizing: content; box-sizing: border-box; padding: 10px 12px; line-height: 1.6; }
.learning-preparation textarea.learning-field { min-height: 76px; resize: vertical !important; }
.preparation-question textarea.learning-field { min-height: 100px; }
.learning-preparation .learning-field::placeholder { color: var(--ui-text-sub); }
.preparation-waiting { display: grid; width: min(100%, 32rem); flex: 1; align-content: center; justify-items: center; gap: 16px; min-width: 0; margin-inline: auto; padding-block: 24px; text-align: center; }
.preparation-waiting-status { display: grid; justify-items: center; width: 100%; gap: 4px; min-width: 0; }
.preparation-thinking-mark { position: relative; display: inline-grid; width: 44px; height: 44px; flex: 0 0 44px; place-items: center; color: var(--ui-accent-text); }
.preparation-waiting[data-state='stopping'] .preparation-thinking-mark { color: var(--ui-text-sub); }
.preparation-thinking-mark > span { --orbit-angle: 0deg; position: absolute; top: 50%; left: 50%; width: 6px; height: 6px; margin: -3px; border-radius: 50%; background: currentColor; transform: rotate(var(--orbit-angle)) translateX(13px); animation: preparation-thinking-orbit 2800ms linear infinite; }
.preparation-thinking-mark > span:nth-child(2) { --orbit-angle: 120deg; width: 5px; height: 5px; margin: -2.5px; opacity: .7; }
.preparation-thinking-mark > span:nth-child(3) { --orbit-angle: 240deg; width: 4px; height: 4px; margin: -2px; opacity: .4; }
.preparation-thinking-mark > i { display: inline-flex; width: 22px; align-items: center; justify-content: center; font-size: 22px; line-height: 1; }
.preparation-thinking-mark > i::before { display: block; line-height: 1; }
@keyframes preparation-thinking-orbit { to { transform: rotate(calc(var(--orbit-angle) + 360deg)) translateX(13px); } }
.preparation-waiting-copy { min-width: 0; }
.preparation-waiting-copy h3 { font-size: 18px; font-weight: 600; line-height: 28px; }
.learning-preparation .preparation-waiting-description { color: var(--ui-text-sub); font-size: 13px; line-height: 22px; }
.preparation-elapsed { color: var(--ui-text-sub); white-space: nowrap; font-size: 12px; line-height: 20px; font-variant-numeric: tabular-nums; animation: preparation-waiting-enter 200ms 90ms cubic-bezier(.25, 1, .5, 1) both; }
.preparation-request-preview { display: grid; gap: 4px; width: min(100%, 27rem); min-width: 0; padding-top: 12px; animation: preparation-waiting-enter 200ms 40ms cubic-bezier(.25, 1, .5, 1) both; }
.preparation-request-preview > span { font-size: 12px; color: var(--ui-text-sub); }
.preparation-request-preview p { max-height: 5em; overflow-y: auto; scrollbar-gutter: stable both-edges; white-space: pre-wrap; }
@keyframes preparation-waiting-enter {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
.learning-preparation .preparation-waiting-hint { display: flex; align-items: flex-start; justify-content: center; gap: 6px; color: var(--ui-text-sub); font-size: 12px; line-height: 20px; }
.preparation-waiting-hint > i { display: inline-flex; width: 16px; height: 20px; flex: 0 0 16px; align-items: center; justify-content: center; font-size: 16px; line-height: 1; }
@media (max-width: 600px) {
  .preparation-options { grid-template-columns: minmax(0, 1fr); }
  .preparation-waiting { padding-block: 16px; }
}
@media (prefers-reduced-motion: reduce) {
  .preparation-option { transition: none; }
  .preparation-option-control > i { transition: none; }
  .preparation-thinking-mark > span { animation: none; }
  .preparation-request-preview, .preparation-elapsed { animation: none; }
}
@media (forced-colors: active) {
  .preparation-thinking-mark > span { background: CanvasText; }
  .preparation-option > input { opacity: 1; accent-color: auto; }
  .preparation-option-control { visibility: hidden; }
  .preparation-option:has(input:checked), .preparation-option:has(input:focus) { border-color: Highlight; }
  .preparation-option:has(input:focus-visible) { outline-color: Highlight; }
}
</style>
