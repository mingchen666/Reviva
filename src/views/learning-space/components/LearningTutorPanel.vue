<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { clampTutorWidth, defaultTutorWidth, tutorWidthBounds } from '../utils/tutorLayout'
import { teachingModeLabel } from '../utils/teachingModes'
import { createAttachmentCache } from '../utils/tutorMessages.js'
import { formatAttachmentSize, MAX_TUTOR_IMAGES } from '../utils/tutorAttachments.js'
import { tutorMessageLimitError } from '../utils/tutorMessageLimits.js'
import { trapLearningFocus } from '../utils/learningFocus.js'
import LearningTooltip from './LearningTooltip.vue'
import LearningTutorSettingsDialog from './LearningTutorSettingsDialog.vue'
import LearningTutorMessages from './LearningTutorMessages.vue'
import LearningTutorSessions from './LearningTutorSessions.vue'
import LearningTutorImagePreview from './LearningTutorImagePreview.vue'

const props = defineProps({
  open: Boolean,
  compact: Boolean,
  goal: { type: Object, required: true },
  node: { type: Object, default: null },
  agents: { type: Array, default: () => [] },
  messages: { type: Array, default: () => [] },
  historyKey: { type: String, default: '' },
  historyHasMore: Boolean,
  historyLoading: Boolean,
  historyLoadingOlder: Boolean,
  historyError: { type: String, default: '' },
  historyOlderError: { type: String, default: '' },
  busy: Boolean,
  sessionsBusy: Boolean,
  sessionsError: { type: String, default: '' },
  stopping: Boolean,
  canStop: { type: Boolean, default: true },
  pathOpen: { type: Boolean, default: true },
  pathWidth: { type: Number, default: 224 },
  modelValue: { type: String, default: '' },
  agentId: { type: String, default: '' },
  teachingMode: { type: String, default: '' },
  attachments: { type: Array, default: () => [] },
  composerError: { type: String, default: '' },
  readAttachment: { type: Function, default: null },
  editingMessageId: { type: String, default: '' },
  savingMessageEditId: { type: String, default: '' },
  messageEditError: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue', 'update:agentId', 'update:teachingMode', 'send', 'draft-prompt', 'stop', 'open-link', 'load-older', 'retry-history', 'session-action', 'add-attachment', 'remove-attachment', 'paste', 'drop-files', 'dismiss-error', 'dismiss-compact', 'copy', 'edit', 'cancel-edit', 'save-edit', 'delete', 'retry', 'export-markdown'])
const panelEl = ref(null)
const inputEl = ref(null)
const messageListEl = ref(null)
const settingsButtonEl = ref(null)
const sessionTriggerEl = ref(null)
const settingsOpen = ref(false)
const historyOpen = ref(false)
const dropActive = ref(false)
let dropDepth = 0
const workspaceWidth = ref(1200)
const preferredWidth = ref(null)
const dragging = ref(false)
const followingLatest = ref(true)
const previewImage = ref(null)
const loadAttachment = shallowRef(null)
const widthPathOpen = computed(() => !props.compact && props.pathOpen)
const minReadingSpace = computed(() => props.compact ? 24 : undefined)
const bounds = computed(() => tutorWidthBounds(workspaceWidth.value, widthPathOpen.value, props.pathWidth, minReadingSpace.value))
const width = computed(() => {
  if (preferredWidth.value != null) return clampTutorWidth(preferredWidth.value, workspaceWidth.value, widthPathOpen.value, props.pathWidth, minReadingSpace.value)
  return defaultTutorWidth(workspaceWidth.value, widthPathOpen.value, props.pathWidth, minReadingSpace.value)
})
const activeSessions = computed(() => (props.goal.sessions || []).filter(item => !item.archived))
const activeSessionTitle = computed(() => activeSessions.value.find(item => item.conversation_id === props.goal.conversation_id)?.title || '学习对话')
const currentMode = computed(() => teachingModeLabel(props.teachingMode || props.goal.teaching_mode))
const agentName = id => props.agents.find(agent => agent.id === id)?.name || '学习导师'
const currentAgent = computed(() => agentName(props.agentId || props.goal.default_agent_id))
const sourcesOnly = computed(() => (props.goal.web_search_policy || (props.goal.learning_mode === 'review' ? 'sources_only' : 'on_demand')) === 'sources_only')
const attachmentBytes = computed(() => props.attachments.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0))
const messageLimitError = computed(() => tutorMessageLimitError(props.modelValue.trim()))
const visibleComposerError = computed(() => messageLimitError.value || props.composerError)
const showStarters = computed(() => !props.messages.length && !props.busy && !props.historyLoading && !props.historyError && !props.sessionsBusy)
const starterPrompts = computed(() => props.node ? [
  { label: '举个例子', text: '请用一个具体例子解释「' + props.node.title + '」。' },
  { label: '检查理解', text: '请围绕「' + props.node.title + '」问我一个问题，等我回答后再帮我检查理解。' },
] : [
  { label: '从哪里开始？', text: '请根据当前目标推荐一个可以马上开始的学习步骤。' },
])
const sendBlockedReason = computed(() => {
  if (messageLimitError.value) return messageLimitError.value
  if (props.historyLoading) return '正在加载对话，加载完成后可以发送'
  if (props.historyError && !props.messages.length) return '对话没有加载成功，请先重新加载'
  if (props.sessionsBusy) return '会话正在更新，请稍候'
  if (!props.modelValue.trim() && !props.attachments.length) return '输入问题或添加图片后发送'
  return ''
})
const attachmentKey = computed(() => `${props.historyKey}|${props.goal.id}`)
let observer
let resizeDrag = null

function focusInput(atEnd = false) {
  const input = inputEl.value
  if (!input) return
  input.focus()
  if (atEnd) input.setSelectionRange(input.value.length, input.value.length)
}
function onCompactKeydown(event) {
  if (!props.compact || !props.open || event.defaultPrevented) return
  trapLearningFocus(panelEl.value, event)
}
function openSettings() {
  if (props.busy || props.sessionsBusy) return
  settingsButtonEl.value?.focus()
  settingsOpen.value = true
}
function openHistory() {
  if (props.busy) return
  historyOpen.value = true
}
function closeHistory() {
  historyOpen.value = false
  nextTick(() => sessionTriggerEl.value?.focus())
}
function toggleHistory() {
  if (historyOpen.value) closeHistory()
  else openHistory()
}
function createNewSession() {
  if (props.busy || props.sessionsBusy) return
  emit('session-action', 'createSession')
}
function onComposerDragEnter(event) {
  if (!event.dataTransfer?.types?.includes('Files')) return
  dropDepth += 1
  dropActive.value = true
}
function onComposerDragLeave(event) {
  if (!event.dataTransfer?.types?.includes('Files')) return
  dropDepth = Math.max(0, dropDepth - 1)
  if (dropDepth === 0) dropActive.value = false
}
function onComposerDrop(event) {
  dropDepth = 0
  dropActive.value = false
  const files = [...(event.dataTransfer?.files || [])]
  if (!files.length) return
  event.preventDefault()
  emit('drop-files', files)
}
function applySettings(settings) {
  emit('update:agentId', settings.agentId)
  emit('update:teachingMode', settings.teachingMode)
}
function updateInputHeight() {
  const input = inputEl.value
  if (!input) return
  input.style.height = 'auto'
  input.style.height = `${Math.min(160, Math.max(42, input.scrollHeight))}px`
}
function onInput(event) {
  emit('update:modelValue', event.target.value)
  if (props.composerError) emit('dismiss-error')
  updateInputHeight()
}
function submit() {
  if (props.busy || sendBlockedReason.value) return
  followingLatest.value = true
  emit('send')
  scrollToLatest()
}
function onEnter(event) {
  if (event.isComposing || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return
  event.preventDefault()
  submit()
}
function startResize(event) {
  if (event.button !== 0 || !event.isPrimary) return
  event.preventDefault()
  event.currentTarget.setPointerCapture(event.pointerId)
  resizeDrag = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startWidth: width.value,
  }
  dragging.value = true
}
function resize(event) {
  if (resizeDrag?.pointerId !== event.pointerId) return
  preferredWidth.value = clampTutorWidth(resizeDrag.startWidth + resizeDrag.startX - event.clientX, workspaceWidth.value, widthPathOpen.value, props.pathWidth, minReadingSpace.value)
}
function finishResize(event) {
  if (resizeDrag?.pointerId !== event.pointerId) return
  const handle = event.currentTarget
  resizeDrag = null
  dragging.value = false
  if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId)
}
function resizeWithKey(event) {
  const next = { ArrowLeft: width.value + 24, ArrowRight: width.value - 24, Home: bounds.value.min, End: bounds.value.max }[event.key]
  if (next == null) return
  event.preventDefault()
  preferredWidth.value = clampTutorWidth(next, workspaceWidth.value, widthPathOpen.value, props.pathWidth, minReadingSpace.value)
}
function scrollToLatest(behavior = 'auto') {
  if (document.activeElement?.closest('.tutor-latest')) messageListEl.value?.focusLog()
  followingLatest.value = true
  messageListEl.value?.scrollToLatest({ behavior })
}
function focusLog() { messageListEl.value?.focusLog() }
// 图片缓存按目标和会话隔离；目标对象刷新但 ID 不变时不重建，避免已显示的图片重新读取。
watch(attachmentKey, () => {
  previewImage.value = null
  const goalId = props.goal.id
  const read = props.readAttachment
  const cache = read ? createAttachmentCache(id => read(goalId, id)) : null
  loadAttachment.value = cache ? id => cache.load(id) : null
}, { immediate: true })
async function showStoredImage(image) {
  previewImage.value = { ...image, dataUrl: '', error: '', loading: true }
  try {
    if (!loadAttachment.value) throw new Error('当前无法读取图片附件')
    const result = await loadAttachment.value(image.id)
    if (previewImage.value?.id === image.id) previewImage.value = { ...image, ...result, loading: false }
  } catch (error) {
    if (previewImage.value?.id === image.id) previewImage.value = { ...image, loading: false, error: error.message || '图片读取失败' }
  }
}
function openPreview({ image }) { previewImage.value = { ...image } }
function retryPreview() { if (previewImage.value?.id) showStoredImage(previewImage.value) }
function openLink(event) {
  const href = event.target?.closest?.('a')?.getAttribute('href') || ''
  if (!href.startsWith('reviva-source://attachment')) { emit('open-link', event); return }
  event.preventDefault()
  let goalId = '', id = ''
  try { const url = new URL(href); goalId = url.searchParams.get('goal') || ''; id = url.searchParams.get('id') || '' } catch { /* 下面按无效链接处理 */ }
  if (!id) { previewImage.value = { id: 'invalid', name: '图片附件', error: '图片引用无效，请从原消息中的图片打开。' }; return }
  if (goalId !== props.goal.id) { previewImage.value = { id, name: '图片附件', error: '这张图片不属于当前学习目标。' }; return }
  showStoredImage({ id, name: event.target.closest('a').textContent.replace(/^图片附件\s*·\s*/, '').trim() || '图片附件' })
}
watch(() => props.historyKey, () => { settingsOpen.value = false; followingLatest.value = true })
watch(() => props.goal.id, () => { historyOpen.value = false })
watch(() => props.modelValue, () => nextTick(updateInputHeight))
watch(() => props.open, async open => {
  await nextTick()
  if (open) {
    if (followingLatest.value) scrollToLatest()
    updateInputHeight()
  } else {
    settingsOpen.value = false
    historyOpen.value = false
  }
})
onMounted(() => {
  observer = new ResizeObserver(entries => { workspaceWidth.value = entries[0].contentRect.width })
  if (panelEl.value?.parentElement) observer.observe(panelEl.value.parentElement)
  updateInputHeight()
  scrollToLatest()
})
onBeforeUnmount(() => observer?.disconnect())
defineExpose({ focusInput, focusLog })
</script>

<template>
  <aside id="learning-tutor" ref="panelEl" class="learning-tutor relative flex min-h-0 shrink-0 flex-col" :class="{ 'is-resizing': dragging, 'learning-tutor--compact': compact }" :style="{ width: `${width}px` }" :role="compact && open ? 'dialog' : undefined" :aria-modal="compact && open ? 'true' : undefined" :tabindex="compact ? -1 : undefined" aria-label="学习导师" @keydown="onCompactKeydown">
    <div id="learning-tutor-content" class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <header class="tutor-header">
        <div class="tutor-header-main">
          <i class="ri-sparkling-2-line tutor-heading-icon" aria-hidden="true" />
          <h2>学习导师</h2>
          <div class="tutor-context" :aria-label="node ? '正在学习：' + node.title : '当前学习目标：' + goal.name" :title="node ? '正在学习：' + node.title : '当前学习目标：' + goal.name"><i :class="node ? 'ri-book-open-line' : 'ri-compass-3-line'" aria-hidden="true" /><span class="tutor-context-title truncate">{{ node?.title || goal.name }}</span></div>
          <p id="learning-tutor-mode-summary" class="sr-only">{{ currentAgent + ' · ' + currentMode }}<span v-if="agentId || teachingMode"> · 仅本轮</span></p>
          <LearningTooltip id="learning-tutor-settings" ref="settingsButtonEl" :label="currentAgent + ' · ' + currentMode + (agentId || teachingMode ? ' · 仅本轮' : '') + '\n' + (busy ? '导师回复完成后可调整本轮设置' : sessionsBusy ? '会话更新完成后可调整本轮设置' : '设置本轮导师与教学方式')" type="button" class="learning-quiet-button learning-icon-button tutor-settings-button" :class="{ 'has-round-settings': agentId || teachingMode }" aria-label="本轮对话设置" aria-describedby="learning-tutor-mode-summary" aria-haspopup="dialog" :disabled="busy || sessionsBusy" @click="openSettings"><i class="ri-settings-3-line" aria-hidden="true" /></LearningTooltip>
          <LearningTooltip v-if="compact" label="关闭学习导师" type="button" class="learning-quiet-button learning-icon-button tutor-compact-close" aria-label="关闭学习导师" @click="emit('dismiss-compact')"><i class="ri-close-line" aria-hidden="true" /></LearningTooltip>
        </div>
        <div class="tutor-session-bar">
          <button
            id="learning-tutor-session"
            ref="sessionTriggerEl"
            type="button"
            class="tutor-session-trigger"
            :data-conversation-id="goal.conversation_id"
            aria-label="管理导师会话"
            :aria-expanded="historyOpen"
            aria-controls="learning-tutor-history"
            :title="busy ? '导师回复完成后可切换或管理对话' : activeSessionTitle + '\n点击打开对话历史，切换、重命名或归档会话'"
            :disabled="busy || sessionsBusy"
            @click="toggleHistory"
          >
            <i class="ri-chat-history-line tutor-session-icon" aria-hidden="true" />
            <span class="tutor-session-title truncate">{{ activeSessionTitle }}</span>
            <span v-if="activeSessions.length > 1" class="tutor-session-count">{{ activeSessions.length }}</span>
            <i class="ri-arrow-right-s-line tutor-session-arrow" aria-hidden="true" />
          </button>
          <LearningTooltip
            label="新建对话，当前草稿会保留"
            type="button"
            class="learning-quiet-button tutor-new-session-btn"
            aria-label="新建导师会话"
            :disabled="busy || sessionsBusy"
            @click="createNewSession"
          >
            <i class="ri-add-line" aria-hidden="true" />
          </LearningTooltip>
        </div>
      </header>
      <p v-if="sessionsError && !historyOpen" role="alert" class="mx-4 mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] text-red-500">{{ sessionsError }}</p>
      <p v-else-if="sessionsBusy && !historyOpen" role="status" class="tutor-muted mx-4 mt-2 flex items-center gap-1.5 text-[11px]"><i class="ri-loader-4-line animate-spin" />正在更新会话…</p>

      <LearningTutorMessages
        :key="historyKey"
        ref="messageListEl"
        :messages="messages"
        :agents="agents"
        :default-agent-id="goal.default_agent_id"
        :load-attachment="loadAttachment"
        :open="open"
        :busy="busy"
        :stopping="stopping"
        :has-more="historyHasMore"
        :loading="historyLoading"
        :loading-older="historyLoadingOlder"
        :error="historyError"
        :older-error="historyOlderError"
        :editing-message-id="editingMessageId"
        :saving-message-edit-id="savingMessageEditId"
        :message-edit-error="messageEditError"
        :starters="showStarters ? starterPrompts : []"
        :has-node="!!node"
        @following="followingLatest = $event"
        @load-older="emit('load-older')"
        @retry-history="emit('retry-history')"
        @open-link="openLink"
        @copy="emit('copy', $event)"
        @edit="emit('edit', $event)"
        @cancel-edit="emit('cancel-edit', $event)"
        @save-edit="emit('save-edit', $event)"
        @delete="emit('delete', $event)"
        @retry="emit('retry', $event)"
        @export-markdown="emit('export-markdown', $event)"
        @preview-image="openPreview"
        @draft-prompt="emit('draft-prompt', $event)"
      />

      <footer class="tutor-footer relative shrink-0">
        <button v-if="!followingLatest && messages.length" type="button" class="tutor-latest absolute -top-9 left-1/2 flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-full border px-3 text-xs shadow-sm" @click="scrollToLatest('smooth')"><i class="ri-arrow-down-line" aria-hidden="true" />回到最新</button>
        <div v-if="visibleComposerError" id="learning-tutor-composer-error" role="alert" class="tutor-composer-error"><i class="ri-error-warning-line" /><span>{{ visibleComposerError }}</span><LearningTooltip v-if="composerError && !messageLimitError" label="关闭提示" type="button" aria-label="关闭这条提示" @click="emit('dismiss-error'); focusInput()"><i class="ri-close-line" /></LearningTooltip></div>
        <div
          class="tutor-composer"
          :class="{ 'is-drop-active': dropActive }"
          @dragenter.prevent="onComposerDragEnter"
          @dragover.prevent
          @dragleave="onComposerDragLeave"
          @drop="onComposerDrop"
        >
          <div v-if="attachments.length" class="tutor-attachment-strip thin-scroll" role="list" :aria-label="`待发送图片 ${attachments.length} 张`">
            <div v-for="(attachment, index) in attachments" :key="attachment.id || index" role="listitem" class="tutor-attachment-chip" :title="`${attachment.name || '图片'} · ${formatAttachmentSize(attachment.sizeBytes)}`">
              <button type="button" class="tutor-attachment-thumb" :aria-label="`预览${attachment.name || '图片'}`" @click="openPreview({ image: attachment })"><img v-if="attachment.dataUrl" :src="attachment.dataUrl" alt="" /><i v-else class="ri-image-line" /></button>
              <span class="tutor-attachment-meta"><span>{{ attachment.name || '图片' }}</span><small>{{ formatAttachmentSize(attachment.sizeBytes) }}</small></span>
              <LearningTooltip label="移除图片" type="button" class="tutor-attachment-remove" :aria-label="`移除${attachment.name || '图片'}`" :disabled="busy" @click="emit('remove-attachment', index); focusInput()"><i class="ri-close-line" /></LearningTooltip>
            </div>
          </div>
          <textarea ref="inputEl" :value="modelValue" rows="2" class="tutor-input block w-full resize-none border-0 bg-transparent px-3.5 py-2.5 text-sm leading-6 outline-none" :placeholder="node ? '问问这一节的内容…' : '问问这个学习目标…'" aria-label="发送给学习导师" :aria-describedby="visibleComposerError ? 'learning-tutor-composer-error' : undefined" :aria-invalid="!!visibleComposerError || undefined" @input="onInput" @paste="emit('paste', $event)" @keydown.enter="onEnter" />
          <div class="tutor-composer-actions">
            <div class="flex min-w-0 items-center gap-1.5">
              <button type="button" class="tutor-attach-button" :title="`添加图片：PNG、JPEG、WebP、GIF 或 BMP，最多 ${MAX_TUTOR_IMAGES} 张，单张不超过 10MB，合计不超过 20MB`" aria-label="添加图片" :disabled="busy || attachments.length >= MAX_TUTOR_IMAGES" @click="emit('add-attachment')"><i class="ri-image-add-line" />图片<span v-if="attachments.length" class="tabular-nums">{{ attachments.length }}/{{ MAX_TUTOR_IMAGES }}</span></button>
              <span v-if="attachments.length" class="tutor-attachment-total tabular-nums">{{ formatAttachmentSize(attachmentBytes) }}</span>

              <button type="button" class="tutor-mode-pill" :class="{ 'is-override': agentId || teachingMode }" :disabled="busy || sessionsBusy" :title="currentAgent + ' · ' + currentMode + (agentId || teachingMode ? ' · 仅本轮' : '') + '\n点击调整本轮导师与教学方式'" @click="openSettings">{{ currentMode }}</button>
            </div>
            <LearningTooltip v-if="busy" id="learning-tutor-stop" :label="stopping ? '正在停止' : canStop ? '停止生成' : '准备中…'" type="button" class="tutor-send-button tutor-stop-button" :disabled="stopping || !canStop" :aria-label="stopping ? '正在停止' : canStop ? '停止生成' : '准备中…'" @click="emit('stop')"><i :class="stopping || !canStop ? 'ri-loader-4-line animate-spin' : 'ri-stop-fill'" aria-hidden="true" /><span>{{ stopping ? '正在停止' : canStop ? '停止' : '准备中…' }}</span></LearningTooltip>
            <LearningTooltip v-else :label="sendBlockedReason || '发送（Enter 发送 · Shift + Enter 换行）'" type="button" class="tutor-send-button" aria-label="发送" :disabled="!!sendBlockedReason" @click="submit"><i class="ri-arrow-up-line" aria-hidden="true" /><span>发送</span></LearningTooltip>
          </div>
        </div>
      </footer>

      <LearningTutorSessions
        :open="historyOpen"
        :goal="goal"
        :disabled="busy || sessionsBusy"
        :loading="sessionsBusy"
        :error="sessionsError"
        @close="closeHistory"
        @action="(...args) => emit('session-action', ...args)"
      />
    </div>
    <LearningTutorSettingsDialog v-model:show="settingsOpen" :goal="goal" :agents="agents" :agent-id="agentId" :teaching-mode="teachingMode" :busy="busy || sessionsBusy" @apply="applySettings" />
    <LearningTutorImagePreview :image="previewImage" :fallback-focus="focusLog" @close="previewImage = null" @retry="retryPreview" />
    <div class="tutor-resizer" role="separator" aria-label="调整导师栏宽度" aria-orientation="vertical" :aria-valuemin="bounds.min" :aria-valuemax="bounds.max" :aria-valuenow="width" tabindex="0" title="拖动调整宽度，← → 微调，Home / End 最窄 / 最宽" @pointerdown="startResize" @pointermove="resize" @pointerup="finishResize" @pointercancel="finishResize" @lostpointercapture="finishResize" @keydown="resizeWithKey" />
  </aside>
</template>

<style scoped>
.learning-tutor { background: var(--learning-surround); color: var(--ui-text-main); }
.learning-tutor--compact { position: absolute; z-index: 42; inset-block: 8px; inset-inline-end: 8px; max-width: calc(100% - 16px); border: 1px solid var(--ui-border-card); border-radius: 14px; box-shadow: 0 16px 48px color-mix(in srgb, var(--ui-text-main) 22%, transparent); }
.learning-tutor--compact .tutor-resizer { left: -8px; }
.tutor-compact-close { display: none; }
.learning-tutor--compact .tutor-compact-close { display: inline-flex; }
.tutor-muted { color: var(--ui-text-sub); }
.tutor-header { display: grid; flex: none; gap: 6px; margin-inline: 16px; padding-block: 10px 8px; border-bottom: 1px solid var(--ui-border-card); }
.tutor-header-main { display: flex; min-width: 0; align-items: center; gap: 8px; }
.tutor-heading-icon { flex: none; color: var(--ui-accent-text); font-size: 16px; }
.tutor-header-main h2 { flex: none; font-size: 14px; font-weight: 650; white-space: nowrap; }
.tutor-settings-button { position: relative; flex-shrink: 0; }
.tutor-settings-button.has-round-settings::after { position: absolute; top: 4px; right: 4px; width: 5px; height: 5px; border-radius: 50%; background: var(--ui-accent-text); content: ''; }
.tutor-session-bar { display: flex; min-width: 0; align-items: center; gap: 6px; }
.tutor-session-trigger {
  display: flex;
  min-width: 0;
  height: 32px;
  flex: 1;
  align-items: center;
  gap: 7px;
  padding: 0 8px 0 9px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: color-mix(in srgb, var(--ui-text-main) 4%, transparent);
  color: var(--ui-text-main);
  font-size: 12.5px;
  font-weight: 500;
  text-align: start;
  transition: background-color 140ms ease, border-color 140ms ease;
}
.tutor-session-trigger:hover:not(:disabled) {
  border-color: var(--ui-border-card);
  background: var(--learning-paper);
}
.tutor-session-trigger:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }
.tutor-session-trigger:disabled { cursor: not-allowed; opacity: .55; }
.tutor-session-icon { flex: none; color: var(--ui-text-sub); font-size: 14px; }
.tutor-session-title { min-width: 0; flex: 1; }
.tutor-session-count {
  display: inline-flex;
  flex: none;
  min-width: 18px;
  height: 18px;
  align-items: center;
  justify-content: center;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--ui-fill-hover);
  color: var(--ui-text-sub);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.tutor-session-arrow { flex: none; color: var(--ui-text-dim); font-size: 15px; transition: transform 140ms ease; }
.tutor-session-trigger:hover:not(:disabled) .tutor-session-arrow { color: var(--ui-text-main); transform: translateX(1px); }
.tutor-new-session-btn { width: 32px; height: 32px; min-height: 32px; padding: 0; flex: none; justify-content: center; border-radius: 9px; font-size: 16px; }
.tutor-context { display: flex; min-width: 0; flex: 1; align-items: center; gap: 5px; padding-inline-start: 8px; border-inline-start: 1px solid var(--ui-border-card); color: var(--ui-text-sub); font-size: 12px; line-height: 20px; }
.tutor-context i { flex: none; }
.tutor-context-title { min-width: 0; }
.tutor-footer { padding: 8px 16px 14px; }
.tutor-latest { border-color: var(--ui-border-card); background: var(--learning-paper); color: var(--ui-text-main); white-space: nowrap; transition: color 160ms ease-out, background-color 160ms ease-out, border-color 160ms ease-out; }
.tutor-latest:hover, .tutor-latest:focus-visible { border-color: var(--ui-accent-soft-border); background: color-mix(in srgb, var(--ui-accent) 8%, var(--learning-paper)); color: var(--ui-accent-soft-text); }
.tutor-latest:focus-visible { outline: 2px solid var(--ui-accent-text); outline-offset: 3px; }
.tutor-latest:active { border-color: var(--ui-accent-soft-border); background: color-mix(in srgb, var(--ui-accent) 12%, var(--learning-paper)); color: var(--ui-accent-soft-text); }
.tutor-composer { overflow: hidden; border: 1px solid var(--ui-control-border); border-radius: 12px; background: var(--learning-paper); transition: border-color 140ms ease-out, box-shadow 140ms ease-out; }
.tutor-composer:hover { border-color: color-mix(in srgb, var(--ui-text-sub) 55%, var(--ui-control-border)); }
.tutor-composer:focus-within { border-color: var(--ui-accent-text); box-shadow: 0 0 0 3px var(--ui-accent-soft); }
.tutor-composer.is-drop-active { border-color: var(--ui-accent-text); border-style: dashed; background: color-mix(in srgb, var(--ui-accent) 6%, var(--learning-paper)); box-shadow: 0 0 0 3px var(--ui-accent-soft); }
.tutor-input { min-height: 42px; max-height: 160px; color: inherit; }
.tutor-input:focus { outline: none; box-shadow: none; }
.tutor-input::placeholder { color: var(--ui-text-sub); }
.tutor-composer-actions { display: flex; min-height: 38px; align-items: center; justify-content: space-between; gap: 8px; padding: 2px 10px 8px; }

.tutor-mode-pill {
  flex: none;
  padding: 2px 8px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--ui-text-sub);
  font-size: 11px;
  white-space: nowrap;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}
.tutor-mode-pill:hover:not(:disabled) { background: var(--ui-fill-hover); color: var(--ui-text-main); }
.tutor-mode-pill.is-override { border-color: var(--ui-accent-soft-border); background: var(--ui-accent-soft); color: var(--ui-accent-soft-text); font-weight: 600; }
.tutor-mode-pill:disabled { cursor: not-allowed; opacity: .5; }
.tutor-composer :deep(.tutor-send-button) { display: inline-flex; min-width: 72px; height: 34px; flex-shrink: 0; align-items: center; justify-content: center; gap: 6px; border-radius: 9px; padding: 0 11px; background: var(--ui-accent); color: var(--ui-on-accent); font-size: 12px; font-weight: 600; white-space: nowrap; transition: background-color 140ms ease, transform 120ms ease, border-color 140ms ease; }
.tutor-composer :deep(.tutor-send-button > i) { font-size: 15px; }
.tutor-composer :deep(.tutor-send-button:hover:not(:disabled)) { background: var(--ui-accent-hover); }
.tutor-composer :deep(.tutor-send-button:not(.tutor-stop-button):active:not(:disabled)) { background: var(--ui-accent-pressed, var(--ui-brand-600)); }
.tutor-composer :deep(.tutor-send-button:disabled) { cursor: not-allowed; background: var(--ui-bg-3); color: var(--ui-text-dim); }
.tutor-composer :deep(.tutor-stop-button) { min-width: 78px; border: 1px solid var(--ui-border-card); background: var(--ui-bg-3); color: var(--ui-text-main); }
.tutor-composer :deep(.tutor-stop-button:hover:not(:disabled)) { border-color: color-mix(in srgb, var(--error, #ef4444) 32%, var(--ui-border-card)); background: color-mix(in srgb, var(--error, #ef4444) 7%, var(--ui-bg-3)); color: color-mix(in srgb, var(--error, #ef4444) 70%, var(--ui-text-main)); }
.tutor-composer :deep(button:focus-visible) { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }
.tutor-composer-error { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 8px; border: 1px solid color-mix(in srgb, var(--error) 30%, var(--ui-border-card)); border-radius: 9px; padding: 6px 6px 6px 10px; color: color-mix(in srgb, var(--error) 45%, var(--ui-text-main)); background: color-mix(in srgb, var(--error) 6%, var(--learning-paper)); font-size: 12px; line-height: 1.5; }
.tutor-composer-error > i { margin-top: 6px; }
.tutor-composer-error span { min-width: 0; flex: 1; padding-block: 6px; overflow-wrap: anywhere; }
.tutor-composer-error button { display: grid; width: 30px; height: 30px; flex-shrink: 0; place-items: center; border-radius: 6px; color: var(--ui-text-sub); font-size: 16px; }
.tutor-composer-error button:hover { color: var(--ui-text-main); background: var(--ui-bg-2); }
.tutor-composer-error button:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 1px; }
.tutor-attachment-strip { display: flex; gap: 6px; overflow-x: auto; padding: 8px 10px 2px; }
.tutor-attachment-chip { display: flex; height: 44px; max-width: 190px; flex-shrink: 0; align-items: center; gap: 6px; border: 1px solid var(--ui-border-card); border-radius: 9px; padding: 3px; background: var(--ui-bg-2); color: var(--ui-text-sub); font-size: 10px; }
.tutor-attachment-thumb { display: grid; width: 36px; height: 36px; flex-shrink: 0; place-items: center; overflow: hidden; border-radius: 6px; background: var(--ui-bg-3); cursor: zoom-in; }
.tutor-attachment-thumb img { width: 100%; height: 100%; object-fit: cover; }
.tutor-attachment-meta { display: grid; min-width: 0; line-height: 1.35; }
.tutor-attachment-meta span { overflow: hidden; color: var(--ui-text-main); text-overflow: ellipsis; white-space: nowrap; }
.tutor-attachment-meta small { color: var(--ui-text-dim); font-size: 10px; }
.tutor-attachment-remove { display: grid; width: 24px; height: 24px; flex-shrink: 0; place-items: center; border-radius: 6px; color: var(--ui-text-sub); font-size: 14px; }
.tutor-attachment-remove:hover:not(:disabled) { color: var(--error, #ef4444); background: var(--ui-bg-1); }
.tutor-attachment-remove:disabled { opacity: .4; }
.tutor-attachment-total { flex-shrink: 0; color: var(--ui-text-dim); font-size: 11px; }
.tutor-attach-button { display: inline-flex; height: 28px; flex-shrink: 0; align-items: center; gap: 4px; border-radius: 7px; padding: 0 8px; color: var(--ui-text-sub); font-size: 11px; transition: background-color 140ms ease, color 140ms ease; }
.tutor-attach-button:hover:not(:disabled) { color: var(--ui-accent-soft-text); background: var(--ui-accent-soft); }
.tutor-attach-button:disabled { cursor: not-allowed; opacity: .45; }
.tutor-resizer { position: absolute; z-index: 30; top: 0; bottom: 0; left: -8px; width: 18px; cursor: col-resize; touch-action: none; }
.tutor-resizer::after { position: absolute; content: ''; top: 0; bottom: 0; left: 7px; width: 4px; border: 1px solid var(--ui-border-card); border-radius: 999px; background: var(--ui-border-card); opacity: .72; transition: opacity 160ms ease, background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease; }
.tutor-resizer:hover::after, .tutor-resizer:focus-visible::after, .is-resizing .tutor-resizer::after { border-color: color-mix(in srgb, var(--ui-accent) 68%, var(--ui-border-card)); background: color-mix(in srgb, var(--ui-accent) 68%, var(--learning-paper)); opacity: 1; box-shadow: 0 0 0 1px color-mix(in srgb, var(--ui-accent) 10%, transparent); }
.is-resizing { user-select: none; }
@media (prefers-reduced-motion: reduce) { .tutor-composer, .tutor-latest, .tutor-resizer::after, .tutor-composer :deep(.tutor-send-button), .tutor-session-trigger, .tutor-session-arrow, .tutor-mode-pill { transition: none; } }
</style>
