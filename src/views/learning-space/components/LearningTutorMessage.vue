<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { formatAttachmentSize } from '../utils/tutorAttachments.js'
import LearningTooltip from './LearningTooltip.vue'

const props = defineProps({
  message: { type: Object, required: true },
  agentName: { type: String, required: true },
  streaming: Boolean,
  stopping: Boolean,
  busy: Boolean,
  canRetry: Boolean,
  laterCount: { type: Number, default: 0 },
  renderMarkdown: { type: Function, required: true },
  loadAttachment: { type: Function, default: null },
  editing: Boolean,
  editSaving: Boolean,
  editError: { type: String, default: '' },
})
const emit = defineEmits(['open-link', 'copy', 'edit', 'cancel-edit', 'save-edit', 'delete', 'retry', 'export-markdown', 'preview-image'])
const html = ref('')
const images = ref([])
const editText = ref('')
const editInput = ref(null)
const messageFooterEl = ref(null)
const moreMenuEl = ref(null)
const compactActions = ref(false)
let timer, imageRevision = 0
let footerObserver

const isUser = computed(() => props.message.role === 'user')
const errorCode = computed(() => props.message.errorCode || props.message.error_code || '')
const errorText = computed(() => props.message.errorMessage || props.message.error_message || '')
// 主进程把“停止生成”保存为 status=error、errorCode=ABORTED；pending/streaming 出现在历史里说明上次生成没有正常结束。
const cancelled = computed(() => !isUser.value && !props.streaming && (props.message.status === 'cancelled' || errorCode.value === 'ABORTED'))
const interrupted = computed(() => !isUser.value && !props.streaming && ['pending', 'streaming'].includes(props.message.status))
const failed = computed(() => !isUser.value && !props.streaming && !cancelled.value && (props.message.status === 'error' || interrupted.value || (!!errorText.value && !props.message.status)))
const outcome = computed(() => {
  if (cancelled.value) return { tone: 'stopped', icon: 'ri-stop-circle-line', title: '已停止生成', detail: props.message.content ? '停止前生成的内容已保留。' : '', action: '重新生成' }
  if (interrupted.value) return { tone: 'error', icon: 'ri-error-warning-line', title: '回复没有正常结束', detail: '生成过程中断，可能是应用在回复时关闭了。', action: '重试' }
  if (failed.value) return { tone: 'error', icon: 'ri-error-warning-line', title: '这次回复没有完成', detail: errorText.value || '导师回复失败，请重试。', action: '重试' }
  return null
})
const allActivities = computed(() => props.message.activities || props.message.meta?.activities || [])
const activities = computed(() => allActivities.value.filter(item => item.kind !== 'status'))
const failedActivities = computed(() => activities.value.filter(item => item.status === 'error').length)
const activityLabel = activity => activity.toolName === 'thinking' ? '整理思路' : activity.label || '处理步骤'
const pendingLabel = computed(() => {
  if (props.stopping) return '正在停止…'
  const running = [...activities.value].reverse().find(item => item.status === 'running')
  return running ? `${activityLabel(running)}…` : '正在组织讲解…'
})
const citations = computed(() => props.message.meta?.citations || props.message.citations || [])
const tokenStats = computed(() => {
  const usage = props.message.usage || {}
  return {
    input: usage.inputTokens ?? props.message.inputTokens ?? 0,
    output: usage.outputTokens ?? props.message.outputTokens ?? 0,
    cache: (usage.cacheReadTokens ?? props.message.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? props.message.cacheWriteTokens ?? 0),
    reasoning: usage.thinkingTokens ?? props.message.thinkingTokens ?? 0,
    latency: props.message.latencyMs ?? usage.latencyMs ?? 0,
    cost: props.message.cost ?? usage.cost ?? 0,
  }
})
const hasTokenStats = computed(() => !props.streaming && Object.values(tokenStats.value).some(Boolean))
const hasContent = computed(() => !!String(props.message.content || '').trim())
const busyTitle = '导师回复完成后可用'
function compact(value) {
  const count = Number(value) || 0
  if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`
  if (count >= 1000) return `${(count / 1000).toFixed(1)}K`
  return String(count)
}
function render() {
  clearTimeout(timer); timer = null
  html.value = isUser.value ? '' : props.renderMarkdown(props.message.id, props.message.content || '', props.streaming)
}
async function loadImage(index, revision = imageRevision) {
  const item = images.value[index]
  if (!item) return
  images.value[index] = { ...item, loading: true, error: '' }
  try {
    if (!props.loadAttachment) throw new Error('当前无法读取图片附件')
    const result = await props.loadAttachment(item.id)
    if (revision === imageRevision) images.value[index] = { ...item, ...result, loading: false, error: '' }
  } catch (error) {
    if (revision === imageRevision) images.value[index] = { ...item, loading: false, error: error.message || '图片读取失败' }
  }
}
function loadImages() {
  const revision = ++imageRevision
  const list = props.message.attachments || props.message.meta?.attachments || []
  images.value = list.map(item => ({ ...item, loading: !item.dataUrl, error: '' }))
  images.value.forEach((image, index) => { if (!image.dataUrl) loadImage(index, revision) })
}
function openImage(image, index, event) {
  if (image.dataUrl) emit('preview-image', { image, trigger: event.currentTarget })
  else if (image.error) loadImage(index)
}
function beginEdit() {
  editText.value = props.message.content || ''
  emit('edit', props.message)
}
function runCompactAction(action) {
  if (moreMenuEl.value) moreMenuEl.value.open = false
  if (action === 'edit') beginEdit()
  else emit(action, props.message)
}
function closeCompactMenu(event) {
  if (event.target.closest('.tutor-message-more-menu button')) moreMenuEl.value.open = false
}
function closeCompactMenuOnOutsidePointer(event) {
  if (!moreMenuEl.value?.contains(event.target)) moreMenuEl.value.open = false
}
function onCompactMenuToggle(event) {
  if (event.currentTarget.open) document.addEventListener('pointerdown', closeCompactMenuOnOutsidePointer, true)
  else document.removeEventListener('pointerdown', closeCompactMenuOnOutsidePointer, true)
}
function closeCompactMenuOnEscape() {
  if (!moreMenuEl.value) return
  moreMenuEl.value.open = false
  moreMenuEl.value.querySelector('summary')?.focus()
}
watch(messageFooterEl, footer => {
  footerObserver?.disconnect()
  if (!footer) return
  compactActions.value = footer.getBoundingClientRect().width < 540
  footerObserver = new ResizeObserver(([entry]) => {
    compactActions.value = entry.contentRect.width < 540
    if (!compactActions.value && moreMenuEl.value) moreMenuEl.value.open = false
  })
  footerObserver.observe(footer)
}, { flush: 'post' })
function saveEdit() {
  const content = editText.value.trim()
  if (!content || props.editSaving || content === String(props.message.content || '').trim()) return
  emit('save-edit', { message: props.message, content })
}
watch(() => props.editing, async editing => {
  if (!editing) return
  editText.value = props.message.content || ''
  await nextTick()
  editInput.value?.focus()
  editInput.value?.setSelectionRange(editText.value.length, editText.value.length)
})
watch([() => props.message.content, () => props.streaming], () => {
  if (!props.streaming || !html.value) render()
  else if (!timer) timer = setTimeout(render, 50)
}, { immediate: true })
watch([() => props.message.id, () => props.message.meta?.attachments, () => props.message.attachments, () => props.loadAttachment], loadImages, { immediate: true, deep: true })
onBeforeUnmount(() => {
  clearTimeout(timer)
  ++imageRevision
  document.removeEventListener('pointerdown', closeCompactMenuOnOutsidePointer, true)
  footerObserver?.disconnect()
})
</script>

<template>
  <article :data-message-id="message.id" class="tutor-message group min-w-0 shrink-0 pb-6" :class="[isUser ? 'tutor-message--user' : 'tutor-message--assistant', { 'tutor-message--failed': outcome?.tone === 'error' }]" :aria-label="isUser ? '你的消息' : `${agentName}的回复`">
    <div class="tutor-message-shell" :class="{ 'tutor-message-shell--editing': isUser && editing }">
      <div v-if="!isUser" class="tutor-message-head mb-1.5 flex items-center gap-2">
        <span class="tutor-avatar flex h-6 w-6 shrink-0 items-center justify-center rounded-full"><i class="ri-sparkling-2-line text-xs" /></span>
        <span class="tutor-agent-name min-w-0 truncate text-xs font-semibold">{{ agentName }}</span>
        <span v-if="streaming" class="tutor-live-state"><span class="tutor-live-dot" aria-hidden="true" />{{ stopping ? '正在停止' : '正在回复' }}</span>
      </div>

      <div class="tutor-message-bubble" :class="{ 'tutor-message-bubble--editing': isUser && editing }">
        <div v-if="isUser && editing" class="tutor-edit-box">
          <textarea :id="`tutor-edit-${message.id}`" ref="editInput" v-model="editText" class="tutor-edit-input" aria-label="编辑消息内容" maxlength="20000" rows="3" :disabled="editSaving" placeholder="编辑这条消息…" @keydown.esc.stop.prevent="!editSaving && emit('cancel-edit', message)" @keydown.ctrl.enter.prevent="saveEdit" @keydown.meta.enter.prevent="saveEdit" />
          <p v-if="laterCount > 0" class="tutor-edit-notice"><i class="ri-information-line" />保存后会重新生成回复，并删除之后的 {{ laterCount }} 条消息。</p>
          <p v-if="editError" role="alert" class="tutor-edit-error">{{ editError }}</p>
          <div class="tutor-edit-footer">
            <span class="tutor-edit-hint">Esc 取消 <span aria-hidden="true">·</span> Ctrl/⌘ + Enter 保存</span>
            <div class="tutor-edit-buttons">
              <button type="button" :disabled="editSaving" @click="emit('cancel-edit', message)">取消</button>
              <button type="button" class="tutor-save-edit" :disabled="editSaving || !editText.trim() || editText.trim() === String(message.content || '').trim()" @click="saveEdit"><i :class="editSaving ? 'ri-loader-4-line animate-spin' : 'ri-send-plane-line'" />{{ editSaving ? '正在发送…' : '保存并发送' }}</button>
            </div>
          </div>
        </div>
        <div v-else-if="isUser" class="tutor-user whitespace-pre-wrap text-sm leading-6">{{ message.content }}</div>
        <div v-else-if="message.content" class="learning-markdown tutor-markdown markdown-content" @click="emit('open-link', $event)" v-html="html" />
        <p v-else-if="streaming" class="tutor-pending"><i class="ri-loader-4-line animate-spin" />{{ pendingLabel }}</p>

        <div v-if="images.length" class="tutor-images" aria-label="消息图片附件">
          <button v-for="(image, index) in images" :key="image.id || image.name" type="button" class="tutor-image-card" :class="{ 'is-error': image.error }" :disabled="image.loading" :title="image.error ? `${image.error}，点击重新读取` : `${image.name || '图片附件'}${image.sizeBytes ? ` · ${formatAttachmentSize(image.sizeBytes)}` : ''}`" :aria-label="image.error ? `${image.name || '图片'}：${image.error}，点击重新读取` : image.loading ? `正在读取${image.name || '图片'}` : `放大查看${image.name || '图片'}`" @click="openImage(image, index, $event)">
            <img v-if="image.dataUrl" :src="image.dataUrl" :alt="image.name || '消息图片'" loading="lazy" />
            <span v-else-if="image.error" class="tutor-image-state"><i class="ri-image-line" />{{ image.error }}<small>点击重新读取</small></span>
            <span v-else class="tutor-image-state"><i class="ri-loader-4-line animate-spin" />正在读取图片…</span>
            <span class="tutor-image-caption">{{ image.name || '图片附件' }}</span>
          </button>
        </div>

        <ul v-if="activities.length && streaming" class="tutor-activities" aria-label="导师处理过程">
          <li v-for="activity in activities" :key="activity.id" :class="`is-${activity.status}`"><i :class="activity.status === 'running' ? 'ri-loader-4-line animate-spin' : activity.status === 'error' ? 'ri-error-warning-line' : 'ri-check-line'" />{{ activityLabel(activity) }}<span v-if="activity.status === 'error'">失败</span></li>
        </ul>
        <details v-else-if="activities.length" class="tutor-activities-summary">
          <summary><i class="ri-list-check-3" />处理过程 · {{ activities.length }} 步<span v-if="failedActivities" class="is-error">，{{ failedActivities }} 步失败</span><i class="ri-arrow-down-s-line tutor-activities-chevron" aria-hidden="true" /></summary>
          <ul class="tutor-activities" aria-label="导师处理过程">
            <li v-for="activity in activities" :key="activity.id" :class="`is-${activity.status}`"><i :class="activity.status === 'error' ? 'ri-error-warning-line' : activity.status === 'running' ? 'ri-time-line' : 'ri-check-line'" />{{ activityLabel(activity) }}<span v-if="activity.status === 'error'">失败</span><span v-else-if="activity.status === 'running'">未完成</span></li>
          </ul>
        </details>

        <div v-if="outcome" class="tutor-outcome" :class="`is-${outcome.tone}`" :role="outcome.tone === 'error' ? 'alert' : 'status'">
          <i :class="outcome.icon" />
          <div class="min-w-0 flex-1">
            <p class="tutor-outcome-title">{{ outcome.title }}<span v-if="errorCode && errorCode !== 'ABORTED'" class="tutor-outcome-code">{{ errorCode }}</span></p>
            <p v-if="outcome.detail" class="tutor-outcome-detail">{{ outcome.detail }}</p>
          </div>
          <button v-if="canRetry" type="button" class="tutor-outcome-action" :disabled="busy" :title="busy ? busyTitle : outcome.tone === 'error' ? '按同一条问题重新请求回复' : '从同一条问题重新生成'" @click="emit('retry', message)"><i class="ri-refresh-line" />{{ outcome.action }}</button>
        </div>

        <div v-if="citations.length" class="tutor-citations" aria-label="已读取来源" @click="emit('open-link', $event)">
          <span class="tutor-citations-label">来源</span>
          <a v-for="citation in citations" :key="citation.href" :href="citation.href" class="tutor-citation" :title="citation.label"><i :class="citation.kind === 'web' ? 'ri-global-line' : citation.kind === 'attachment' ? 'ri-image-line' : 'ri-book-2-line'" /><span>{{ citation.label }}</span></a>
        </div>
      </div>

      <div v-if="(!isUser && hasTokenStats) || (!streaming && !editing)" ref="messageFooterEl" class="tutor-message-footer" :class="{ 'tutor-message-footer--assistant': !isUser, 'is-compact': compactActions }">
        <div v-if="!isUser && hasTokenStats" class="tutor-token-row" :title="`输入 ${tokenStats.input} · 输出 ${tokenStats.output} · 缓存 ${tokenStats.cache} · 推理 ${tokenStats.reasoning}`">
          <span><i class="ri-arrow-down-line" />{{ compact(tokenStats.input) }} tokens</span>
          <span><i class="ri-arrow-up-line" />{{ compact(tokenStats.output) }} tokens</span>
          <span v-if="tokenStats.cache"><i class="ri-database-2-line" />{{ compact(tokenStats.cache) }} 缓存</span>
          <span v-if="tokenStats.reasoning"><i class="ri-brain-line" />{{ compact(tokenStats.reasoning) }} 推理</span>
          <span v-if="tokenStats.latency"><i class="ri-timer-line" />{{ tokenStats.latency < 1000 ? `${tokenStats.latency}ms` : `${(tokenStats.latency / 1000).toFixed(1)}s` }}</span>
          <span v-if="tokenStats.cost"><i class="ri-money-dollar-circle-line" />{{ tokenStats.cost < 0.01 ? `$${tokenStats.cost.toFixed(4)}` : `$${tokenStats.cost.toFixed(2)}` }}</span>
        </div>

        <div v-if="!streaming && !editing" class="tutor-message-actions" role="group" :aria-label="isUser ? '消息操作' : '回复操作'">
          <div class="tutor-message-action-icons">
            <LearningTooltip v-if="hasContent" label="复制消息" type="button" aria-label="复制消息" @click="emit('copy', message)"><i class="ri-file-copy-line" /></LearningTooltip>
            <LearningTooltip v-if="isUser" :label="busy ? busyTitle : '编辑后重新发送'" type="button" aria-label="编辑消息" :disabled="busy" @click="beginEdit"><i class="ri-edit-line" /></LearningTooltip>
            <LearningTooltip v-if="!isUser && canRetry && !outcome" :label="busy ? busyTitle : laterCount ? `重新生成，并删除之后的 ${laterCount} 条消息` : '重新生成这条回复'" type="button" aria-label="重试回答" :disabled="busy" @click="emit('retry', message)"><i class="ri-refresh-line" /></LearningTooltip>
            <LearningTooltip v-if="!isUser && hasContent" label="导出为 Markdown 文件" type="button" aria-label="导出为 Markdown 文件" @click="emit('export-markdown', message)"><i class="ri-download-2-line" /></LearningTooltip>
            <LearningTooltip label="删除这条消息" type="button" class="tutor-delete-action" aria-label="删除消息" :disabled="busy" @click="emit('delete', message)"><i class="ri-delete-bin-line" /></LearningTooltip>
          </div>
          <details v-if="!isUser" ref="moreMenuEl" class="tutor-message-more" @toggle="onCompactMenuToggle" @click="closeCompactMenu" @keydown.esc.stop.prevent="closeCompactMenuOnEscape">
            <summary aria-label="更多回复操作" title="更多操作"><i class="ri-menu-line" aria-hidden="true" /></summary>
            <div class="tutor-message-more-menu" role="group" aria-label="回复操作">
              <button v-if="hasContent" type="button" @click="runCompactAction('copy')"><i class="ri-file-copy-line" aria-hidden="true" />复制消息</button>
              <button v-if="canRetry && !outcome" type="button" :disabled="busy" @click="runCompactAction('retry')"><i class="ri-refresh-line" aria-hidden="true" />重新生成</button>
              <button v-if="hasContent" type="button" @click="runCompactAction('export-markdown')"><i class="ri-download-2-line" aria-hidden="true" />导出 Markdown</button>
              <button type="button" class="tutor-message-more-delete" :disabled="busy" @click="runCompactAction('delete')"><i class="ri-delete-bin-line" aria-hidden="true" />删除消息</button>
            </div>
          </details>
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped>
.tutor-muted { color: var(--ui-text-sub); }
.tutor-message { display: flex; width: 100%; flex-direction: column; align-items: flex-start; }
.tutor-message-shell { width: 100%; min-width: 0; max-width: 100%; }
.tutor-message--user { align-items: flex-end; }
.tutor-message--user .tutor-message-shell { display: flex; width: fit-content; max-width: 85%; flex-direction: column; align-items: flex-end; }
.tutor-message--user .tutor-message-shell--editing { width: 100%; max-width: 100%; }
.tutor-message-head { padding-left: 1px; }
.tutor-agent-name { color: var(--ui-text-main); }
.tutor-avatar { border: 1px solid var(--ui-accent-soft-border); color: var(--ui-accent-soft-text); background: var(--ui-accent-soft); }
.tutor-live-state { display: inline-flex; flex-shrink: 0; align-items: center; gap: 5px; color: var(--ui-accent-text); font-size: 11px; }
.tutor-live-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--ui-accent); box-shadow: 0 0 0 3px var(--ui-accent-soft); }
.tutor-message-bubble { width: 100%; min-width: 0; overflow: hidden; border: 1px solid var(--ui-border-card); border-radius: 4px 14px 14px; background: var(--ui-bg-3); overflow-wrap: anywhere; }
.tutor-message--assistant .tutor-message-bubble { width: auto; margin-inline-start: 12px; border: 0; border-inline-start: 1px solid var(--ui-border-card); border-radius: 0; padding: 4px 2px 4px 14px; background: transparent; }
.tutor-message--failed .tutor-message-bubble { border-color: color-mix(in srgb, var(--error, #ef4444) 35%, var(--ui-border-card)); }
.tutor-message--user .tutor-message-bubble { box-sizing: border-box; width: fit-content; max-width: 100%; padding: 6px 12px; border-color: var(--ui-border-card); border-radius: 10px 4px 10px 10px; color: var(--ui-text-main); background: var(--ui-bg-3); box-shadow: 0 1px 2px color-mix(in srgb, var(--ui-text-main) 4%, transparent); }
.tutor-message--user .tutor-message-bubble--editing { overflow: visible; border: 0; padding: 0; background: transparent; box-shadow: none; }
.tutor-message--user:has(.tutor-image-card) .tutor-message-shell:not(.tutor-message-shell--editing) { width: min(90%, 260px); }
.tutor-user { color: inherit; overflow-wrap: anywhere; }
.tutor-pending { display: flex; align-items: center; gap: 6px; color: var(--ui-text-sub); font-size: 13px; }
.tutor-pending i { color: var(--ui-accent-text); }
.tutor-edit-box { overflow: hidden; border: 1px solid var(--ui-control-border); border-radius: 13px; color: var(--ui-text-main); background: transparent; transition: border-color 140ms ease, box-shadow 140ms ease; }
.tutor-edit-box:focus-within { border-color: var(--ui-accent-text); box-shadow: 0 0 0 3px var(--ui-accent-soft); }
.tutor-edit-input { display: block; width: 100%; min-height: 88px; max-height: 260px; resize: vertical; border: 0; padding: 11px 13px; color: inherit; background: transparent; font: inherit; font-size: 14px; line-height: 1.65; outline: none; }
.tutor-edit-input::placeholder { color: var(--ui-text-dim); }
.tutor-edit-notice { display: flex; align-items: flex-start; gap: 5px; padding: 0 13px 8px; color: var(--ui-text-sub); font-size: 11px; line-height: 1.5; }
.tutor-edit-notice i { margin-top: 1px; color: var(--warning, #c2780a); }
.tutor-edit-error { padding: 0 13px 8px; color: var(--error, #ef4444); font-size: 11px; }
.tutor-edit-footer { display: flex; min-height: 39px; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; border-top: 1px solid var(--ui-border-card); padding: 4px 7px 4px 12px; color: var(--ui-text-sub); font-size: 11px; }
.tutor-edit-hint { min-width: 0; overflow: hidden; color: var(--ui-text-dim); text-overflow: ellipsis; white-space: nowrap; }
.tutor-edit-buttons { display: inline-flex; flex-shrink: 0; align-items: center; gap: 5px; margin-left: auto; }
.tutor-edit-footer button { display: inline-flex; min-height: 29px; align-items: center; gap: 5px; border: 1px solid transparent; border-radius: 7px; padding: 0 9px; color: var(--ui-text-sub); font-size: 11px; white-space: nowrap; }
.tutor-edit-footer button:hover:not(:disabled) { color: var(--ui-text-main); background: var(--ui-fill-hover); }
.tutor-edit-footer button:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }
.tutor-edit-footer button:disabled { cursor: not-allowed; opacity: .5; }
.tutor-edit-footer .tutor-save-edit { border-color: var(--ui-accent-soft-border); background: var(--ui-accent-soft); color: var(--ui-accent-soft-text); font-weight: 600; }
.tutor-edit-footer .tutor-save-edit:hover:not(:disabled) { background: var(--ui-accent-soft-strong); }
.tutor-markdown { font-size: 14px; line-height: 1.8; overflow-wrap: anywhere; }
.tutor-markdown :deep(pre), .tutor-markdown :deep(.katex-display) { max-width: 100%; overflow-x: auto; }
.tutor-markdown :deep(table) { display: block; max-width: 100%; overflow-x: auto; }
.tutor-markdown :deep(img) { max-width: 100%; height: auto; }
.tutor-markdown :deep(> :first-child) { margin-top: 0; }
.tutor-markdown :deep(> :last-child) { margin-bottom: 0; }
.tutor-images { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.tutor-message--user .tutor-images { justify-content: flex-end; }
.tutor-image-card { position: relative; display: grid; width: min(200px, 100%); min-height: 80px; place-items: center; overflow: hidden; border: 1px solid var(--ui-border-card); border-radius: 12px; background: var(--ui-bg-2); cursor: zoom-in; }
.tutor-image-card:disabled { cursor: progress; }
.tutor-image-card.is-error { cursor: pointer; border-style: dashed; }
.tutor-image-card:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }
.tutor-image-card img { max-width: 100%; max-height: 180px; object-fit: contain; }
.tutor-image-caption { max-width: 100%; padding: 4px 8px; color: var(--ui-text-sub); font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tutor-image-state { display: flex; min-height: 64px; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px 6px; padding: 8px; color: var(--ui-text-sub); font-size: 11px; text-align: center; }
.tutor-image-state small { width: 100%; color: var(--ui-accent-text); font-size: 10px; }
.tutor-activities { display: grid; gap: 5px; margin: 8px 0 0; padding: 0; list-style: none; }
.tutor-activities li { display: flex; align-items: center; gap: 6px; color: var(--ui-text-sub); font-size: 11px; }
.tutor-activities li.is-running i { color: var(--ui-accent-text); }
.tutor-activities li.is-completed i { color: var(--success, #16a34a); }
.tutor-activities li.is-error { color: var(--error, #ef4444); }
.tutor-activities-summary { margin-top: 8px; color: var(--ui-text-sub); font-size: 11px; }
.tutor-activities-summary summary { display: inline-flex; align-items: center; gap: 5px; border-radius: 6px; padding: 2px 4px 2px 0; cursor: pointer; list-style: none; }
.tutor-activities-summary summary::-webkit-details-marker { display: none; }
.tutor-activities-chevron { transition: transform 140ms ease; }
.tutor-activities-summary[open] .tutor-activities-chevron { transform: rotate(180deg); }
.tutor-activities-summary summary:hover { color: var(--ui-text-main); }
.tutor-activities-summary summary:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }
.tutor-activities-summary .is-error { color: var(--error, #ef4444); }
.tutor-activities-summary .tutor-activities { margin: 6px 0 0 2px; padding-left: 10px; border-left: 1px solid var(--ui-border-card); }
.tutor-outcome { display: flex; align-items: flex-start; gap: 8px; margin-top: 10px; border-top: 1px solid var(--ui-border-card); padding-top: 9px; font-size: 12px; line-height: 1.5; }
.tutor-outcome:first-child { margin-top: 0; border-top: 0; padding-top: 0; }
.tutor-outcome > i { margin-top: 1px; font-size: 15px; }
.tutor-outcome.is-error > i, .tutor-outcome.is-error .tutor-outcome-title { color: var(--error, #ef4444); }
.tutor-outcome.is-stopped > i { color: var(--warning, #c2780a); }
.tutor-outcome-title { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; color: var(--ui-text-main); font-weight: 600; }
.tutor-outcome-code { border-radius: 4px; padding: 0 5px; background: color-mix(in srgb, var(--error, #ef4444) 10%, transparent); font-size: 10px; font-weight: 500; }
.tutor-outcome-detail { margin-top: 1px; color: var(--ui-text-sub); overflow-wrap: anywhere; }
.tutor-outcome-action { display: inline-flex; height: 28px; flex-shrink: 0; align-items: center; gap: 4px; border: 1px solid var(--ui-accent-soft-border); border-radius: 7px; padding: 0 9px; color: var(--ui-accent-soft-text); background: var(--ui-accent-soft); font-size: 11px; font-weight: 600; white-space: nowrap; transition: background-color 140ms ease; }
.tutor-outcome-action:hover:not(:disabled) { background: var(--ui-accent-soft-strong); }
.tutor-outcome-action:disabled { cursor: not-allowed; opacity: .5; }
.tutor-outcome-action:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }
.tutor-citations { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 10px; }
.tutor-citations-label { color: var(--ui-text-dim); font-size: 10px; }
.tutor-citation { display: inline-flex; max-width: 100%; min-width: 0; align-items: center; gap: 5px; padding: 4px 9px; border: 1px solid var(--ui-border-card); border-radius: 8px; color: var(--ui-accent-text); background: var(--learning-paper); font-size: 11px; text-decoration: none; transition: border-color 140ms ease, background-color 140ms ease; }
.tutor-citation span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tutor-citation:hover { border-color: var(--ui-accent-soft-border); background: var(--ui-accent-soft); }
.tutor-citation:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }
.tutor-message-footer { display: flex; min-width: 0; align-items: center; gap: 8px; margin-top: 7px; }
.tutor-message--user .tutor-message-footer { margin-top: 2px; }
.tutor-message-footer--assistant { margin-inline-start: 12px; box-sizing: border-box; padding-inline-start: 14px; }
.tutor-token-row { display: flex; min-width: 0; flex: 1 1 auto; flex-wrap: wrap; align-items: center; gap: 4px 10px; color: var(--ui-text-dim); font-size: 10px; font-variant-numeric: tabular-nums; opacity: .62; transition: opacity 140ms ease; }
.tutor-message:hover .tutor-token-row, .tutor-message:focus-within .tutor-token-row { opacity: 1; }
.tutor-token-row span { display: inline-flex; align-items: center; gap: 3px; }
.tutor-message-actions { display: flex; flex: none; align-items: center; gap: 4px; margin-inline-start: auto; opacity: 0; transition: opacity 140ms ease; }
.tutor-message:hover .tutor-message-actions, .tutor-message:focus-within .tutor-message-actions { opacity: 1; }
.tutor-message--user .tutor-message-actions { justify-content: flex-end; }
.tutor-message-action-icons :deep(button) { display: grid; box-sizing: border-box; width: 28px; height: 28px; flex: none; place-items: center; border: 1px solid transparent; border-radius: 7px; padding: 0; color: var(--ui-text-sub); background: transparent; font-size: 14px; cursor: pointer; transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease; }
.tutor-message-action-icons :deep(button:hover:not(:disabled)) { border-color: var(--ui-border-card); color: var(--ui-accent-soft-text); background: var(--ui-fill-hover); }
.tutor-message-action-icons :deep(button:disabled) { cursor: not-allowed; opacity: .4; }
.tutor-message-action-icons :deep(button:focus-visible) { outline: 2px solid var(--ui-focus-ring); outline-offset: 1px; }
.tutor-message-action-icons :deep(.tutor-delete-action) { color: color-mix(in srgb, var(--error, #ef4444) 72%, var(--ui-text-sub)); }
.tutor-message-action-icons :deep(.tutor-delete-action:hover:not(:disabled)) { border-color: color-mix(in srgb, var(--error, #ef4444) 20%, var(--ui-border-card)); color: var(--error, #ef4444); background: color-mix(in srgb, var(--error, #ef4444) 8%, transparent); }
.tutor-message-action-icons { display: flex; align-items: center; gap: 4px; }
.tutor-message-more { position: relative; display: none; flex: none; }
.tutor-message-more > summary { display: grid; box-sizing: border-box; width: 28px; height: 28px; place-items: center; border: 1px solid transparent; border-radius: 7px; color: var(--ui-text-sub); cursor: pointer; list-style: none; }
.tutor-message-more > summary::-webkit-details-marker { display: none; }
.tutor-message-more > summary:hover, .tutor-message-more[open] > summary { border-color: var(--ui-border-card); color: var(--ui-text-main); background: var(--ui-fill-hover); }
.tutor-message-more > summary:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 1px; }
.tutor-message-more-menu { position: absolute; z-index: 20; right: 0; bottom: calc(100% + 8px); display: grid; min-width: 168px; gap: 2px; padding: 4px; border: 1px solid var(--ui-control-border); border-radius: 10px; background: var(--ui-bg-1); box-shadow: var(--ui-shadow-popup); }
.tutor-message-more-menu::after { position: absolute; right: 10px; bottom: -5px; width: 9px; height: 9px; border-right: 1px solid var(--ui-control-border); border-bottom: 1px solid var(--ui-control-border); background: var(--ui-bg-1); content: ''; transform: rotate(45deg); }
.tutor-message-more-menu button { display: flex; width: 100%; min-height: 34px; align-items: center; gap: 8px; border-radius: 6px; padding: 0 9px; color: var(--ui-text-main); font-size: 12px; text-align: start; white-space: nowrap; }
.tutor-message-more-menu button:hover:not(:disabled) { background: var(--ui-fill-hover); }
.tutor-message-more-menu button:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: -1px; }
.tutor-message-more-menu button:disabled { cursor: not-allowed; opacity: .45; }
.tutor-message-more-menu button.tutor-message-more-delete { color: color-mix(in srgb, var(--error, #ef4444) 78%, var(--ui-text-main)); }
.tutor-message-more-menu button.tutor-message-more-delete:hover:not(:disabled) { color: var(--error, #ef4444); background: color-mix(in srgb, var(--error, #ef4444) 8%, transparent); }
.tutor-message-footer--assistant.is-compact .tutor-message-actions { opacity: 1; }
.tutor-message-footer--assistant.is-compact .tutor-message-action-icons { display: none; }
.tutor-message-footer--assistant.is-compact .tutor-message-more { display: block; }
@media (prefers-reduced-motion: reduce) { .tutor-message-actions, .tutor-edit-box, .tutor-activities-chevron { transition: none; } }
</style>
