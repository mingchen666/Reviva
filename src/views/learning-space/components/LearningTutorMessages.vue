<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import md from '@/utils/markdown'
import LearningTutorMessage from './LearningTutorMessage.vue'
import { createMessageMarkdownCache, messageLayout, messageWindow } from '../utils/tutorMessages.js'

const props = defineProps({
  messages: { type: Array, default: () => [] },
  agents: { type: Array, default: () => [] },
  defaultAgentId: { type: String, default: '' },
  loadAttachment: { type: Function, default: null },
  open: Boolean,
  busy: Boolean,
  stopping: Boolean,
  hasMore: Boolean,
  loading: Boolean,
  loadingOlder: Boolean,
  error: { type: String, default: '' },
  olderError: { type: String, default: '' },
  editingMessageId: { type: String, default: '' },
  savingMessageEditId: { type: String, default: '' },
  messageEditError: { type: String, default: '' },
  starters: { type: Array, default: () => [] },
  hasNode: Boolean,
})
const emit = defineEmits(['load-older', 'retry-history', 'following', 'open-link', 'copy', 'edit', 'cancel-edit', 'save-edit', 'delete', 'retry', 'export-markdown', 'preview-image', 'draft-prompt'])
const scrollEl = ref(null)
const listEl = ref(null)
const following = ref(true)
const viewTop = ref(0)
const viewport = ref(500)
const heightsVersion = ref(0)
const heights = new Map()
const ids = computed(() => props.messages.map(message => ({ id: message.id, role: message.role })))
const offsets = computed(() => { heightsVersion.value; return messageLayout(ids.value, heights) })
const range = computed(() => messageWindow(offsets.value, following.value ? Math.max(0, offsets.value.at(-1) - viewport.value) : Math.max(0, viewTop.value - listTop), viewport.value))
const visible = computed(() => props.messages.slice(range.value.start, range.value.end))
const positions = computed(() => new Map(props.messages.map((message, index) => [message.id, index])))
// 重试和编辑都会让主进程删除该轮之后的消息，这里算出会被删掉的条数，供按钮提示和确认框使用。
function rowState(message) {
  const index = positions.value.get(message.id) ?? -1
  const total = props.messages.length
  if (message.role === 'user') return { canRetry: false, laterCount: Math.max(0, total - index - 2) }
  return { canRetry: index > 0 && props.messages[index - 1]?.role === 'user', laterCount: Math.max(0, total - index - 1) }
}
const renderMarkdown = createMessageMarkdownCache(text => md.render(text))
const agentName = message => props.agents.find(agent => agent.id === (message.agentId || props.defaultAgentId))?.name || '学习导师'
let listTop = 64, rowObserver, sizeObserver, frame = 0
let pendingAnchor, settledAnchor, expectedTop, previousWidth = 0, disposed = false
let interaction = 0, programmaticUntil = 0
let positioning = null
let latestFrame = 0, animatingToLatest = false

function readAnchor() {
  const el = scrollEl.value
  if (!el?.clientHeight) return null
  const { top, bottom } = el.getBoundingClientRect()
  const rows = [...el.querySelectorAll('[data-message-id]')]
  const row = rows.find(row => { const rect = row.getBoundingClientRect(); return rect.bottom > top + 4 && rect.top < bottom })
  return row ? { id: row.dataset.messageId, offset: row.getBoundingClientRect().top - top } : null
}
function setTop(top) {
  const el = scrollEl.value
  if (!el) return
  el.scrollTop = top
  expectedTop = el.scrollTop
  viewTop.value = el.scrollTop
}
function queueLayout(anchor = readAnchor()) {
  if (!props.open || disposed) return
  // During an explicit return, the virtual window follows the animation's
  // actual position. Height measurements may update its destination, but must
  // not snap the viewport to the newest row before the animation completes.
  if (animatingToLatest) return
  programmaticUntil = performance.now() + 120
  if (!following.value && !pendingAnchor) pendingAnchor = anchor
  const el = scrollEl.value
  if (el?.clientHeight) viewport.value = el.clientHeight
  if (pendingAnchor) {
    const index = ids.value.findIndex(message => message.id === pendingAnchor.id)
    if (index >= 0) viewTop.value = Math.max(0, offsets.value[index] + listTop - pendingAnchor.offset)
  }
  if (frame) return
  const version = interaction
  frame = requestAnimationFrame(async () => {
    frame = 0
    positioning = version
    try {
      await nextTick()
      if (disposed || version !== interaction || !props.open || !scrollEl.value?.clientHeight) return
      const el = scrollEl.value
      if (listEl.value) listTop = listEl.value.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop
      if (following.value) setTop(el.scrollHeight)
      else if (pendingAnchor) {
        const row = [...el.querySelectorAll('[data-message-id]')].find(row => row.dataset.messageId === pendingAnchor.id)
        // First align the estimated window, then compensate with actual Markdown
        // geometry. ResizeObserver repeats this for formulas, images and reflow.
        if (row) setTop(el.scrollTop + row.getBoundingClientRect().top - el.getBoundingClientRect().top - pendingAnchor.offset)
        else setTop(viewTop.value)
      }
      pendingAnchor = null
      settledAnchor = readAnchor()
    } finally {
      if (positioning === version) positioning = null
    }
  })
}
function cancelLatestScroll() {
  cancelAnimationFrame(latestFrame)
  latestFrame = 0
  animatingToLatest = false
}
function scrollToLatest({ behavior = 'auto' } = {}) {
  ++interaction
  cancelAnimationFrame(frame); frame = 0
  cancelLatestScroll()
  pendingAnchor = null
  const el = scrollEl.value
  if (behavior === 'smooth' && el?.clientHeight && props.open && !matchMedia('(prefers-reduced-motion: reduce)').matches && el.scrollHeight - el.clientHeight - el.scrollTop > 2) {
    const from = el.scrollTop
    const started = performance.now()
    const duration = Math.min(420, Math.max(260, (el.scrollHeight - el.clientHeight - from) / 8))
    following.value = false
    animatingToLatest = true
    emit('following', true)
    const step = now => {
      latestFrame = 0
      if (disposed || !props.open || scrollEl.value !== el) { cancelLatestScroll(); return }
      const progress = Math.min(1, (now - started) / duration)
      const eased = 1 - (1 - progress) ** 3
      setTop(from + (Math.max(0, el.scrollHeight - el.clientHeight) - from) * eased)
      if (progress < 1) latestFrame = requestAnimationFrame(step)
      else {
        animatingToLatest = false
        following.value = true
        queueLayout(null)
      }
    }
    latestFrame = requestAnimationFrame(step)
    return
  }
  following.value = true
  emit('following', true)
  queueLayout(null)
}
function onScroll(event) {
  const el = scrollEl.value
  if (!el || !props.open) return
  // Native scroll events also fire for our own anchor compensation and for
  // clamping after a virtual spacer shrinks. They must not turn following off.
  // Real wheel/key/touch/scrollbar input clears this short guard immediately.
  // DOM clamping can arrive after the time guard on a busy renderer. Keep the
  // scheduled placement authoritative until it finishes; real input cancels it.
  if (event.isTrusted && (animatingToLatest || frame || positioning === interaction || performance.now() < programmaticUntil)) return
  if (event.isTrusted && expectedTop != null && Math.abs(el.scrollTop - expectedTop) < 2) { expectedTop = null; return }
  viewTop.value = el.scrollTop
  expectedTop = null
  ++interaction
  cancelAnimationFrame(frame); frame = 0
  pendingAnchor = null
  following.value = el.scrollHeight - el.scrollTop - el.clientHeight < 64
  emit('following', following.value)
  settledAnchor = readAnchor()
  nextTick(() => { if (!disposed && !frame && !pendingAnchor) settledAnchor = readAnchor() })
  // Auto-load only after an actual scroll. A short first page must never drain
  // an entire conversation through an always-visible observer sentinel.
  if (el.scrollTop < 100 && props.hasMore && !props.loadingOlder && !props.olderError) emit('load-older')
}
function interrupt(event) {
  if (event.type === 'keydown' && !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) return
  cancelLatestScroll()
  ++interaction; pendingAnchor = null; expectedTop = null; programmaticUntil = 0
  cancelAnimationFrame(frame); frame = 0
  following.value = false
  emit('following', false)
}
watch(ids, () => queueLayout(), { flush: 'pre' })
watch(() => props.busy, () => queueLayout(), { flush: 'post' })
watch(() => props.open, open => {
  if (open) nextTick(() => queueLayout())
  else if (animatingToLatest) { cancelLatestScroll(); emit('following', false) }
})
watch(visible, async () => {
  await nextTick()
  if (disposed) return
  rowObserver?.disconnect()
  for (const row of listEl.value?.querySelectorAll('[data-message-id]') || []) rowObserver?.observe(row)
}, { flush: 'post' })
onMounted(() => {
  rowObserver = new ResizeObserver(entries => {
    if (!props.open || !scrollEl.value?.clientHeight) return
    const anchor = pendingAnchor || settledAnchor || readAnchor()
    let changed = false
    for (const entry of entries) {
      const height = entry.borderBoxSize?.[0]?.blockSize || entry.target.getBoundingClientRect().height
      const id = entry.target.dataset.messageId
      if (height > 0 && Math.abs(height - (heights.get(id) || 0)) > 0.5) { heights.set(id, height); changed = true }
    }
    if (changed) { ++heightsVersion.value; queueLayout(anchor) }
  })
  sizeObserver = new ResizeObserver(entries => {
    const { width, height } = entries[0].contentRect
    if (!width || !height) return
    const anchor = pendingAnchor || settledAnchor || readAnchor()
    viewport.value = scrollEl.value.clientHeight
    if (previousWidth && Math.abs(width - previousWidth) > 1) { heights.clear(); ++heightsVersion.value }
    previousWidth = width
    queueLayout(anchor)
    for (const row of listEl.value?.querySelectorAll('[data-message-id]') || []) rowObserver.observe(row)
  })
  sizeObserver.observe(scrollEl.value)
  for (const row of listEl.value?.querySelectorAll('[data-message-id]') || []) rowObserver.observe(row)
  queueLayout()
})
onBeforeUnmount(() => {
  disposed = true
  cancelAnimationFrame(frame)
  cancelLatestScroll()
  rowObserver?.disconnect(); sizeObserver?.disconnect()
})
function focusLog() { scrollEl.value?.focus({ preventScroll: true }) }
defineExpose({ scrollToLatest, focusLog })
</script>

<template>
  <div ref="scrollEl" role="log" aria-label="目标导师对话" aria-live="off" tabindex="0" class="tutor-message-scroll thin-scroll relative min-h-0 flex-1 overflow-y-auto px-5 py-5" @scroll.passive="onScroll" @wheel.passive="interrupt" @touchstart.passive="interrupt" @pointerdown.passive="interrupt" @keydown="interrupt">
    <div v-if="loading && !messages.length" role="status" class="tutor-muted py-8 text-center text-xs"><i class="ri-loader-4-line mr-1 animate-spin" />正在加载对话…</div>
    <div v-if="error" role="status" class="tutor-muted mb-4 rounded-lg border p-3 text-xs leading-5">{{ error }}<button type="button" class="tutor-retry-link ml-2 underline underline-offset-2" @click="emit('retry-history')">重新加载</button></div>
    <div v-if="!loading && !error && !messages.length" class="tutor-empty-state">
      <span class="tutor-empty-badge" aria-hidden="true"><i class="ri-sparkling-2-line" /></span>
      <h3>把不明白的地方，聊明白</h3>
      <p>{{ hasNode ? '导师会结合当前知识点与资料回应，选中讲义里的文字也能直接提问。' : '导师会结合当前学习目标与已关联资料回应，随时追问、要例子或检查理解。' }}</p>
      <div v-if="starters.length" class="tutor-starters" role="group" aria-label="提问建议">
        <button
          v-for="prompt in starters"
          :key="prompt.label"
          type="button"
          class="tutor-starter-chip"
          @click="emit('draft-prompt', prompt.text)"
        >
          <span>{{ prompt.label }}</span>
          <i class="ri-arrow-right-up-line" aria-hidden="true" />
        </button>
      </div>
    </div>
    <div v-if="messages.length && (hasMore || loadingOlder || olderError || messages.length >= 15)" class="tutor-history-control flex h-11 items-center justify-center gap-2 text-center text-xs">
      <span v-if="loadingOlder" role="status" class="tutor-muted"><i class="ri-loader-4-line mr-1 animate-spin" />正在加载更早消息…</span>
      <button v-else-if="olderError" type="button" class="tutor-history-button rounded-lg px-3 py-2" :title="olderError" @click="emit('load-older')">加载失败，点击重试</button>
      <button v-else-if="hasMore" type="button" class="tutor-history-button rounded-lg px-3 py-2" @click="emit('load-older')"><i class="ri-arrow-up-line mr-1" />加载更早消息</button>
      <span v-else class="tutor-muted">已到对话开头</span>
    </div>
    <div ref="listEl" :data-loaded-count="messages.length" :data-rendered-count="visible.length">
      <div v-if="range.before" aria-hidden="true" :style="{ height: `${range.before}px` }" />
      <LearningTutorMessage v-for="chatMessage in visible" :key="chatMessage.id" :message="chatMessage" :agent-name="agentName(chatMessage)" :streaming="busy && chatMessage.role === 'assistant' && chatMessage.id === messages.at(-1)?.id" :stopping="stopping" :busy="busy" :can-retry="rowState(chatMessage).canRetry" :later-count="rowState(chatMessage).laterCount" :render-markdown="renderMarkdown" :load-attachment="loadAttachment" :editing="editingMessageId === chatMessage.id" :edit-saving="savingMessageEditId === chatMessage.id" :edit-error="editingMessageId === chatMessage.id ? messageEditError : ''" @open-link="emit('open-link', $event)" @copy="emit('copy', $event)" @edit="emit('edit', $event)" @cancel-edit="emit('cancel-edit', $event)" @save-edit="emit('save-edit', $event)" @delete="emit('delete', $event)" @retry="emit('retry', $event)" @export-markdown="emit('export-markdown', $event)" @preview-image="emit('preview-image', $event)" />
      <div v-if="range.after" aria-hidden="true" :style="{ height: `${range.after}px` }" />
    </div>
    <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ loadingOlder ? '正在加载历史消息' : busy ? (stopping ? '正在停止生成' : '导师正在回复') : `${messages.length} 条消息已加载` }}</div>
  </div>
</template>

<style scoped>
.tutor-message-scroll { overflow-anchor: none; scrollbar-gutter: stable; }
.tutor-muted { color: var(--ui-text-sub); }
.tutor-empty-state {
  box-sizing: border-box;
  display: grid;
  min-height: 100%;
  align-content: center;
  justify-items: center;
  gap: 10px;
  padding: 24px 12px;
  text-align: center;
}
.tutor-empty-badge {
  display: grid;
  width: 42px;
  height: 42px;
  place-items: center;
  color: var(--ui-accent-soft-text);
  font-size: 28px;
}
.tutor-empty-state h3 { margin: 2px 0 0; color: var(--ui-text-main); font-size: 15px; font-weight: 650; }
.tutor-empty-state p { max-width: 24em; margin: 0; color: var(--ui-text-sub); font-size: 12.5px; line-height: 1.7; }
.tutor-starters { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 6px; }
.tutor-starter-chip {
  display: inline-flex;
  min-height: 32px;
  align-items: center;
  gap: 5px;
  padding: 0 12px;
  border: 1px solid var(--ui-border-card);
  border-radius: 999px;
  background: var(--learning-paper);
  color: var(--ui-text-main);
  font-size: 12px;
  font-weight: 500;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}
.tutor-starter-chip:hover { border-color: var(--ui-accent-soft-border); background: var(--ui-accent-soft); color: var(--ui-accent-soft-text); }
.tutor-starter-chip:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }
.tutor-starter-chip i { font-size: 13px; color: var(--ui-accent-text); }
.tutor-history-button { border: 1px solid var(--ui-border-card); background: var(--learning-paper); color: var(--ui-accent-text); }
.tutor-history-button:hover { border-color: var(--ui-accent-soft-border); background: var(--ui-accent-soft); color: var(--ui-accent-soft-text); }
.tutor-retry-link { color: var(--ui-accent-text); }
</style>
