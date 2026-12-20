<script setup>
import { computed, nextTick, onBeforeUnmount, ref, useAttrs, watch } from 'vue'
import { createLearningTooltipId, positionLearningTooltip } from '../utils/learningTooltipPosition.js'

defineOptions({ inheritAttrs: false })

const props = defineProps({
  label: { type: String, default: '' },
  as: { type: String, default: 'button' },
  tooltipId: { type: String, default: '' },
  active: { type: Boolean, default: true },
})
const attrs = useAttrs()
const triggerEl = ref(null)
const tooltipEl = ref(null)
const visible = ref(false)
const ready = ref(false)
const placement = ref('top')
const coordinates = ref({ left: '0px', top: '0px' })
const theme = ref({})
const tooltipId = props.tooltipId || createLearningTooltipId()
const text = computed(() => String(props.label || '').trim())
const describedBy = computed(() => [attrs['aria-describedby'], visible.value ? tooltipId : ''].filter(Boolean).join(' ') || undefined)
let timer = 0
let visibilityTimer = 0
let activeTrigger = null

function dismissOnPointerDown() { hide() }
function dismissOnKeydown(event) { if (event.key === 'Escape') hide() }
function dismissOnViewportChange() { hide() }

function hasVisibleText(trigger) {
  const walker = document.createTreeWalker(trigger, NodeFilter.SHOW_TEXT)
  let node
  while ((node = walker.nextNode())) {
    if (!node.nodeValue.trim()) continue
    const parent = node.parentElement
    if (!parent || parent.closest('[aria-hidden="true"], .sr-only')) continue
    const styles = getComputedStyle(parent)
    if (styles.display !== 'none' && styles.visibility !== 'hidden') return true
  }
  return false
}

async function show(event) {
  const trigger = event.currentTarget
  if (!props.active || !text.value || trigger.disabled || hasVisibleText(trigger)) return
  clearTimeout(timer)
  if (activeTrigger && activeTrigger !== trigger) hide()
  activeTrigger = trigger
  const delay = event.type === 'focus' ? 0 : 320
  timer = window.setTimeout(async () => {
    timer = 0
    if (activeTrigger !== trigger || !trigger.isConnected) return
    visible.value = true
    ready.value = false
    window.addEventListener('pointerdown', dismissOnPointerDown, true)
    window.addEventListener('keydown', dismissOnKeydown)
    window.addEventListener('scroll', dismissOnViewportChange, true)
    window.addEventListener('resize', dismissOnViewportChange)
    await nextTick()
    if (activeTrigger !== trigger || !tooltipEl.value) return

    const rect = trigger.getBoundingClientRect()
    const tooltipRect = tooltipEl.value.getBoundingClientRect()
    const viewport = { width: window.innerWidth, height: window.innerHeight }
    const preferredSide = viewport.width <= 1024 ? 'bottom' : 'top'
    const result = positionLearningTooltip(rect, tooltipRect, viewport, preferredSide)
    const styles = getComputedStyle(trigger)
    coordinates.value = { left: result.left, top: result.top }
    placement.value = result.placement
    theme.value = {
      backgroundColor: styles.getPropertyValue('--ui-bg-1').trim(),
      color: styles.getPropertyValue('--ui-text-main').trim(),
      borderColor: styles.getPropertyValue('--ui-control-border').trim() || styles.getPropertyValue('--ui-border-card').trim(),
      '--learning-tooltip-border': styles.getPropertyValue('--ui-control-border').trim() || styles.getPropertyValue('--ui-border-card').trim(),
      boxShadow: styles.getPropertyValue('--ui-shadow-popup').trim(),
    }
    ready.value = true
    monitorTriggerVisibility(trigger)
  }, delay)
}

function monitorTriggerVisibility(trigger) {
  if (visibilityTimer) window.clearTimeout(visibilityTimer)
  visibilityTimer = window.setTimeout(() => {
    visibilityTimer = 0
    if (activeTrigger !== trigger || !trigger.isConnected) { hide(); return }
    const rect = trigger.getBoundingClientRect()
    if (!rect.width || !rect.height || getComputedStyle(trigger).visibility === 'hidden') { hide(); return }
    monitorTriggerVisibility(trigger)
  }, 120)
}

function hide() {
  clearTimeout(timer)
  clearTimeout(visibilityTimer)
  timer = 0
  visibilityTimer = 0
  activeTrigger = null
  visible.value = false
  ready.value = false
  window.removeEventListener('pointerdown', dismissOnPointerDown, true)
  window.removeEventListener('keydown', dismissOnKeydown)
  window.removeEventListener('scroll', dismissOnViewportChange, true)
  window.removeEventListener('resize', dismissOnViewportChange)
}

function onPointerLeave(event) {
  if (document.activeElement !== event.currentTarget) hide()
}

function onBlur(event) {
  if (!event.currentTarget.matches(':hover')) hide()
}

function focus() { triggerEl.value?.focus() }
defineExpose({ focus })
watch(() => props.active, active => { if (!active) hide() })
onBeforeUnmount(hide)
</script>

<template>
  <component :is="as" ref="triggerEl" v-bind="$attrs" :title="undefined" :aria-describedby="describedBy"
    @pointerenter="show" @pointerleave="onPointerLeave" @focus="show" @blur="onBlur">
    <slot />
  </component>
  <Teleport to="body">
    <span v-if="visible" :id="tooltipId" ref="tooltipEl" role="tooltip" class="learning-tooltip"
      :class="[`learning-tooltip--${placement}`, { 'is-ready': ready }]"
      :style="{ ...coordinates, ...theme }">{{ text }}</span>
  </Teleport>
</template>

<style scoped>
.learning-tooltip {
  position: fixed;
  z-index: 1600;
  width: max-content;
  max-width: min(360px, calc(100vw - 24px));
  padding: 6px 9px;
  border: 1px solid var(--learning-tooltip-border, var(--ui-border-card));
  border-radius: 8px;
  background: var(--ui-bg-1);
  color: var(--ui-text-main);
  box-shadow: var(--ui-shadow-popup);
  font-size: 12px;
  line-height: 1.45;
  white-space: pre-line;
  overflow-wrap: anywhere;
  pointer-events: none;
  opacity: 0;
  transform: translateX(-50%);
}
.learning-tooltip.is-ready { opacity: 1; animation: learning-tooltip-in 100ms ease-out both; }
.learning-tooltip::after {
  position: absolute;
  left: 50%;
  width: 7px;
  height: 7px;
  border: 1px solid var(--learning-tooltip-border, currentColor);
  background: inherit;
  content: '';
  transform: translate(-50%, -50%) rotate(45deg);
}
.learning-tooltip--top::after { top: 100%; border-top: 0; border-left: 0; }
.learning-tooltip--bottom { transform: translateX(-50%); }
.learning-tooltip--bottom::after { top: 0; border-right: 0; border-bottom: 0; }
@keyframes learning-tooltip-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .learning-tooltip.is-ready { animation: none; } }
</style>
