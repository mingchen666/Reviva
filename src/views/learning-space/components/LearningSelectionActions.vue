<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import LearningTooltip from './LearningTooltip.vue'
const props = defineProps({ text: { type: String, default: '' }, anchor: { type: Object, default: null } })
const emit = defineEmits(['action', 'dismiss'])
const toolbar = ref(null)
const position = ref({ visibility: 'hidden' })
const actions = [
  { id: 'explain', label: '解释', title: '请导师解释所选内容', icon: 'ri-sparkling-line' },
  { id: 'ask', label: '提问', title: '围绕所选内容向导师提问', icon: 'ri-question-line' },
  { id: 'rewrite', label: '改写', title: '请导师改写所选内容，不会直接修改讲义', icon: 'ri-edit-2-line' },
  { id: 'learn', label: '拓展', title: '以所选内容创建学习节点', icon: 'ri-node-tree' },
]
let observer
function updatePosition() {
  const element = toolbar.value
  const anchor = props.anchor
  if (!element || !anchor) return
  const bounds = anchor.bounds || { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight }
  const left = Math.max(12, bounds.left + 8)
  const right = Math.min(window.innerWidth - 12, bounds.right - 8)
  const top = Math.max(12, bounds.top + 8)
  const bottom = Math.min(window.innerHeight - 12, bounds.bottom - 8)
  element.style.maxWidth = `${Math.max(0, right - left)}px`
  const rect = element.getBoundingClientRect()
  // Measure the rendered toolbar: labels, theme and wrapping can all change its size.
  const below = anchor.bottom + 8
  const above = anchor.top - rect.height - 8
  const y = below + rect.height <= bottom ? below : above >= top ? above
    : bottom - anchor.bottom >= anchor.top - top ? below : above
  position.value = {
    left: `${Math.max(left, Math.min(anchor.left, right - rect.width))}px`,
    top: `${Math.max(top, Math.min(y, bottom - rect.height))}px`,
    maxWidth: `${Math.max(0, right - left)}px`,
    visibility: 'visible',
  }
}
function dismiss(restoreFocus = false) { emit('dismiss', { restoreFocus }) }
function onOutsidePointer(event) {
  if (toolbar.value && !toolbar.value.contains(event.target)) dismiss()
}
function onSelectionChange() {
  if (!toolbar.value || toolbar.value.contains(document.activeElement)) return
  if (!window.getSelection()?.toString().trim()) dismiss()
}
function onDocumentKey(event) {
  if (!toolbar.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    dismiss(true)
  } else if (event.key === 'Tab' && !event.shiftKey && document.activeElement?.closest('.learning-lecture')) {
    event.preventDefault()
    toolbar.value.querySelector('button')?.focus()
  }
}
function cleanup() {
  observer?.disconnect()
  document.removeEventListener('pointerdown', onOutsidePointer, true)
  document.removeEventListener('selectionchange', onSelectionChange)
  document.removeEventListener('keydown', onDocumentKey, true)
  window.removeEventListener('resize', onResize)
}
function onResize() { if (toolbar.value) dismiss() }
watch(toolbar, element => {
  cleanup()
  if (!element) return
  observer = new ResizeObserver(updatePosition)
  observer.observe(element)
  document.addEventListener('pointerdown', onOutsidePointer, true)
  document.addEventListener('selectionchange', onSelectionChange)
  document.addEventListener('keydown', onDocumentKey, true)
  window.addEventListener('resize', onResize)
  updatePosition()
}, { flush: 'post' })
watch([() => props.text, () => props.anchor], async () => { await nextTick(); updatePosition() })
onBeforeUnmount(cleanup)
function onKey(event) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  const buttons = [...event.currentTarget.querySelectorAll('button')]
  const current = buttons.indexOf(document.activeElement)
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
    : (current + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
  event.preventDefault()
  buttons[index]?.focus()
}
</script>

<template>
  <Teleport defer to=".learning-space">
  <!-- Defer target lookup until the new workspace root enters DOM on route re-entry. -->
  <div v-if="text && anchor" ref="toolbar" class="learning-selection-actions" role="toolbar" aria-label="选中内容操作" aria-orientation="horizontal" :style="position" @pointerdown.prevent @keydown="onKey">
    <button v-for="action in actions" :key="action.id" type="button" :class="{ 'learning-selection-primary': action.id === 'explain', 'learning-selection-secondary': action.id === 'rewrite' }" :title="action.title" :aria-label="action.title" @click="emit('action', action.id)"><i :class="action.icon" aria-hidden="true" /><span>{{ action.label }}</span></button>
    <LearningTooltip label="关闭 · Esc" type="button" class="learning-selection-dismiss" aria-label="关闭选中内容操作" @click="dismiss(true)"><i class="ri-close-line" aria-hidden="true" /></LearningTooltip>
  </div>
  </Teleport>
</template>
