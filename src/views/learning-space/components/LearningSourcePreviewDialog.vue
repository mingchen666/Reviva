<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import LearningSpaceDialog from './LearningSpaceDialog.vue'
import { sourceLocatorLabel } from '../../../utils/learningSourceRefs.js'
import { vLearningReveal } from '../utils/learningMotion.js'

const props = defineProps({
  preview: { type: Object, default: null },
  busy: Boolean,
  error: { type: String, default: '' },
  canBack: Boolean,
})
const emit = defineEmits(['close', 'previous', 'next', 'retry'])
const chunks = computed(() => props.preview?.chunks || [])
const hasNext = computed(() => !!(props.preview?.next || props.preview?.nextCursor))
const reader = ref(null)
const direction = ref(1)
const reveal = computed(() => ({ key: chunks.value, axis: 'x', direction: direction.value }))
const state = computed(() => props.busy ? 'loading' : props.error ? 'error' : chunks.value.length ? 'ready' : 'empty')
const status = computed(() => props.busy ? chunks.value.length ? '正在读取新的来源片段…' : '正在读取来源…'
  : props.error ? '本次读取未完成' : chunks.value.length ? `已读取 ${chunks.value.length} 个片段` : '本次未找到可读片段')
const note = computed(() => props.error || (props.busy ? chunks.value.length ? '当前片段会保留到读取完成。' : '按本次选择的资料范围读取，可以随时关闭。'
  : props.preview?.coverage || '仅显示本次读取到的片段，可继续查看相邻内容。'))
function navigate(previous) {
  if (props.busy || (previous ? !props.canBack : !hasNext.value)) return
  direction.value = previous ? -1 : 1
  emit(previous ? 'previous' : 'next')
}
watch(() => props.preview?.chunks, async (value, oldValue) => {
  if (value === oldValue || !props.preview) return
  await nextTick()
  if (reader.value) reader.value.scrollTop = 0
})
</script>

<template>
  <LearningSpaceDialog :show="!!preview" title="来源片段" subtitle="查看本次读取的资料内容与位置。" width="46rem" panel-class="learning-source-preview-dialog" @update:show="visible => { if (!visible) emit('close') }">
    <section class="learning-source-preview" :data-state="state" aria-label="来源片段阅读器">
      <div class="learning-source-preview-toolbar">
        <div class="learning-source-preview-status" role="status" aria-atomic="true">
          <i :class="busy ? 'ri-loader-4-line learning-task-spinner' : error ? 'ri-error-warning-line' : 'ri-file-text-line'" aria-hidden="true" />
          <span>{{ status }}</span>
        </div>
        <span class="learning-source-preview-mode">只读</span>
      </div>
      <div class="learning-source-preview-surface">
        <div v-if="busy && chunks.length" class="learning-source-preview-activity" aria-hidden="true" />
        <div ref="reader" class="learning-source-preview-reader" role="region" aria-label="来源正文" tabindex="0" :aria-busy="busy">
          <div v-if="busy && !chunks.length" class="learning-source-preview-skeleton" aria-hidden="true"><span /><span v-for="line in 7" :key="line" /></div>
          <div v-else-if="chunks.length" v-learning-reveal="reveal" class="learning-source-preview-pages">
            <article v-for="(chunk, index) in chunks" :key="index" class="learning-source-preview-chunk">
              <header class="learning-source-preview-chunk-header">
                <i class="ri-file-text-line" aria-hidden="true" />
                <div><h3>{{ chunk.citation?.label || '来源片段' }}</h3><p>{{ sourceLocatorLabel(chunk.locator) }}</p></div>
                <span v-if="chunks.length > 1">{{ index + 1 }} / {{ chunks.length }}</span>
              </header>
              <pre>{{ chunk.content }}</pre>
            </article>
          </div>
          <div v-else class="learning-source-preview-empty">
            <i :class="error ? 'ri-file-warning-line' : 'ri-file-search-line'" aria-hidden="true" />
            <strong>{{ error ? '来源暂时无法打开' : '此范围没有可读取的片段。' }}</strong>
            <p>{{ error ? '可以重试，或关闭后选择其他资料。' : '可返回上一段，或调整资料范围后重试。' }}</p>
          </div>
        </div>
      </div>
      <div class="learning-source-preview-note" :class="{ 'has-error': error }">
        <i :class="error ? 'ri-error-warning-line' : 'ri-information-line'" aria-hidden="true" />
        <div class="learning-source-preview-note-copy" :role="error ? 'alert' : undefined" tabindex="0" aria-label="资料范围与读取说明"><strong v-if="error">暂时无法读取来源</strong><p>{{ note }}</p></div>
        <button v-if="error" type="button" class="learning-flow-secondary" :disabled="busy" @click="emit('retry')">重试</button>
      </div>
    </section>
    <template #footer-leading>
      <button type="button" class="learning-flow-secondary" @click="emit('close')"><i class="ri-close-line" aria-hidden="true" /><span>关闭</span></button>
    </template>
    <template #footer>
      <button type="button" class="learning-flow-secondary" :disabled="busy || !canBack" @click="navigate(true)"><i class="ri-arrow-left-line" aria-hidden="true" /><span>上一段</span></button>
      <button type="button" class="learning-submit-button" :disabled="busy || !hasNext" @click="navigate(false)"><span>读取下一段</span><i class="ri-arrow-right-line" aria-hidden="true" /></button>
    </template>
  </LearningSpaceDialog>
</template>

<style scoped>
:global(.learning-source-preview-dialog) { height: min(40rem, 88vh); }
:global(.learning-source-preview-dialog .learning-dialog-content) { display: flex; overflow: hidden; padding-bottom: 16px; }
.learning-source-preview { display: grid; grid-template-rows: 32px minmax(0, 1fr) 56px; gap: 12px; width: 100%; min-width: 0; min-height: 0; color: var(--ui-text-main); }
.learning-source-preview-toolbar { display: flex; min-width: 0; align-items: center; justify-content: space-between; gap: 12px; }
.learning-source-preview-status { display: flex; min-width: 0; align-items: center; gap: 8px; color: var(--ui-text-sub); font-size: 12px; line-height: 20px; }
.learning-source-preview-status > i { display: inline-flex; width: 16px; height: 16px; flex: none; align-items: center; justify-content: center; color: var(--ui-accent-text); font-size: 16px; line-height: 1; }
.learning-source-preview-status > i::before { display: block; line-height: 1; }
.learning-source-preview-mode { flex: none; padding: 2px 8px; border-radius: 6px; background: var(--ui-fill-hover); color: var(--ui-text-sub); font-size: 11px; line-height: 18px; }
.learning-source-preview-surface { position: relative; min-width: 0; min-height: 0; overflow: hidden; border: 1px solid var(--ui-border-card); border-radius: var(--ui-radius-card, 12px); background: var(--learning-paper); }
.learning-source-preview-reader { height: 100%; min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-gutter: stable; box-sizing: border-box; padding: 24px; }
.learning-source-preview-reader:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: -3px; }
.learning-source-preview-pages { min-width: 0; }
.learning-source-preview-chunk { min-width: 0; padding-block: 24px; border-bottom: 1px solid var(--ui-border-card); }
.learning-source-preview-chunk:first-child { padding-top: 0; }
.learning-source-preview-chunk:last-child { padding-bottom: 0; border-bottom: 0; }
.learning-source-preview-chunk-header { display: flex; min-width: 0; align-items: flex-start; gap: 10px; margin-bottom: 20px; }
.learning-source-preview-chunk-header > i { display: inline-flex; width: 20px; height: 24px; flex: none; align-items: center; justify-content: center; color: var(--ui-accent-text); font-size: 20px; line-height: 1; }
.learning-source-preview-chunk-header > i::before { display: block; line-height: 1; }
.learning-source-preview-chunk-header > div { min-width: 0; flex: 1; }
.learning-source-preview-chunk-header > span { flex: none; color: var(--ui-text-sub); font-size: 11px; line-height: 24px; font-variant-numeric: tabular-nums; }
.learning-source-preview-chunk h3 { margin: 0; font-size: 14px; font-weight: 600; line-height: 24px; overflow-wrap: anywhere; }
.learning-source-preview-chunk-header p { margin: 4px 0 0; color: var(--ui-text-sub); font-size: 12px; line-height: 20px; overflow-wrap: anywhere; }
.learning-source-preview-chunk pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--ui-text-main); font-family: inherit; font-size: 14px; line-height: 1.9; }
.learning-source-preview-note { display: flex; min-width: 0; min-height: 0; align-items: flex-start; gap: 8px; padding-top: 4px; color: var(--ui-text-sub); }
.learning-source-preview-note > i { display: inline-flex; width: 16px; height: 20px; flex: none; align-items: center; justify-content: center; font-size: 16px; line-height: 1; }
.learning-source-preview-note > i::before { display: block; line-height: 1; }
.learning-source-preview-note-copy { min-width: 0; min-height: 0; max-height: 100%; flex: 1; overflow: auto; overscroll-behavior: contain; }
.learning-source-preview-note-copy:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: -2px; }
.learning-source-preview-note-copy p { margin: 0; font-size: 12px; line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; }
.learning-source-preview-note-copy strong { display: block; color: var(--ui-text-main); font-size: 12px; font-weight: 600; line-height: 20px; }
.learning-source-preview-note.has-error > i, .learning-source-preview[data-state='error'] .learning-source-preview-status > i { color: var(--error); }
.learning-source-preview-note > button { min-height: 36px; flex: none; padding-inline: 12px; font-size: 12px; }
.learning-source-preview-empty { display: grid; height: 100%; min-height: 120px; align-content: center; justify-items: center; gap: 12px; text-align: center; color: var(--ui-text-sub); }
.learning-source-preview-empty > i { color: var(--ui-accent-text); font-size: 28px; line-height: 1; }
.learning-source-preview-empty strong { color: var(--ui-text-main); font-size: 14px; font-weight: 500; line-height: 22px; }
.learning-source-preview-empty p { margin: 0; font-size: 12px; line-height: 20px; }
.learning-source-preview-skeleton { position: relative; display: grid; gap: 14px; overflow: hidden; padding-block: 4px; }
.learning-source-preview-skeleton > span { height: 10px; border-radius: 4px; background: var(--ui-fill-hover); }
.learning-source-preview-skeleton > span:first-child { width: 42%; height: 16px; margin-bottom: 18px; }
.learning-source-preview-skeleton > span:nth-child(3n) { width: 82%; }
.learning-source-preview-skeleton > span:last-child { width: 62%; }
.learning-source-preview-skeleton::after { content: ''; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, var(--ui-accent-soft) 50%, transparent 70%); animation: source-preview-sheen 1800ms ease-in-out infinite; pointer-events: none; }
.learning-source-preview-activity { position: absolute; top: 0; inset-inline: 0; z-index: 1; height: 2px; overflow: hidden; background: var(--ui-accent-soft); pointer-events: none; }
.learning-source-preview-activity::after { content: ''; display: block; width: 35%; height: 100%; background: var(--ui-accent-text); animation: source-preview-reading 1500ms ease-in-out infinite; }
@keyframes source-preview-sheen { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
@keyframes source-preview-reading { from { transform: translateX(-100%); } to { transform: translateX(390%); } }
@media (max-width: 600px) { .learning-source-preview-reader { padding: 16px; } }
@media (prefers-reduced-motion: reduce) { .learning-source-preview-skeleton::after, .learning-source-preview-activity::after { animation: none; } .learning-source-preview-skeleton::after { display: none; } .learning-source-preview-activity::after { width: 100%; opacity: .5; } }
@media (forced-colors: active) { .learning-source-preview-skeleton::after { display: none; } .learning-source-preview-activity::after { background: Highlight; } }
</style>
