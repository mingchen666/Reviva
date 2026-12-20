<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useLearningTaskElapsed } from '../hooks/useLearningTaskElapsed.js'
import LearningTaskIndicator from './LearningTaskIndicator.vue'
import { vLearningReveal } from '../utils/learningMotion.js'

const props = defineProps({
  busy: Boolean,
  cancelling: Boolean,
  canCancel: Boolean,
  cancelled: Boolean,
  compact: Boolean,
  progress: { type: Object, default: null },
  modelMissing: Boolean,
  error: { type: String, default: '' },
})
defineEmits(['cancel'])

const phases = [
  { key: 'sources', label: '整理资料', active: '正在整理资料' },
  { key: 'draft', label: '起草路径与讲义', active: '正在起草路径与讲义' },
  { key: 'review', label: '检查内容与学习顺序', active: '正在检查内容与学习顺序' },
  { key: 'revise', label: '修订草稿', active: '正在修订草稿' },
  { key: 'verify', label: '复核修订结果', active: '正在复核修订结果' },
]
const activeIndex = computed(() => phases.findIndex(phase => phase.key === props.progress?.phase))
const title = computed(() => props.cancelling ? '正在停止生成…' : phases[activeIndex.value]?.active || '正在准备生成学习路径')
const visiblePhases = computed(() => phases.slice(0, Math.max(3, activeIndex.value + 1)))
const { label: elapsedLabel, slow } = useLearningTaskElapsed(() => props.busy)
const sourceSummary = computed(() => {
  if (!props.progress || !Number.isSafeInteger(props.progress.sourceCount)) return '正在准备本次计划与关联资料。'
  const count = (value, total = Infinity) => Math.min(total, Math.max(0, Number.isSafeInteger(value) ? value : 0))
  const sourceCount = count(props.progress.sourceCount), scopeCount = count(props.progress.scopeCount)
  const sourcesDone = count(props.progress.sourcesDone, sourceCount), sourcesRead = count(props.progress.sourcesRead, sourceCount)
  const scopesDone = count(props.progress.scopesDone, scopeCount), scopesRead = count(props.progress.scopesRead, scopeCount)
  if (!sourceCount) return '按学习目标起草'
  if (activeIndex.value === 0) {
    const summary = `已处理 ${sourcesDone} / ${sourceCount} 项资料`
    return scopeCount ? `${summary} · 已处理 ${scopesDone} / ${scopeCount} 个范围，${scopesRead} 个读到片段` : summary
  }
  const summary = `从 ${sourcesRead} / ${sourceCount} 项关联资料读到片段`
  return scopeCount ? `${summary} · ${scopesRead} / ${scopeCount} 个范围有片段` : summary
})
const hint = computed(() => props.cancelling ? '正在停止本次生成，填写的侧重点会保留。'
  : slow.value ? props.canCancel ? '本次生成用时较长，可以继续等待或停止生成。' : '本次生成用时较长，草稿完成后会打开供你检查。'
    : '完成后先检查、编辑草稿，再加入学习路径。')
</script>

<template>
  <div class="learning-path-feedback">
    <section v-if="busy" class="learning-generation" :class="{ 'learning-generation-small': compact }" aria-label="学习路径生成进度">
      <div class="learning-generation-heading">
        <LearningTaskIndicator :stopping="cancelling" />
        <div v-learning-reveal="title" class="learning-generation-header" role="status" aria-atomic="true">
          <strong>{{ title }}</strong>
          <p>{{ sourceSummary }}</p>
        </div>
        <span class="learning-generation-elapsed" role="timer" aria-live="off">{{ elapsedLabel }}</span>
      </div>
      <ol v-if="!compact" class="learning-generation-steps" aria-label="生成步骤">
        <li v-for="(phase, index) in visiblePhases" :key="phase.key" :data-state="index < activeIndex ? 'done' : index === activeIndex ? 'current' : 'waiting'"
          :aria-current="index === activeIndex ? 'step' : undefined">
          <i :class="index < activeIndex ? 'ri-check-line' : index === activeIndex ? 'ri-record-circle-line' : 'ri-circle-line'" aria-hidden="true" />
          <span class="sr-only">{{ index < activeIndex ? '已完成' : index === activeIndex ? '进行中' : '待处理' }} · </span>
          {{ phase.label }}
        </li>
      </ol>
      <div class="learning-generation-footer">
        <p v-if="!compact || cancelling || slow">{{ hint }}</p>
        <button v-if="canCancel" type="button" class="learning-flow-secondary" :disabled="cancelling" @click="$emit('cancel')">
          {{ cancelling ? '正在停止…' : '停止生成' }}
        </button>
      </div>
    </section>
    <p v-else-if="cancelled" class="learning-generation-cancelled" role="status">已停止生成。填写的侧重点已保留。</p>
    <div v-if="error" class="learning-task-notice learning-task-notice--error" role="alert">
      <i class="ri-error-warning-line" aria-hidden="true" />
      <div>
        <strong>学习路径生成失败</strong>
        <p>填写的侧重点已保留，可以重新生成。</p>
        <details>
          <summary>查看失败原因</summary>
          <p>{{ error }}</p>
        </details>
      </div>
    </div>
    <div v-if="modelMissing && !busy" class="learning-task-notice">
      <i class="ri-information-line" aria-hidden="true" />
      <div>
        <strong>生成路径需要可用的聊天模型</strong>
        <RouterLink class="learning-task-link" :to="{ name: 'SettingsModels' }">配置模型 <i class="ri-arrow-right-line" aria-hidden="true" /></RouterLink>
      </div>
    </div>
  </div>
</template>

<style scoped>
.learning-generation {
  margin-top: 16px;
  padding: 20px;
  border: 1px solid var(--ui-border-card);
  border-radius: var(--ui-radius-card, 12px);
  background: var(--ui-bg-1);
}
.learning-generation-heading { --learning-indicator-size: 32px; display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; align-items: start; gap: 10px; }
.learning-generation-header { color: var(--ui-text-main); }
.learning-generation-header strong { display: block; font-size: 16px; line-height: 24px; font-weight: 650; overflow-wrap: anywhere; }
.learning-generation-elapsed { padding-top: 3px; color: var(--ui-text-sub); font-size: 11px; line-height: 18px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.learning-generation-header p, .learning-generation-footer p, .learning-generation-cancelled {
  margin: 5px 0 0;
  color: var(--ui-text-sub);
  font-size: 13px;
  line-height: 1.55;
}
.learning-generation-steps {
  display: grid;
  gap: 4px;
  margin: 16px 0;
  padding: 0;
  list-style: none;
}
.learning-generation-steps li {
  display: flex;
  min-height: 34px;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border-radius: var(--ui-radius-control, 8px);
  color: var(--ui-text-sub);
  font-size: 13px;
}
.learning-generation-steps i { font-size: 15px; }
.learning-generation-steps li { transition: color 160ms ease, background-color 160ms ease; }
.learning-generation-steps [data-state='done'] i { color: var(--ui-accent-text); animation: learning-step-complete 220ms cubic-bezier(.25, 1, .5, 1); }
.learning-generation-steps [data-state='current'] {
  background: var(--ui-accent-soft);
  color: var(--ui-accent-soft-text);
  font-weight: 650;
}
.learning-generation-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  border-block-start: 1px solid var(--ui-border-card);
  padding-top: 12px;
}
.learning-generation-footer p { margin: 0; }
.learning-generation-small { margin-top: 10px; padding: 12px; }
.learning-generation-small .learning-generation-heading { --learning-indicator-size: 24px; grid-template-columns: 24px minmax(0, 1fr); gap: 8px; }
.learning-generation-small .learning-generation-header p { margin-top: 4px; font-size: 12px; }
.learning-generation-small .learning-generation-header strong { font-size: 13px; line-height: 20px; }
.learning-generation-small .learning-generation-elapsed { grid-column: 2; padding: 0; }
.learning-generation-small .learning-generation-footer { flex-wrap: wrap; justify-content: flex-end; margin-top: 6px; padding-top: 6px; border: 0; }
.learning-generation-small .learning-generation-footer p { flex-basis: 100%; font-size: 12px; }
.learning-generation-cancelled { margin: 12px 0 0; }
@media (max-width: 600px) {
  .learning-generation-heading { grid-template-columns: var(--learning-indicator-size) minmax(0, 1fr); }
  .learning-generation-elapsed { grid-column: 2; padding: 0; }
  .learning-generation-footer { flex-wrap: wrap; }
}
@media (prefers-reduced-motion: reduce) {
  .learning-generation-steps li { transition: none; }
  .learning-generation-steps [data-state='done'] i { animation: none; }
}
</style>
