<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import LearningTooltip from './LearningTooltip.vue'

const props = defineProps({ image: { type: Object, required: true } })
const frame = props.image.parentElement
const minimumWidth = Math.min(96, props.image.naturalWidth)
const percent = ref(100)
const minimum = ref(0)
const outside = ref(false)
const drag = ref(null)
let observer

function measure() {
  if (!frame.clientWidth) return
  percent.value = Math.round(props.image.clientWidth / frame.clientWidth * 100)
  minimum.value = Math.min(percent.value, 50, Math.round(minimumWidth / frame.clientWidth * 100))
  outside.value = props.image.clientWidth < 64 && frame.parentElement.clientWidth - props.image.clientWidth >= 56
}

function resize(value) {
  props.image.style.width = `max(min(${minimumWidth}px, 50%), ${Math.max(0, Math.min(100, value))}%)`
}

function reset() {
  props.image.style.removeProperty('width')
}

function startDrag(event) {
  if (event.button !== 0 || !event.isPrimary) return
  event.preventDefault()
  drag.value = { pointerId: event.pointerId, start: event.clientX, width: props.image.clientWidth, original: props.image.style.width }
  event.currentTarget.setPointerCapture(event.pointerId)
}

function moveDrag(event) {
  if (drag.value?.pointerId !== event.pointerId || !frame.clientWidth) return
  const width = drag.value.width + 2 * (event.clientX - drag.value.start)
  resize(width / frame.clientWidth * 100)
}

function finishDrag(event) {
  if (drag.value?.pointerId !== event.pointerId) return
  if (event.type === 'pointercancel') props.image.style.width = drag.value.original
  drag.value = null
}

function onKeydown(event) {
  const steps = { ArrowLeft: -5, ArrowRight: 5, ArrowDown: -5, ArrowUp: 5 }
  if (Object.hasOwn(steps, event.key)) resize(percent.value + steps[event.key])
  else if (event.key === 'Home') resize(0)
  else if (event.key === 'End') resize(100)
  else if (event.key === '0' || event.key === 'Enter') reset()
  else return
  event.preventDefault()
  event.stopPropagation()
  measure()
}

onMounted(() => {
  observer = new ResizeObserver(measure)
  observer.observe(frame)
  observer.observe(props.image)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <LearningTooltip as="span" class="learning-image-width" :class="{ 'is-dragging': drag, 'is-outside': outside }" :active="!drag"
    label="拖动或按方向键调宽，双击或按 0 还原" role="slider" tabindex="0"
    :aria-label="`调整图片宽度：${image.alt}`" :aria-valuemin="minimum" :aria-valuenow="percent" :aria-valuemax="100"
    :aria-valuetext="`占图片最大显示宽度的 ${percent}%`" :data-width="`${percent}%`"
    @pointerdown="startDrag" @pointermove="moveDrag" @pointerup="finishDrag" @pointercancel="finishDrag" @lostpointercapture="finishDrag"
    @keydown="onKeydown" @click.stop.prevent @dblclick.stop.prevent="reset" />
</template>

<style>
.learning-document-image > .learning-image-width {
  position: sticky;
  inset-block: 52px 12px;
  display: grid;
  place-items: center;
  flex: 0 0 28px;
  height: 48px;
  margin-inline-start: -28px;
  cursor: ew-resize;
  touch-action: none;
  user-select: none;
  opacity: 0;
  pointer-events: none;
}
.learning-document-image > .learning-image-width.is-outside { transform: translateX(100%); }
.learning-document-image > img:hover + .learning-image-width,
.learning-document-image > .learning-image-width:hover,
.learning-document-image:focus-within > .learning-image-width,
.learning-document-image > .learning-image-width.is-dragging { opacity: 1; pointer-events: auto; }
.learning-document-image > .learning-image-width::before {
  content: '';
  width: 6px;
  height: 36px;
  border-radius: 999px;
  background: var(--ui-accent);
  box-shadow: 0 0 0 2px var(--learning-paper), 0 1px 5px #0004;
}
.learning-document-image > .learning-image-width:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: -2px; border-radius: 8px; }
.learning-document-image > .learning-image-width.is-dragging::after {
  content: attr(data-width);
  position: absolute;
  right: 100%;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--ui-bg-1);
  color: var(--ui-text-main);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
</style>
