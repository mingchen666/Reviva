<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import LearningSourcePicker from './LearningSourcePicker.vue'
import { useGoalSources } from '../hooks/useGoalSources.js'
import { answeredPreparationSourceQuestions } from '../../../utils/learningPreparation.js'
import { sourceKey } from '../../../utils/learningSourceRefs.js'
import { chapterScopeLabel } from '../../../utils/learningChapterScope.js'

const props = defineProps({ flow: Object, store: Object, goal: Object, questions: { type: Array, default: () => [] } })
const emit = defineEmits(['scope-open'])
const expanded = ref(props.questions.length > 0)
const summary = ref(null)
const sources = useGoalSources(props.store, () => props.flow.show && expanded.value)
const goalSources = computed(() => props.goal.sources || [])
const scopeLimits = computed(() => Object.fromEntries(goalSources.value.filter(source => source.learningScope)
  .map(source => [sourceKey(source), source.learningScope])))
const options = computed(() => {
  const catalog = new Map(sources.sourceOptions.value.map(item => [sourceKey(item), item]))
  return goalSources.value.map(source => {
    const key = sourceKey(source)
    const known = catalog.get(key)
    const provider = source.type === 'knowledge_source' && source.kbId ? catalog.get(`knowledge_source:${source.id}`) : null
    const status = known?.status || provider?.status || (sources.sourcesBusy.value ? 'checking' : sources.sourcesError.value ? 'unknown' : 'missing')
    return { ...known, ...source, value: key, label: known?.label || source.name || key, status }
  })
})
const previewLimit = 3
const previewSources = computed(() => props.flow.draft.sources.slice(0, previewLimit))
const remaining = computed(() => props.flow.draft.sources.length - previewSources.value.length)
const requestedScopes = computed(() => props.questions.filter(question => question.sourceKey && question.kind !== 'source').map(question => question.sourceKey))
watch(() => props.questions.length, count => { if (count) expanded.value = true })
async function toggleMaterials(event) {
  const open = event.currentTarget.open
  if (expanded.value === open) return
  expanded.value = open
  if (open) {
    await nextTick()
    if (expanded.value) summary.value?.scrollIntoView({ block: 'start' })
  }
}
function rangeLabel(source) {
  if (source.learningScope) {
    const { mode, ranges } = source.learningScope
    const summary = chapterScopeLabel(source.learningScope)
    return mode === 'chapters' && ranges.length ? `${summary} · ${ranges[0].title}${ranges.length > 1 ? '等' : ''}` : summary
  }
  const time = props.flow.draft.timeRanges?.[sourceKey(source)]
  return time ? `${time.startMs / 1000}–${time.endMs / 1000} 秒` : ''
}
function changeSources(value) {
  const answered = answeredPreparationSourceQuestions(props.questions, props.flow.draft.sources, value)
  props.flow.edit('sources', value)
  for (const question of answered) props.flow.editQuestion(question, value)
}
function changeTime({ key, value }) {
  const ranges = { ...props.flow.draft.timeRanges }
  if (value) ranges[key] = value
  else delete ranges[key]
  props.flow.edit('timeRanges', ranges)
  for (const question of props.questions.filter(question => question.kind === 'time_range' && question.sourceKey === key)) props.flow.editQuestion(question, ranges)
}
</script>

<template>
  <details class="preparation-materials" :open="expanded" @toggle="toggleMaterials">
    <summary ref="summary">
      <span class="materials-heading"><strong>资料与学习范围 <small>已选 {{ flow.draft.sources.length }} 项</small></strong><i class="ri-arrow-down-s-line" aria-hidden="true" /></span>
      <span v-if="!expanded" class="materials-preview">
        <span v-for="source in previewSources" :key="sourceKey(source)" class="materials-preview-row">
          <span :title="source.name || sourceKey(source)">{{ source.name || sourceKey(source) }}</span>
          <small v-if="rangeLabel(source)" :title="rangeLabel(source)">{{ rangeLabel(source) }}</small>
        </span>
        <span v-if="remaining" class="materials-preview-more">另有 {{ remaining }} 项，展开查看</span>
        <span v-else-if="!previewSources.length">展开选择本次要用的资料</span>
      </span>
    </summary>
    <div v-if="expanded" class="materials-content">
      <p v-for="question in questions" :key="question.id" class="materials-question"><strong>{{ question.label }}</strong><span>{{ question.description }}</span></p>
      <p class="materials-hint">可调整本次使用的资料。每份 PDF、Word 或音视频可单独设置范围。</p>
      <LearningSourcePicker :model-value="flow.draft.sources" :options="options" :busy="sources.sourcesBusy.value" :error="sources.sourcesError.value"
        :load-chapters="sources.canReadChapters.value ? sources.loadChapters : null" :scope-limits="scopeLimits" :time-ranges="flow.draft.timeRanges || {}" :requested-scopes="requestedScopes"
        collapsible @refresh="sources.refreshSources" @scope-open="emit('scope-open', $event)" @update:model-value="changeSources" @update:time-range="changeTime" />
    </div>
  </details>
</template>

<style scoped>
.preparation-materials { min-width: 0; border-block: 1px solid var(--ui-border-card); padding-block: 12px; }
summary { padding: 4px 0; scroll-margin-block-start: 8px; cursor: pointer; list-style: none; font-size: 13px; }
.materials-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.materials-heading strong { font-size: 14px; font-weight: 600; }
.materials-heading small { margin-left: 8px; font-size: 12px; color: var(--ui-text-sub); font-weight: 400; }
.materials-heading i { color: var(--ui-text-sub); font-size: 18px; }
details[open] > summary .materials-heading i { transform: rotate(180deg); }
.materials-preview { display: grid; gap: 7px; padding-top: 10px; color: var(--ui-text-sub); }
.materials-preview-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 45%); align-items: baseline; gap: 12px; }
.materials-preview-row > span, .materials-preview-row > small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.materials-preview-row > span { color: var(--ui-text-main); }
.materials-preview-row small, .materials-preview-more { font-size: 12px; line-height: 1.6; }
.materials-preview-row small { text-align: end; }
.materials-content { display: grid; gap: 12px; padding-top: 12px; }
.materials-hint, .materials-question { margin: 0; font-size: 12px; line-height: 1.65; color: var(--ui-text-sub); }
.materials-question { display: grid; gap: 4px; font-size: 13px; }
.materials-question strong { color: var(--ui-text-main); }
</style>
