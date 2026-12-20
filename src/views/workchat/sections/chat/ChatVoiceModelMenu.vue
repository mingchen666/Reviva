<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { speechInputModeLabel } from '@/utils/speechInputMode'

const props = defineProps({
  anchor: Object,
  models: { type: Array, default: () => [] },
  selectedRef: String,
})
const emit = defineEmits(['select', 'close', 'dismiss', 'settings'])
const { t } = useI18n()
const menu = ref(null)
const menuStyle = ref({})
const hasTopLayer = typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function'

function positionMenu(event) {
  if (event?.target instanceof Node && menu.value?.contains(event.target)) return
  if (!props.anchor?.isConnected) { emit('dismiss'); return }
  const rect = props.anchor.getBoundingClientRect()
  const above = rect.top - 20
  const below = window.innerHeight - rect.bottom - 20
  const up = above >= below
  const width = Math.min(360, window.innerWidth - 24)
  menuStyle.value = {
    width: `${width}px`,
    left: `${Math.max(12, Math.min(rect.left, window.innerWidth - width - 12))}px`,
    top: up ? 'auto' : `${rect.bottom + 8}px`,
    bottom: up ? `${window.innerHeight - rect.top + 8}px` : 'auto',
    maxHeight: `${Math.max(0, Math.min(420, up ? above : below))}px`,
  }
}
function onKeydown(event) {
  if (event.isComposing) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    emit('close')
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  const options = Array.from(menu.value?.querySelectorAll('[role="option"]') || [])
  if (!options.length) return
  event.preventDefault()
  const current = options.indexOf(document.activeElement)
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
    : (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
  options[index].focus({ preventScroll: true })
  options[index].scrollIntoView({ block: 'nearest' })
}
function onOutside(event) {
  if (!menu.value?.contains(event.target) && !props.anchor?.contains(event.target)) emit('dismiss')
}
onMounted(async () => {
  positionMenu()
  await nextTick()
  if (!menu.value?.isConnected) return
  if (hasTopLayer) menu.value.showPopover()
  const selected = menu.value.querySelector('[aria-selected="true"]') || menu.value.querySelector('[role="option"]') || menu.value.querySelector('.voice-model-settings')
  selected?.focus({ preventScroll: true })
  selected?.scrollIntoView({ block: 'nearest' })
  window.addEventListener('resize', positionMenu)
  window.addEventListener('scroll', positionMenu, true)
  document.addEventListener('pointerdown', onOutside, true)
  document.addEventListener('focusin', onOutside, true)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', positionMenu)
  window.removeEventListener('scroll', positionMenu, true)
  document.removeEventListener('pointerdown', onOutside, true)
  document.removeEventListener('focusin', onOutside, true)
  if (hasTopLayer && menu.value?.matches(':popover-open')) menu.value.hidePopover()
})
</script>

<template>
  <Teleport to="body">
    <div id="voice-model-dropdown" ref="menu" :popover="hasTopLayer ? 'manual' : undefined" class="voice-model-menu" :style="menuStyle" @keydown="onKeydown">
      <div class="voice-model-header">
        <span><i class="ri-mic-line" aria-hidden="true" />{{ $t('workchat.voice.title') }}</span>
        <button type="button" class="voice-model-close" :aria-label="$t('workchat.voice.close')" @click="emit('close')"><i class="ri-close-line" aria-hidden="true" /></button>
      </div>
      <div class="voice-model-list" role="listbox" :aria-label="$t('workchat.voice.title')">
        <button v-for="model in models" :key="model.ref" type="button" role="option" :tabindex="model.ref === selectedRef ? 0 : -1" :aria-selected="model.ref === selectedRef" class="voice-model-card" @click="emit('select', model.ref)">
          <div class="voice-model-details">
            <span class="voice-model-name" :title="model.modelName || model.modelId">{{ model.modelName || model.modelId }}</span>
            <span class="voice-model-meta"><span class="voice-model-provider" :title="model.providerName">{{ model.providerName }}</span><span class="voice-model-mode">{{ speechInputModeLabel(model.providerId, model.modelId, model.streaming) }}</span></span>
          </div>
          <i v-if="model.ref === selectedRef" class="ri-check-line voice-model-check" aria-hidden="true" />
        </button>
        <p v-if="!models.length" class="voice-model-empty">{{ $t('workchat.voice.modelNotConfigured') }}. {{ $t('workchat.common.openSettings') }}.</p>
      </div>
      <div class="voice-model-footer"><button type="button" class="voice-model-settings" @click="emit('settings')"><i class="ri-settings-3-line" aria-hidden="true" />{{ $t('workchat.voice.settings') }}<i class="ri-arrow-right-s-line" aria-hidden="true" /></button></div>
    </div>
  </Teleport>
</template>

<style scoped>
.voice-model-menu { position: fixed; inset: auto; z-index: 9999; display: flex; flex-direction: column; margin: 0; padding: 0; overflow: hidden; border: 1px solid var(--ui-border-panel); border-radius: var(--ui-radius-card, 12px); background: var(--ui-popover-bg, var(--ui-bg-2)); color: var(--ui-text-main); font-family: var(--ui-font-family); box-shadow: var(--ui-shadow-popup); }
.voice-model-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex: none; padding: 8px 12px; border-bottom: 1px solid var(--ui-border-card); font-size: 13px; font-weight: 600; }
.voice-model-header > span { display: inline-flex; align-items: center; gap: 8px; }
.voice-model-header > span > i { color: var(--ui-accent-text); font-size: 16px; }
.voice-model-close { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 32px; height: 32px; border: 0; border-radius: var(--ui-radius-control); background: transparent; color: var(--ui-text-sub); font-size: 18px; }
.voice-model-list { min-height: 0; padding: 6px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--ui-scrollbar, var(--ui-border-panel)) transparent; }
.voice-model-card { display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px; border: 1px solid transparent; border-radius: var(--ui-radius-control); background: transparent; color: var(--ui-text-main); font: inherit; text-align: left; cursor: pointer; }
.voice-model-card:hover, .voice-model-close:hover, .voice-model-settings:hover { background: var(--ui-bg-3); }
.voice-model-card[aria-selected='true'] { border-color: var(--ui-accent-soft-border); background: var(--ui-accent-soft); }
.voice-model-details { min-width: 0; flex: 1; }
.voice-model-name { display: -webkit-box; overflow: hidden; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; font-size: 13px; font-weight: 500; line-height: 1.5; }
.voice-model-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin-top: 4px; font-size: 12px; line-height: 1.5; color: var(--ui-text-sub); }
.voice-model-provider { min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.voice-model-mode { color: var(--ui-text-sub); }
.voice-model-check { flex: none; color: var(--ui-accent-text); font-size: 18px; }
.voice-model-empty { margin: 0; padding: 16px 10px; color: var(--ui-text-sub); font-size: 12px; line-height: 1.7; }
.voice-model-footer { flex: none; padding: 6px; border-top: 1px solid var(--ui-border-card); }
.voice-model-settings { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 34px; padding: 6px 10px; border: 0; border-radius: var(--ui-radius-control); background: transparent; color: var(--ui-accent-text); font: inherit; font-size: 12px; cursor: pointer; }
.voice-model-settings > i:last-child { margin-left: auto; }
.voice-model-card:focus-visible, .voice-model-close:focus-visible, .voice-model-settings:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: -2px; }
@media (pointer: coarse) { .voice-model-close { width: 44px; height: 44px; } .voice-model-settings { min-height: 44px; } }
</style>
