<script setup>
import { computed, nextTick, ref } from 'vue'

const props = defineProps({
  state: { type: Object, required: true },
  edits: { type: Object, required: true },
  label: { type: String, required: true },
  readonly: Boolean,
})
const emit = defineEmits(['scroll'])
const textarea = ref(null)
const gutter = ref(null)
const lines = computed(() => props.state.content.replace(/\r\n?/g, '\n').split('\n'))

function onInput(event) {
  if (!props.readonly && !props.state.importing) props.edits.edit(props.state, event.target.value, event.isComposing)
}

function onKeydown(event) {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return
  event.preventDefault()
  event.stopPropagation()
  if (!props.readonly && !event.isComposing) props.edits.save(props.state)
}

async function onPaste(event) {
  const files = Array.from(event.clipboardData?.files || []).filter(file => file.type.startsWith('image/'))
  if (!files.length) return
  event.preventDefault()
  const input = textarea.value
  if (input.readOnly) return
  const state = props.state
  const caret = await props.edits.paste(state, files, input.selectionStart, input.selectionEnd)
  await nextTick()
  if (caret == null || textarea.value !== input || props.state !== state || document.activeElement !== input) return
  input.setSelectionRange(caret, caret)
}

function onScroll(event) {
  if (!gutter.value || event.currentTarget !== textarea.value) return
  gutter.value.scrollTop = event.currentTarget.scrollTop
  emit('scroll')
}

defineExpose({ textarea })
</script>

<template>
  <div class="learning-document-source-editor">
    <div class="learning-document-source-body">
      <div ref="gutter" class="learning-document-line-gutter thin-scroll" aria-hidden="true">
        <div v-for="(line, index) in lines" :key="index" :data-line="index + 1">{{ line || '\u200b' }}</div>
      </div>
      <textarea ref="textarea" class="learning-document-source thin-scroll" :value="state.content"
        :readonly="readonly || state.importing" :aria-label="label" :aria-busy="state.importing || state.saving"
        :placeholder="readonly ? '这份讲义暂无正文' : '用 Markdown 编写讲义…'" spellcheck="false"
        @input="onInput" @compositionend="onInput" @keydown="onKeydown" @paste="onPaste" @scroll.passive="onScroll" />
    </div>
    <span v-if="state.saving || state.importing" class="learning-document-source-activity" role="status">
      <i :class="state.importing ? 'ri-image-line' : 'ri-loader-4-line learning-task-spinner'" aria-hidden="true" />
      {{ state.importing ? '正在插入图片…' : '正在保存…' }}
    </span>
  </div>
</template>

<style scoped>
.learning-document-source-editor {
  position: relative;
  display: flex;
  min-height: 0;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--ui-border-card);
  border-radius: 8px;
  background: var(--learning-paper);
}
.learning-document-source-editor:focus-within { border-color: var(--ui-focus-ring); box-shadow: 0 0 0 2px var(--ui-accent-soft); }
.learning-document-source-body { position: relative; min-height: 0; flex: 1; }
.learning-document-source-body::before { position: absolute; inset: 0 auto 0 0; width: 44px; border-right: 1px solid var(--ui-border-card); background: var(--ui-fill-hover); content: ''; pointer-events: none; }
.learning-document-source, .learning-document-line-gutter {
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  margin: 0;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
  resize: none;
  border: 0;
  padding: 14px 14px 24px 58px;
  background: transparent;
  color: var(--ui-text-main);
  font: 14px/24px var(--ui-font-mono, Consolas, 'Microsoft YaHei UI', monospace);
  white-space: pre-wrap;
  overflow-wrap: break-word;
  tab-size: 2;
}
.learning-document-source:focus { outline: none; }
.learning-document-line-gutter { visibility: hidden; pointer-events: none; user-select: none; }
.learning-document-line-gutter div { position: relative; }
.learning-document-line-gutter div::before { position: absolute; left: -56px; width: 34px; color: var(--ui-text-sub); font-size: 12px; text-align: right; visibility: visible; content: attr(data-line); }
.learning-document-source-activity { position: absolute; top: 8px; right: 16px; display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px; border: 1px solid var(--ui-border-card); border-radius: 6px; background: var(--learning-paper); color: var(--ui-text-sub); font-size: 12px; pointer-events: none; }
.learning-document-source-activity i { font-size: 14px; }
.learning-document-source-activity:has(.learning-task-spinner) { animation: show-save-activity 0s 350ms backwards; }
@keyframes show-save-activity { from { visibility: hidden; } to { visibility: visible; } }
@media (forced-colors: active) { .learning-document-source:focus-visible { outline: 2px solid Highlight; outline-offset: -2px; } }
</style>
