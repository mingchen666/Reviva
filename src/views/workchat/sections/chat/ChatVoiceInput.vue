<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps({
  status: String,
  error: String,
  text: String,
  duration: String,
  level: Number,
  realtime: Boolean,
  streaming: Boolean,
  modelName: String,
  canRetry: Boolean,
  canRecord: { type: Boolean, default: true },
  projectedLength: { type: Number, default: 0 },
  maxLength: { type: Number, default: 2000 },
})
defineEmits(['cancel', 'finish', 'retry', 'restart', 'keep', 'settings'])
const { t, locale } = useI18n()
const panel = ref(null)
const preview = ref(null)
const followsLatest = ref(true)
const excessLength = computed(() => Math.max(0, props.projectedLength - props.maxLength))
const title = computed(() => ({
  preparing: t('workchat.voice.preparing'),
  recording: props.realtime ? t('workchat.voice.liveTranscribing') : t('workchat.voice.recording'),
  transcribing: props.realtime ? t('workchat.voice.finalizing') : props.streaming ? t('workchat.voice.streamingTranscription') : t('workchat.voice.transcribing'),
  error: t('workchat.voice.incomplete'),
})[props.status] || '')
const modeLabel = computed(() => t(props.realtime
  ? 'workchat.voice.modes.realtime'
  : props.streaming ? 'workchat.voice.modes.streaming' : 'workchat.voice.modes.recorded'))
const hearingSound = computed(() => props.level > 0.03)
const bars = computed(() => [0.25, 0.45, 0.7, 0.5, 0.85, 1, 0.7, 0.5, 0.9, 0.65, 0.4, 0.75, 0.5, 0.35, 0.2].map(weight => Math.max(0.1, Math.min(1, props.level || 0) * weight)))
const instruction = computed(() => t(props.realtime
  ? 'workchat.voice.modeDescriptions.realtime'
  : props.streaming ? 'workchat.voice.modeDescriptions.streaming' : 'workchat.voice.modeDescriptions.recorded'))
watch(() => props.status, async (status, previous) => {
  if (typeof document === 'undefined') return
  const moveFocus = !previous || panel.value?.contains(document.activeElement)
  await nextTick()
  if (!moveFocus) return
  const action = status === 'recording' ? 'finish' : status === 'error'
    ? (props.text ? 'keep' : props.canRetry ? 'retry' : props.canRecord ? 'restart' : 'settings') : 'cancel'
  panel.value?.querySelector(`[data-voice-action="${action}"]`)?.focus({ preventScroll: true })
}, { immediate: true })
watch(() => props.text, async () => {
  const element = preview.value
  const follows = !element || element.scrollHeight - element.scrollTop - element.clientHeight < 32
  await nextTick()
  if (follows) scrollToLatest()
  else updateScrollPosition()
}, { flush: 'pre' })
function updateScrollPosition() {
  const element = preview.value
  followsLatest.value = !element || element.scrollHeight - element.scrollTop - element.clientHeight < 32
}
function scrollToLatest() {
  if (preview.value) preview.value.scrollTop = preview.value.scrollHeight
  followsLatest.value = true
}
</script>

<template>
  <section ref="panel" class="voice-input" :class="[{ 'voice-input-error': status === 'error' }, { 'voice-input--en': locale === 'en' }]" :aria-label="$t('workchat.voice.title')">
    <div class="voice-input-header">
      <div class="voice-input-heading">
        <div class="voice-input-state">
          <span v-if="status === 'recording'" class="voice-input-dot" aria-hidden="true" />
          <i v-else :class="status === 'error' ? 'ri-error-warning-line' : 'ri-loader-4-line voice-input-spinner'" aria-hidden="true" />
          <span role="status" aria-live="polite" aria-atomic="true">{{ title }}</span>
        </div>
        <div class="voice-input-source">
          <span class="voice-input-model" :title="modelName">{{ modelName || $t('workchat.voice.modelNotConfigured') }}</span>
          <span v-if="modelName" class="voice-input-mode">{{ modeLabel }}</span>
        </div>
      </div>
      <time v-if="status === 'recording' || status === 'transcribing'" class="voice-input-time" :aria-label="$t('workchat.voice.duration', { duration })">{{ duration }}</time>
      <button v-else-if="status === 'error'" type="button" data-voice-action="cancel" class="voice-input-action" @click="$emit('cancel')" :aria-label="$t('workchat.voice.close')"><i class="ri-close-line" aria-hidden="true" /></button>
    </div>
    <div class="voice-input-content">
      <div v-if="text" class="voice-input-preview-heading"><span>{{ $t('workchat.voice.transcript') }} <span class="voice-input-text-count">{{ text.length }} {{ $t('workchat.input.characters') }}</span></span><button v-if="!followsLatest" type="button" class="voice-input-follow" @click="scrollToLatest">{{ $t('workchat.voice.latest') }}<i class="ri-arrow-down-line" aria-hidden="true" /></button></div>
      <div ref="preview" class="voice-input-preview" :class="{ 'voice-input-preview-text': text }" :tabindex="text ? 0 : undefined" :role="text ? 'region' : undefined" :aria-label="text ? $t('workchat.voice.transcript') : undefined" aria-live="off" @scroll="updateScrollPosition">
        <p v-if="text" class="voice-input-transcript">{{ text }}</p>
        <div v-else class="voice-input-placeholder">
          <span v-if="status === 'recording'" class="voice-input-meter" aria-hidden="true">
            <span v-for="(scale, index) in bars" :key="index" :style="{ transform: `scaleY(${scale})` }" />
          </span>
          <div v-if="status === 'preparing'" class="voice-input-instruction"><strong>{{ $t('workchat.voice.ready') }}</strong><span>{{ $t('workchat.voice.allowPermission') }}</span></div>
          <div v-else-if="status === 'recording'" class="voice-input-instruction"><strong>{{ $t(hearingSound ? 'workchat.voice.soundReceived' : 'workchat.voice.startSpeaking') }}</strong><span>{{ instruction }}</span></div>
          <div v-else-if="status === 'transcribing'" class="voice-input-instruction"><strong>{{ $t(realtime ? 'workchat.voice.finishing' : 'workchat.voice.converting') }}</strong><span>{{ $t(realtime ? 'workchat.voice.waitingFinal' : streaming ? 'workchat.voice.textWillAppear' : 'workchat.voice.insertWhenReady') }}</span></div>
        </div>
      </div>
      <p v-if="text" class="voice-input-budget" :class="{ 'voice-input-budget-over': excessLength }"><span>{{ $t('workchat.voice.insertedLength', { count: projectedLength }) }} / {{ maxLength }}</span><span v-if="excessLength">{{ $t('workchat.voice.overLimit', { count: excessLength }) }}</span></p>
      <p v-if="status === 'error'" class="voice-input-error-message" role="alert" tabindex="0">{{ error }}</p>
    </div>
    <div class="voice-input-footer">
      <template v-if="status === 'error'">
        <div class="voice-input-recovery">
          <button v-if="text" type="button" data-voice-action="keep" class="voice-input-action voice-input-primary" @click="$emit('keep')">{{ $t('workchat.voice.keepText') }}</button>
          <button v-if="canRetry" type="button" data-voice-action="retry" class="voice-input-action" :class="{ 'voice-input-primary': !text }" @click="$emit('retry')">{{ $t('workchat.voice.retry') }}</button>
          <button v-if="canRecord" type="button" data-voice-action="restart" class="voice-input-action" :class="{ 'voice-input-primary': !text && !canRetry }" @click="$emit('restart')">{{ $t('workchat.voice.restart') }}</button>
          <button type="button" data-voice-action="settings" class="voice-input-action" :class="{ 'voice-input-primary': !text && !canRetry && !canRecord }" @click="$emit('settings')">{{ $t('workchat.voice.settings') }}</button>
        </div>
      </template>
      <template v-else>
        <span class="voice-input-hint">{{ $t(status === 'recording' ? 'workchat.voice.insertDraft' : 'workchat.voice.draftOnly') }}<span class="voice-input-shortcut">{{ $t('workchat.voice.escapeCancel') }}</span></span>
        <div class="voice-input-actions">
          <button type="button" data-voice-action="cancel" class="voice-input-action voice-input-secondary" @click="$emit('cancel')">{{ $t('workchat.voice.cancel') }}</button>
          <button v-if="status === 'recording'" type="button" data-voice-action="finish" class="voice-input-action voice-input-primary" @click="$emit('finish')"><i class="ri-stop-fill" aria-hidden="true" />{{ $t('workchat.voice.finish') }}</button>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.voice-input { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; gap: 12px; padding: 16px; overflow: hidden; color: var(--ui-text-main); }
.voice-input-header, .voice-input-footer, .voice-input-state, .voice-input-actions, .voice-input-recovery { display: flex; align-items: center; gap: 8px; }
.voice-input-header, .voice-input-footer { flex: none; justify-content: space-between; }
.voice-input-heading { min-width: 0; flex: 1; }
.voice-input-state { min-width: 0; font-size: 14px; font-weight: 600; line-height: 1.5; }
.voice-input-state > i { font-size: 16px; color: var(--ui-accent-text); }
.voice-input-time { flex: none; padding-left: 8px; color: var(--ui-text-main); font-size: 22px; line-height: 1.2; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: -.02em; }
.voice-input-source { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 8px; min-width: 0; margin-top: 4px; font-size: 12px; line-height: 1.5; color: var(--ui-text-sub); }
.voice-input-mode { flex: none; }
.voice-input-actions, .voice-input-recovery { flex-shrink: 0; gap: 8px; }
.voice-input-action { display: inline-flex; justify-content: center; align-items: center; gap: 5px; min-height: var(--ui-control-height, 34px); padding: 6px 12px; border: 1px solid transparent; border-radius: var(--ui-radius-control, 6px); background: transparent; color: var(--ui-text-sub); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; white-space: nowrap; transition: background-color 140ms ease, color 140ms ease; }
.voice-input-action:hover { background: var(--ui-bg-4); color: var(--ui-text-main); }
.voice-input-action:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: -3px; }
.voice-input-primary { border-color: var(--ui-accent-soft-border); background: var(--ui-accent-soft); color: var(--ui-text-main); font-weight: 600; }
.voice-input-primary:hover { background: var(--ui-accent-soft-strong); color: var(--ui-text-main); }
.voice-input-primary:active { border-color: var(--ui-focus-ring); }
.voice-input-secondary { border-color: var(--ui-control-border, var(--ui-border-panel)); color: var(--ui-text-main); }
.voice-input-content { display: flex; flex-direction: column; gap: 8px; min-height: 0; overflow: hidden; }
.voice-input-preview-heading { display: flex; justify-content: space-between; align-items: center; flex: none; gap: 8px; color: var(--ui-text-sub); font-size: 12px; line-height: 1.5; }
.voice-input-text-count { margin-left: 6px; font-variant-numeric: tabular-nums; }
.voice-input-follow { flex: none; background: transparent; color: var(--ui-accent-text); font: inherit; font-size: 12px; }
.voice-input-preview { flex: 0 1 auto; min-height: 0; max-height: 144px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--ui-scrollbar, var(--ui-border-panel)) transparent; overscroll-behavior: contain; }
.voice-input-preview-text { padding: 10px 12px; border: 1px solid var(--ui-border-card); border-radius: var(--ui-radius-control); background: var(--ui-bg-3); }
.voice-input-preview:focus-visible, .voice-input-follow:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: -2px; }
.voice-input-budget { display: flex; flex-wrap: wrap; flex: none; gap: 2px 12px; margin: 0; color: var(--ui-text-sub); font-size: 12px; line-height: 1.6; font-variant-numeric: tabular-nums; }
.voice-input-budget-over { color: var(--ui-text-main); }
.voice-input-budget-over > span:last-child { font-weight: 500; }
.voice-input-placeholder { display: flex; align-items: center; gap: 16px; min-height: 64px; color: var(--ui-text-sub); font-size: 12px; line-height: 1.7; }
.voice-input-instruction { display: grid; gap: 3px; min-width: 0; }
.voice-input-instruction strong { color: var(--ui-text-main); font-size: 13px; font-weight: 500; }
.voice-input-transcript { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: var(--ui-size-content, 14px); line-height: 1.8; }
.voice-input-dot { width: 6px; height: 6px; flex: 0 0 6px; border-radius: 50%; background: var(--error); }
.voice-input-meter { display: inline-flex; align-items: center; justify-content: center; gap: 2px; width: 64px; height: 36px; flex-shrink: 0; }
.voice-input-meter > span { width: 3px; height: 32px; border-radius: 2px; background: var(--ui-accent-text); transition: transform 100ms ease-out; }
.voice-input-footer { min-height: 34px; padding-top: 12px; border-top: 1px solid var(--ui-border-card); color: var(--ui-text-sub); font-size: 12px; gap: 12px; }
.voice-input-model { min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.voice-input-hint { min-width: 0; line-height: 1.7; }
.voice-input-shortcut { display: block; font-size: 11px; }
.voice-input-error-message { flex: 0 1 auto; min-height: 24px; max-height: 96px; overflow-y: auto; margin: 0; padding-right: 4px; color: var(--ui-text-main); overflow-wrap: anywhere; font-size: 12px; line-height: 1.7; scrollbar-width: thin; scrollbar-color: var(--ui-border-panel) transparent; }
.voice-input-error-message:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: -2px; }
.voice-input-error .voice-input-state > i { color: var(--error); }
.voice-input-error .voice-input-footer { align-items: flex-start; flex-wrap: wrap; }
.voice-input-recovery { max-width: 100%; flex-wrap: wrap; justify-content: flex-end; margin-left: auto; }
.voice-input-error .voice-input-preview:has(.voice-input-placeholder) { display: none; }
.voice-input-spinner { animation: voice-input-spin 1s linear infinite; }
@keyframes voice-input-spin { to { transform: rotate(360deg); } }
@container (max-width: 480px) {
  .voice-input { padding: 12px; }
  .voice-input-state { gap: 6px; }
  .voice-input-footer { gap: 8px; }
  .voice-input-recovery { margin-left: auto; flex-wrap: wrap; }
  .voice-input-hint { font-size: 12px; }
}
@container (max-width: 380px) {
  .voice-input-footer { flex-wrap: wrap; }
  .voice-input-hint { width: 100%; }
  .voice-input-shortcut { display: inline; margin-left: 8px; }
  .voice-input-actions { margin-left: auto; }
  .voice-input-recovery { width: 100%; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
}
@media (max-height: 480px) {
  .voice-input { gap: 8px; padding-block: 10px; }
  .voice-input-preview { max-height: 96px; }
  .voice-input-placeholder { min-height: 40px; }
  .voice-input-footer { flex-wrap: nowrap; padding-top: 8px; gap: 8px; }
  .voice-input-hint { width: auto; font-size: 11px; }
  .voice-input-shortcut { display: block; margin-left: 0; }
  .voice-input-action { padding-inline: 8px; }
  .voice-input-actions { gap: 4px; }
}
@media (pointer: coarse) {
  .voice-input-action { min-height: 44px; }
}
@media (prefers-reduced-motion: reduce) {
  .voice-input-spinner { animation: none; }
  .voice-input-action, .voice-input-meter > span { transition: none; }
}
</style>
