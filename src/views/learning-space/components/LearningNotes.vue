<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import md from '@/utils/markdown'
import LearningSelect from './LearningSelect.vue'
import LearningTooltip from './LearningTooltip.vue'
import { formatNoteSelection } from '../utils/noteFormatting'

const props = defineProps({
  draft: { type: Object, required: true },
  mode: { type: String, default: 'preview' },
  saved: Boolean,
  loading: Boolean,
  busy: Boolean,
  saving: Boolean,
  saveDisabled: Boolean,
})
const emit = defineEmits(['update:draft', 'update:mode', 'back', 'save', 'open-link'])
const rootEl = ref(null)
const toolbarEl = ref(null)
const footerEl = ref(null)
const previewEl = ref(null)
const titleEl = ref(null)
const bodyEl = ref(null)
const activeFormat = ref('heading')
const longPreview = ref(false)
const mode = computed({ get: () => props.mode, set: value => emit('update:mode', value) })
const locked = computed(() => props.loading || props.busy || props.draft.link_missing)
const canSave = computed(() => !locked.value && !props.saveDisabled)
const showSave = computed(() => mode.value === 'edit' || !props.saved || props.draft.link_missing || (props.draft.id && !props.draft.note_id))
const wordCount = computed(() => [...(props.draft.content || '').replace(/\s/g, '')].length.toLocaleString())
const formatTools = [
  { command: 'heading', label: '二级标题', icon: 'ri-h-2' },
  { command: 'bold', label: '加粗', icon: 'ri-bold', shortcut: 'Ctrl / ⌘ + B', groupStart: true },
  { command: 'italic', label: '斜体', icon: 'ri-italic', shortcut: 'Ctrl / ⌘ + I' },
  { command: 'list', label: '项目列表', icon: 'ri-list-unordered', groupStart: true },
  { command: 'quote', label: '引用', icon: 'ri-double-quotes-l' },
  { command: 'code', label: '行内代码', icon: 'ri-code-line', groupStart: true },
  { command: 'link', label: '插入链接', icon: 'ri-link', shortcut: 'Ctrl / ⌘ + K' },
]
const preview = computed(() => {
  if (mode.value !== 'preview') return { html: '', sections: [] }
  const env = {}
  const tokens = md.parse(props.draft.content || '', env)
  const sections = []
  tokens.forEach((token, index) => {
    if (token.type !== 'heading_open' || token.level !== 0) return
    const inline = tokens[index + 1]
    const label = inline.children.map(child => child.type === 'softbreak' ? ' ' : child.content).join('').trim()
    if (!label) return
    const id = `learning-note-section-${sections.length}`
    token.attrSet('id', id)
    token.attrSet('tabindex', '-1')
    sections.push({ value: id, label, level: Number(token.tag.slice(1)) })
  })
  const level = Math.min(...sections.map(section => section.level))
  for (const section of sections) section.depth = Math.min(3, section.level - level)
  return { html: md.renderer.render(tokens, md.options, env), sections }
})
const outlineOptions = computed(() => [
  { value: 'start', label: '笔记开头', depth: 0 },
  ...preview.value.sections,
])
const status = computed(() => props.loading ? '正在加载笔记…' : props.saving ? '正在保存…' : !props.saved ? '未保存' : props.draft.id ? '已保存' : '新笔记')
function updatePreviewLength() {
  const root = rootEl.value
  const reader = root?.closest('.learning-reader')
  if (mode.value !== 'preview' || !reader || !previewEl.value || !footerEl.value) {
    longPreview.value = false
    return
  }
  const contentEnd = previewEl.value.getBoundingClientRect().bottom - root.getBoundingClientRect().top
  longPreview.value = contentEnd > reader.clientHeight - footerEl.value.offsetHeight + 12
}
async function jumpToSection(id) {
  // Wait for the menu to close and restore trigger focus before moving focus
  // to the target, keeping subsequent keyboard navigation in the document.
  await nextTick()
  const reader = rootEl.value?.closest('.learning-reader')
  const target = rootEl.value?.querySelector(id === 'start' ? '.learning-note-heading' : `#${id}`)
  if (!reader || !target) return
  const top = id === 'start' ? 0 : reader.scrollTop + target.getBoundingClientRect().top - reader.getBoundingClientRect().top - toolbarEl.value.offsetHeight - 12
  reader.scrollTo({ top, behavior: 'instant' })
  target.focus({ preventScroll: true })
}
function updateDraft(field, value) { emit('update:draft', { ...props.draft, [field]: value }) }
function onTitleKey(event) {
  if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  bodyEl.value?.focus()
}
function onFormatKey(event) {
  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  const buttons = [...event.currentTarget.querySelectorAll('button:not(:disabled)')]
  const index = buttons.indexOf(event.target.closest('button'))
  if (index < 0) return
  event.preventDefault()
  event.stopPropagation()
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length
  buttons[next].focus()
}
async function applyFormat(command) {
  const body = bodyEl.value
  if (!body || locked.value || mode.value !== 'edit') return
  const edit = formatNoteSelection(body.value, body.selectionStart, body.selectionEnd, command)
  if (!edit || body.value.length - (edit.to - edit.from) + edit.replacement.length > body.maxLength) return
  body.focus({ preventScroll: true })
  body.setSelectionRange(edit.from, edit.to)
  // Chromium's native insertion keeps the textarea undo history. Fall back to
  // setRangeText in environments without this editing command.
  if (!document.execCommand('insertText', false, edit.replacement)) {
    body.setRangeText(edit.replacement, edit.from, edit.to, 'end')
    updateDraft('content', body.value)
  }
  await nextTick()
  body.setSelectionRange(edit.selectionStart, edit.selectionEnd)
  resizeEditor()
}
function onNotesKey(event) {
  if (event.isComposing || !(event.ctrlKey || event.metaKey) || event.altKey) return
  const command = { b: 'bold', i: 'italic', k: 'link' }[event.key.toLowerCase()]
  if (command && event.target === bodyEl.value) {
    event.preventDefault()
    event.stopPropagation()
    applyFormat(command)
    return
  }
  if (event.key.toLowerCase() !== 's') return
  event.preventDefault()
  event.stopPropagation()
  if (canSave.value) emit('save')
}
// Let the book page scroll as one document. Keep the textarea mounted so its
// selection survives reading a preview and returning to the draft.
function resizeEditor() {
  if (mode.value !== 'edit') return
  const reader = rootEl.value?.closest('.learning-reader')
  const scrollTop = reader?.scrollTop || 0
  for (const [field, minimum] of [[titleEl.value, 0], [bodyEl.value, 260]]) {
    if (!field) continue
    field.style.height = '0px'
    field.style.height = `${Math.max(minimum, field.scrollHeight)}px`
  }
  if (reader) reader.scrollTop = scrollTop
}
watch([() => props.draft.title, () => props.draft.content, mode], () => nextTick(resizeEditor), { immediate: true, flush: 'post' })
watch(() => props.draft.id, () => {
  if (mode.value === 'preview') nextTick(() => { const reader = rootEl.value?.closest('.learning-reader'); if (reader) reader.scrollTop = 0 })
})
let resizeObserver
onMounted(() => {
  let lastWidth = 0
  resizeObserver = new ResizeObserver(entries => {
    for (const entry of entries) {
      if (entry.target === toolbarEl.value) {
        rootEl.value?.style.setProperty('--learning-note-toolbar-height', `${toolbarEl.value.offsetHeight}px`)
      } else if (entry.contentRect.width !== lastWidth) {
        lastWidth = entry.contentRect.width
        resizeEditor()
      }
    }
    updatePreviewLength()
  })
  resizeObserver.observe(rootEl.value)
  resizeObserver.observe(toolbarEl.value)
  const reader = rootEl.value.closest('.learning-reader')
  if (reader) resizeObserver.observe(reader)
})
watch([preview, mode], updatePreviewLength, { flush: 'post' })
onBeforeUnmount(() => resizeObserver?.disconnect())
</script>

<template>
  <section ref="rootEl" class="learning-notes learning-page-width" aria-label="个人笔记" :aria-busy="loading" @keydown="onNotesKey">
    <header ref="toolbarEl" class="learning-notes-toolbar">
      <div class="learning-note-command-row">
        <button id="learning-note-back" type="button" class="learning-quiet-button learning-note-back" aria-label="返回本节笔记" :disabled="busy" @click="emit('back')"><i class="ri-arrow-left-line" aria-hidden="true" />本节笔记</button>
        <div class="learning-note-actions">
          <LearningSelect v-if="longPreview && !locked && preview.sections.length > 1" id="learning-note-outline" class="learning-note-outline" :options="outlineOptions" label="正文目录" :menu-width="280" align-menu-end placeholder="正文目录" @update:model-value="jumpToSection">
            <template #trigger><i class="ri-list-indefinite learning-note-outline-icon" aria-hidden="true" /><span class="learning-note-outline-label">正文目录</span></template>
            <template #option="{ option }"><span class="learning-note-outline-option" :style="{ paddingInlineStart: option.depth * 12 + 'px' }">{{ option.label }}</span></template>
          </LearningSelect>
          <button v-else-if="longPreview && !locked" type="button" class="learning-quiet-button learning-note-to-start" aria-label="回到笔记开头" title="回到笔记开头" @click="jumpToSection('start')"><i class="ri-arrow-up-line" aria-hidden="true" /><span class="learning-note-outline-label">回到开头</span></button>
          <div class="learning-note-modes" role="group" aria-label="笔记查看方式">
            <button id="learning-note-mode-edit" type="button" :disabled="locked" :aria-pressed="mode === 'edit'" aria-controls="learning-note-edit-panel" @click="mode = 'edit'"><i class="ri-edit-line" aria-hidden="true" />编辑</button>
            <button id="learning-note-mode-preview" type="button" :disabled="loading || busy" :aria-pressed="mode === 'preview'" aria-controls="learning-note-preview-panel" @click="mode = 'preview'"><i class="ri-eye-line" aria-hidden="true" />预览</button>
          </div>
          <button v-if="showSave" type="button" class="learning-submit-button learning-note-save" :disabled="!canSave" :aria-busy="saving" title="保存笔记（Ctrl / ⌘ + S）" @click="emit('save')"><i :class="saving ? 'ri-loader-4-line learning-task-spinner' : 'ri-check-line'" aria-hidden="true" />{{ saving ? '保存中…' : '保存笔记' }}</button>
        </div>
      </div>
    </header>

    <div v-if="draft.link_missing" role="alert" class="learning-note-warning">
      <i class="ri-error-warning-line" aria-hidden="true" />
      <p>关联的笔记或文件已不可用。请先在笔记中心恢复，再重新打开此知识点；也可以新建笔记另存，原关联不会被覆盖。</p>
    </div>

    <div class="learning-note-document" role="group" aria-label="笔记内容" :aria-disabled="locked || undefined">
      <label for="learning-note-title" class="sr-only">笔记标题</label>
      <textarea v-show="mode === 'edit'" id="learning-note-title" ref="titleEl" class="learning-note-title learning-note-title-input" :value="draft.title" :disabled="locked" rows="1" maxlength="160" placeholder="给这条笔记起个标题" @input="updateDraft('title', $event.target.value.replace(/[\r\n]+/g, ' '))" @keydown="onTitleKey" />
      <h2 v-if="mode === 'preview'" class="learning-note-title learning-note-heading" tabindex="-1">{{ draft.title || '未命名笔记' }}</h2>
      <div v-if="mode === 'edit'" class="learning-note-format-bar" role="toolbar" aria-label="笔记格式" @keydown="onFormatKey">
        <template v-for="tool in formatTools" :key="tool.command">
          <span v-if="tool.groupStart" class="learning-note-format-divider" aria-hidden="true" />
          <LearningTooltip :label="tool.label + (tool.shortcut ? `（${tool.shortcut}）` : '')" type="button" :data-note-format="tool.command" :aria-label="tool.label" :tabindex="activeFormat === tool.command ? 0 : -1" :disabled="locked" @focus="activeFormat = tool.command" @mousedown.prevent @click="applyFormat(tool.command)"><i :class="tool.icon" aria-hidden="true" /></LearningTooltip>
        </template>
      </div>
      <div v-show="mode === 'edit'" id="learning-note-edit-panel" class="learning-note-writing-area" role="region" aria-label="编辑笔记">
        <label for="learning-note-body" class="sr-only">笔记正文</label>
        <textarea id="learning-note-body" ref="bodyEl" class="learning-note-body" :value="draft.content" :disabled="locked" aria-label="笔记正文" aria-describedby="learning-note-format-hint" maxlength="20000" placeholder="记下你的理解、例子，或还没想明白的问题…" @input="updateDraft('content', $event.target.value)" />
      </div>
      <div v-show="mode === 'preview'" id="learning-note-preview-panel" role="region" aria-label="笔记正文预览" tabindex="0" class="learning-note-preview-panel">
        <div v-if="draft.content?.trim()" ref="previewEl" class="learning-note-preview learning-markdown markdown-content" @click="emit('open-link', $event)" v-html="preview.html" />
        <div v-else class="learning-note-preview-empty"><i class="ri-file-text-line" aria-hidden="true" /><p>这条笔记还没有正文</p><button type="button" class="learning-quiet-button" :disabled="locked" @click="mode = 'edit'; nextTick(() => bodyEl?.focus())">开始写笔记<i class="ri-arrow-right-line" aria-hidden="true" /></button></div>
      </div>
    </div>

    <footer ref="footerEl" class="learning-note-footer">
      <div class="learning-note-save-meta">
        <span class="learning-note-save-status" :class="{ 'is-unsaved': !saved }" role="status"><i :class="loading || saving ? 'ri-loader-4-line learning-task-spinner' : saved && draft.id ? 'ri-check-line' : 'ri-edit-line'" aria-hidden="true" />{{ status }}</span>
        <span class="learning-note-word-count">{{ wordCount }} 字</span>
        <span v-if="mode === 'edit'" id="learning-note-format-hint" class="learning-note-format-hint">Markdown</span>
      </div>
      <slot name="location" />
    </footer>
  </section>
</template>

<style>
.learning-notes { display: flex; min-height: 100%; flex-direction: column; color: var(--ui-text-main); font-family: var(--ui-font-family); }
.learning-notes .learning-notes-toolbar { position: sticky; z-index: 2; top: 0; flex: none; padding: 8px 0; background: var(--learning-paper); }
.learning-notes .learning-note-command-row { display: flex; min-height: 40px; align-items: center; justify-content: space-between; gap: 12px; }
.learning-notes .learning-note-back { min-height: 34px; flex: none; gap: 6px; padding: 0 8px; border-radius: 7px; color: var(--ui-text-sub); font-size: 13px; }
.learning-notes .learning-note-back:hover:not(:disabled) { background: var(--ui-accent-soft); color: var(--ui-accent-soft-text); }
.learning-notes .learning-note-actions { display: flex; flex: none; align-items: center; gap: 8px; margin-left: auto; }
.learning-note-modes { display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--ui-border-card); border-radius: 8px; background: var(--ui-fill-hover); }
.learning-note-modes button { display: inline-flex; min-height: 28px; align-items: center; gap: 5px; padding: 0 8px; border-radius: 5px; color: var(--ui-text-sub); font-size: 13px; white-space: nowrap; }
.learning-note-modes button[aria-pressed='true'] { background: var(--learning-paper); color: var(--ui-accent-soft-text); box-shadow: 0 0 0 1px var(--ui-border-card); font-weight: 600; }
.learning-note-modes button:hover:not(:disabled) { background: var(--ui-accent-soft); color: var(--ui-accent-soft-text); }
.learning-note-modes i { font-size: 15px; }
.learning-notes .learning-note-actions .learning-quiet-button { min-height: 34px; gap: 6px; border: 1px solid var(--ui-border-card); border-radius: 7px; padding: 0 10px; font-size: 13px; }
.learning-notes .learning-note-actions .learning-note-save { min-width: 0; min-height: 34px; gap: 5px; border-radius: 7px; padding: 0 12px; font-size: 13px; }
.learning-notes .learning-note-actions .learning-quiet-button:hover:not(:disabled) { background: var(--ui-accent-soft); color: var(--ui-accent-soft-text); }
.learning-notes .learning-note-outline .learning-select-trigger { min-height: 34px; padding: 4px 8px; border-color: transparent; border-radius: 7px; background: transparent; font-size: 13px; white-space: nowrap; }
.learning-notes .learning-note-outline .learning-select-trigger:hover,
.learning-notes .learning-note-outline .learning-select-trigger[aria-expanded='true'] { background: var(--ui-accent-soft); color: var(--ui-accent-soft-text); }
.learning-note-outline-icon { margin-inline-end: 5px; font-size: 15px; vertical-align: -1px; }
.learning-note-outline-option { overflow-wrap: anywhere; }
.learning-notes .learning-note-format-bar { position: sticky; z-index: 2; top: var(--learning-note-toolbar-height, 56px); display: flex; flex: none; align-items: center; gap: 2px; margin: 12px 0 16px; border-bottom: 1px solid var(--ui-border-card); padding: 4px 0; background: var(--learning-paper); }
.learning-notes .learning-note-format-bar button { display: grid; width: 34px; height: 32px; flex: none; place-items: center; border-radius: 5px; color: var(--ui-text-sub); font-size: 18px; }
.learning-notes .learning-note-format-bar button:hover:not(:disabled) { background: var(--ui-accent-soft); color: var(--ui-accent-soft-text); }
.learning-notes .learning-note-format-divider { width: 1px; height: 16px; flex: none; margin-inline: 5px; background: var(--ui-border-card); }
.learning-notes :is(.learning-note-back, .learning-note-format-bar button) { transition: background-color 140ms ease-out, color 140ms ease-out; }
.learning-notes :is(.learning-note-back, .learning-note-format-bar button):active:not(:disabled) { background: var(--ui-accent-soft-strong); color: var(--ui-accent-soft-text); }
.learning-notes .learning-select-menu { box-shadow: 0 8px 24px color-mix(in srgb, var(--ui-text-main) 12%, transparent); }
.learning-notes .learning-note-location { display: inline-flex; min-width: 0; max-width: 55%; min-height: 34px; align-items: center; gap: 6px; border-radius: 6px; padding: 4px 6px; color: var(--ui-text-sub); font-size: 12px; }
.learning-notes .learning-note-location:hover:not(:disabled),
.learning-notes .learning-note-location[aria-expanded='true'] { background: var(--ui-accent-soft); color: var(--ui-accent-soft-text); }
.learning-notes .learning-note-location strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.learning-note-location-label, .learning-note-location i { flex: none; }
.learning-note-location i { font-size: 15px; }
.learning-notes .learning-note-warning { display: flex; align-items: flex-start; gap: 8px; margin-top: 12px; border: 1px solid var(--ui-accent-soft-border); border-radius: 8px; padding: 12px; color: var(--ui-text-main); font-size: 13px; line-height: 1.7; }
.learning-notes .learning-note-warning > i { color: var(--ui-accent-text); font-size: 16px; }
.learning-notes .learning-note-document { display: flex; width: 100%; min-width: 0; flex: 1; flex-direction: column; margin: 0; border: 0; padding: 20px 0 32px; }
.learning-notes .learning-note-title { box-sizing: border-box; width: 100%; min-width: 0; margin: 0; border: 0; border-radius: 0; padding: 0; background: transparent; color: var(--ui-text-main); font-size: 28px; font-weight: 650; letter-spacing: -.025em; line-height: 1.4; }
.learning-notes .learning-note-title-input { display: block; min-height: 1.4em; overflow: hidden; resize: none; overflow-wrap: anywhere; }
.learning-notes .learning-note-heading { margin-bottom: 24px; overflow-wrap: anywhere; }
.learning-notes .learning-note-title::placeholder { color: var(--ui-text-dim); font-weight: 400; }
.learning-notes .learning-note-title:focus { outline: none; }
.learning-notes .learning-note-title:focus-visible { box-shadow: 0 1px 0 var(--ui-accent-soft-border); }
.learning-notes .learning-note-writing-area { min-height: 260px; flex: 1; }
.learning-notes .learning-note-body { box-sizing: border-box; display: block; width: 100%; min-height: 260px; overflow: hidden; resize: none; border: 0; border-radius: 0; padding: 0; background: transparent; color: var(--ui-text-main); font-size: max(16px, var(--ui-size-content, 14px)); line-height: 1.8; }
.learning-notes .learning-note-body::placeholder { color: var(--ui-text-dim); }
.learning-notes .learning-note-body:focus { outline: none; }
.learning-notes .learning-note-body:focus-visible { box-shadow: -2px 0 0 var(--ui-accent-soft-border); padding-left: 10px; margin-left: -10px; width: calc(100% + 10px); }
.learning-notes .learning-note-preview-panel { min-height: 260px; flex: 1; }
.learning-notes .learning-note-preview-panel:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 6px; border-radius: 6px; }
.learning-notes .learning-note-preview { --mdc-link: var(--ui-accent-text); --mdc-fg: var(--ui-text-main); --mdc-muted: var(--ui-text-sub); overflow-wrap: anywhere; color: var(--ui-text-main); font-size: max(16px, var(--ui-size-content, 14px)); line-height: 1.85; }
.learning-notes .learning-note-preview :is(h1, h2, h3) { margin-top: 1.5em; border-bottom: 0; padding-bottom: 0; line-height: 1.4; }
.learning-notes :is(.learning-note-heading, .learning-note-preview [tabindex="-1"]):focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 4px; border-radius: 2px; }
.learning-notes .learning-note-preview > :first-child { margin-top: 0; }
.learning-notes .learning-note-preview h2 { font-size: 20px; font-weight: 600; }
.learning-notes .learning-note-preview h3 { font-size: 17px; font-weight: 600; }
.learning-notes .learning-note-preview p { margin-block: 12px; }
.learning-notes .learning-note-preview li { margin-block: 5px; line-height: 1.8; }
.learning-notes .learning-note-preview blockquote { margin-block: 20px; border-inline-start: 1px solid var(--ui-border-card); border-radius: 0 6px 6px 0; padding: 10px 16px; background: var(--ui-fill-hover); color: var(--ui-text-sub); }
.learning-notes .learning-note-preview-empty { display: flex; min-height: 200px; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 24px; color: var(--ui-text-sub); text-align: center; font-size: 14px; }
.learning-notes .learning-note-preview-empty > i { color: var(--ui-text-dim); font-size: 28px; }
.learning-notes .learning-note-footer { position: sticky; z-index: 3; bottom: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: auto; border-top: 1px solid var(--ui-border-card); padding: 4px 0; background: var(--learning-paper); }
.learning-notes .learning-note-save-meta { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; column-gap: 10px; row-gap: 4px; font-size: 12px; line-height: 1.6; }
.learning-notes .learning-note-save-status { display: inline-flex; align-items: center; gap: 4px; color: var(--ui-text-sub); }
.learning-notes .learning-note-save-status.is-unsaved { color: var(--ui-accent-text); }
.learning-notes .learning-note-word-count { color: var(--ui-text-sub); font-variant-numeric: tabular-nums; }
.learning-notes .learning-note-format-hint { color: var(--ui-text-dim); font-size: 11px; }
@container learning-page (max-width: 560px) {
  .learning-notes .learning-note-outline-label { display: none; }
  .learning-notes .learning-note-outline-icon { margin-inline-end: 0; }
}
@container learning-page (max-width: 440px) {
  .learning-notes .learning-note-command-row { flex-wrap: wrap; gap: 4px; }
  .learning-notes .learning-note-actions { gap: 4px; }
  .learning-notes .learning-note-actions .learning-note-save { padding-inline: 8px; }
  .learning-note-modes button { padding-inline: 6px; }
  .learning-notes .learning-note-format-hint { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .learning-notes :is(.learning-note-back, .learning-note-format-bar button) { transition: none; }
}
</style>
