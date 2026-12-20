<script setup>
import { computed, ref } from 'vue'
import { trapLearningFocus } from '../utils/learningFocus.js'
import LearningPathFeedback from './LearningPathFeedback.vue'
import LearningTooltip from './LearningTooltip.vue'

const props = defineProps({
  nodes: { type: Array, required: true },
  selectedNodeId: { type: String, default: '' },
  visible: Boolean,
  covered: Boolean,
  overlay: Boolean,
  isDark: Boolean,
  fieldClass: { type: String, default: '' },
  generation: { type: Object, required: true },
  request: { type: String, default: '' },
  pendingAction: { type: String, default: '' },
  pathWidth: { type: Number, default: 224 },
})
const emit = defineEmits(['update:request', 'prepare', 'cancel', 'add-node', 'select', 'move', 'manage-relations', 'resize-width'])
const pathRequest = computed({ get: () => props.request, set: value => emit('update:request', value) })
const completedNodes = computed(() => props.nodes.filter(node => node.status === 'completed').length)
const goalProgress = computed(() => props.nodes.length ? Math.round(completedNodes.value / props.nodes.length * 100) : 0)
const resizing = ref(null)
function focusCurrent() { (document.querySelector('#learning-path [aria-current="step"]') || document.querySelector('#learning-path .learning-path-link'))?.focus() }
defineExpose({ focusCurrent })
function onOverlayKeydown(event) { if (props.overlay && !event.defaultPrevented) trapLearningFocus(event.currentTarget, event) }
function startResize(event) {
  if (props.overlay || event.button !== 0 || !event.isPrimary) return
  event.preventDefault()
  event.currentTarget.setPointerCapture(event.pointerId)
  resizing.value = { pointerId: event.pointerId, startX: event.clientX }
}
function moveResize(event) {
  if (resizing.value?.pointerId !== event.pointerId) return
  emit('resize-width', event.clientX - resizing.value.startX)
  resizing.value.startX = event.clientX
}
function finishResize(event) {
  if (resizing.value?.pointerId !== event.pointerId) return
  const handle = event.currentTarget
  resizing.value = null
  if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId)
}
function resizeWithKey(event) {
  const next = { ArrowLeft: props.pathWidth - 24, ArrowRight: props.pathWidth + 24, Home: 180, End: 320 }[event.key]
  if (next == null) return
  event.preventDefault()
  emit('resize-width', next - props.pathWidth)
}
</script>

<template>
  <aside id="learning-path" v-show="visible && nodes.length" :inert="!visible || !nodes.length || covered || undefined" :aria-hidden="!visible || !nodes.length || covered" :role="overlay ? 'dialog' : undefined" :aria-modal="overlay ? 'true' : undefined" tabindex="-1" aria-label="学习路径" class="learning-path relative flex shrink-0 flex-col" :class="{ 'learning-path--overlay': overlay, 'is-resizing': resizing }" :style="overlay ? undefined : { width: `${pathWidth}px` }" @keydown="onOverlayKeydown">
    <div class="learning-path-header">
      <div class="learning-path-heading">
        <h2>学习路径</h2>
        <LearningTooltip label="新增学习节点" type="button" class="learning-quiet-button learning-icon-button" aria-label="新增学习节点" @click="emit('add-node')"><i class="ri-add-line" aria-hidden="true" /></LearningTooltip>
      </div>
      <div v-if="nodes.length" class="learning-goal-progress">
        <div role="progressbar" aria-label="学习进度" :aria-valuenow="goalProgress" :aria-valuetext="completedNodes + ' / ' + nodes.length + ' 个知识点已完成'" aria-valuemin="0" aria-valuemax="100" class="learning-goal-progress-track"><div :style="{ width: goalProgress + '%' }" /></div>
        <span aria-hidden="true">{{ completedNodes }} / {{ nodes.length }} 已完成</span>
      </div>
    </div>

    <div class="learning-path-list thin-scroll min-h-0 flex-1 overflow-y-auto">
      <div
        v-for="(node, index) in nodes"
        :key="node.id"
        class="learning-path-row"
        :class="{
          'is-current': node.id === selectedNodeId,
          'is-completed': node.status === 'completed',
          'is-in-progress': node.status === 'in_progress',
          'is-not-started': node.status !== 'completed' && node.status !== 'in_progress',
        }"
        :data-status="node.status || 'not_started'"
      >
        <button type="button" class="learning-path-link" :aria-current="node.id === selectedNodeId ? 'step' : undefined" :aria-label="node.title" :aria-description="node.status === 'completed' ? '已完成' : node.status === 'in_progress' ? '学习中' : '未开始'" @click="emit('select', node)">
          <span class="learning-path-number" aria-hidden="true">
            <i v-if="node.status === 'completed'" class="ri-check-line" />
            <template v-else>{{ String(index + 1).padStart(2, '0') }}</template>
          </span>
          <span class="min-w-0 flex-1">
            <span class="learning-path-title" :title="node.title">{{ node.id === selectedNodeId ? '当前知识点' : node.title }}</span>
            <span class="learning-path-meta">
              <span v-if="node.status === 'completed'" class="learning-path-status learning-path-status--completed">已完成</span>
              <span v-else-if="node.status === 'in_progress'" class="learning-path-status learning-path-status--active">学习中</span>
              <span v-else class="learning-path-status learning-path-status--not-started">未开始</span>
              <span v-if="node.is_branch" class="learning-path-branch"><i class="ri-node-tree" aria-hidden="true" />拓展分支</span>
            </span>
          </span>
        </button>
        <span class="learning-path-actions">
          <LearningTooltip :label="`上移 ${node.title}`" type="button" :disabled="index === 0 || !!pendingAction" :aria-label="`上移 ${node.title}`" @click="emit('move', node, -1)"><i class="ri-arrow-up-s-line" aria-hidden="true" /></LearningTooltip>
          <LearningTooltip :label="`下移 ${node.title}`" type="button" :disabled="index === nodes.length - 1 || !!pendingAction" :aria-label="`下移 ${node.title}`" @click="emit('move', node, 1)"><i class="ri-arrow-down-s-line" aria-hidden="true" /></LearningTooltip>
        </span>
      </div>

    </div>

    <div class="learning-path-footer">
      <details v-if="nodes.length" class="group">
        <summary class="learning-quiet-button flex w-full cursor-pointer list-none justify-between">
          <span class="flex items-center gap-2"><i class="ri-sparkling-line text-accent" aria-hidden="true" />生成路径草稿</span>
          <span v-if="generation.busy || generation.error" class="group-open:hidden">{{ generation.busy ? '生成中' : '失败' }}</span>
          <i class="ri-arrow-down-s-line transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div class="pt-2">
          <input v-model="pathRequest" class="learning-field text-xs" :class="fieldClass" maxlength="5000" placeholder="可选：补充路径侧重点" aria-label="路径规划要求" :disabled="generation.busy" />
          <p class="mt-2 text-xs leading-5" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">确认后追加到现有路径。</p>
          <button type="button" class="learning-submit-button mt-2 w-full" :aria-busy="generation.busy" :disabled="generation.busy || !!pendingAction || generation.needsReload || !generation.hasModel" @click="emit('prepare')">
            {{ generation.error ? '重新检查需求' : '整理本次需求' }}
          </button>
          <LearningPathFeedback compact :busy="generation.busy" :progress="generation.progress" :model-missing="!generation.hasModel" :error="generation.error"
            :cancelling="generation.cancelling" :cancelled="generation.cancelled" :can-cancel="generation.canCancel" @cancel="emit('cancel')" />
        </div>
      </details>
      <button type="button" class="learning-quiet-button w-full" :disabled="nodes.length < 2 || !!pendingAction" @click="emit('manage-relations')"><i class="ri-git-merge-line" aria-hidden="true" />编辑依赖关系</button>
    </div>
    <div v-if="!overlay" class="learning-path-resizer" role="separator" aria-label="调整学习路径宽度" aria-orientation="vertical" :aria-valuemin="180" :aria-valuemax="320" :aria-valuenow="pathWidth" tabindex="0" title="拖动调整学习路径宽度，← → 微调，Home / End 最窄 / 最宽" @pointerdown="startResize" @pointermove="moveResize" @pointerup="finishResize" @pointercancel="finishResize" @lostpointercapture="finishResize" @keydown="resizeWithKey" />
  </aside>
</template>

<style scoped>
.learning-path-resizer { position: absolute; z-index: 30; top: 0; right: -8px; bottom: 0; width: 18px; cursor: col-resize; touch-action: none; user-select: none; }
.learning-path-resizer::after { position: absolute; top: 0; right: 7px; bottom: 0; width: 4px; border: 1px solid var(--ui-border-card); border-radius: 999px; background: var(--ui-border-card); content: ''; opacity: .72; transition: opacity 160ms ease, background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease; }
.learning-path-resizer:hover::after, .learning-path-resizer:focus-visible::after, .is-resizing .learning-path-resizer::after { border-color: color-mix(in srgb, var(--ui-accent) 68%, var(--ui-border-card)); background: color-mix(in srgb, var(--ui-accent) 68%, var(--learning-paper)); opacity: 1; box-shadow: 0 0 0 1px color-mix(in srgb, var(--ui-accent) 10%, transparent); }
</style>
