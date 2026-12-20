<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import { t, resolvedLocale } from '@/i18n'

const props = defineProps({
  id: { type: String, required: true },
  label: { type: String, required: true },
  descriptionId: String,
  value: String,
  display: String,
  icon: String,
  options: { type: Array, required: true },
  searchable: Boolean,
  busy: Boolean,
  disabled: Boolean,
})
const emit = defineEmits(['select'])
const appStore = useAppStore()
const trigger = ref(null)
const menu = ref(null)
const search = ref('')
const position = ref(null)
const selected = computed(() => props.options.find(item => item.value === props.value))
const filtered = computed(() => {
  const term = search.value.trim().toLowerCase()
  return term ? props.options.filter(item => item.label.toLowerCase().includes(term)) : props.options
})

function close(restore = true) {
  if (!position.value) return
  position.value = null
  window.removeEventListener('resize', close)
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('focusin', outside, true)
  document.removeEventListener('scroll', scroll, true)
  if (restore) trigger.value?.focus({ preventScroll: true })
}

function outside(event) {
  if (!trigger.value?.contains(event.target) && !menu.value?.contains(event.target)) close(false)
}

function scroll(event) {
  if (!menu.value?.contains(event.target)) close()
}

async function open(last = false) {
  if (props.busy || props.disabled) return
  if (position.value) return close()
  trigger.value.focus({ preventScroll: true })
  const rect = trigger.value.getBoundingClientRect()
  const below = window.innerHeight - rect.bottom - 14
  const above = rect.top - 14
  const upward = below < 300 && above > below
  const width = Math.min(window.innerWidth - 24, Math.max(rect.width, 260))
  search.value = ''
  position.value = {
    width: `${width}px`, left: `${Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12))}px`,
    [upward ? 'bottom' : 'top']: `${(upward ? window.innerHeight - rect.top : rect.bottom) + 6}px`,
    maxHeight: `${Math.min(300, upward ? above : below)}px`,
  }
  await nextTick()
  if (!menu.value) return
  const initial = last ? menu.value.querySelector('button:last-of-type') : menu.value.querySelector('input, [aria-checked="true"]')
  const target = initial || menu.value.querySelector('button, input')
  target?.focus({ preventScroll: true })
  if (target) menu.value.scrollTop = Math.max(0, target.offsetTop - menu.value.clientHeight / 2)
  window.addEventListener('resize', close)
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('focusin', outside, true)
  document.addEventListener('scroll', scroll, true)
}

function select(value) {
  close()
  emit('select', value)
}

function onKey(event) {
  if (event.isComposing) return
  if (event.key === 'Tab') return close()
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    return close()
  }
  if (event.target.tagName === 'INPUT' && event.key === 'Enter') {
    event.preventDefault()
    event.stopPropagation()
    if (filtered.value.length) select(filtered.value[0].value)
    return
  }
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const nodes = Array.from(menu.value.querySelectorAll('input, button'))
  const index = nodes.indexOf(event.target)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? nodes.length - 1
    : (index + (event.key === 'ArrowDown' ? 1 : -1) + nodes.length) % nodes.length
  nodes[next]?.focus()
}

watch(resolvedLocale, () => close())
onBeforeUnmount(() => close(false))
</script>

<template>
  <button :id="id" ref="trigger" type="button" class="picker-trigger flex items-center gap-2 w-full text-left fs-label"
    :class="searchable ? ['model-trigger border transition-colors', appStore.isDark ? 'bg-d0 border-d4' : 'bg-white border-bdrF'] : 'layout-trigger'"
    :aria-describedby="descriptionId" aria-haspopup="menu" :aria-controls="position ? `${id}-menu` : undefined"
    :aria-expanded="!!position" :disabled="disabled" :aria-disabled="busy || disabled" :aria-busy="busy" :aria-label="`${label} — ${display || selected?.label}`"
    @click="open()" @keydown.down.prevent="open()" @keydown.up.prevent="open(true)">
    <i :class="[icon || selected?.icon, 'shrink-0 text-[16px]']" aria-hidden="true" />
    <span class="flex-1 min-w-0" :class="[searchable ? 'font-medium' : 'font-semibold', { 'model-name': searchable && value }]">{{ display || selected?.label }}</span>
    <i :class="busy ? 'ri-loader-4-line animate-spin' : position ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'" aria-hidden="true" />
  </button>
  <Teleport to="body">
    <div v-if="position" :id="`${id}-menu`" ref="menu" role="menu" :aria-label="label" :style="position"
      class="settings-picker-menu fixed z-50 overflow-y-auto thin-scroll fs-label" :class="searchable ? 'model-menu' : 'p-1'" @keydown="onKey">
      <div v-if="searchable" class="model-search sticky top-0 px-2.5 py-2">
        <i class="ri-search-line absolute left-4 top-1/2 -translate-y-1/2 text-[13px]" />
        <input v-model="search" :placeholder="t('settings.defaultModels.search')" :aria-label="t('settings.defaultModels.search')"
          class="w-full rounded-md pl-7 pr-2 min-h-7 py-1 border" />
      </div>
      <div v-if="!filtered.length" class="px-3 py-4 text-center fs-caption" role="status">{{ t(options.length ? 'settings.defaultModels.noMatch' : 'settings.defaultModels.empty') }}</div>
      <template v-for="(option, index) in filtered" :key="option.value">
        <div v-if="option.group && option.group !== filtered[index - 1]?.group" class="model-group px-3.5 py-1 font-semibold fs-label">{{ option.group }}</div>
        <button type="button" role="menuitemradio" tabindex="-1" :aria-checked="value === option.value"
          class="w-full flex items-center gap-2 text-left" :class="searchable ? 'px-2.5 py-1.5' : 'rounded-md p-2'" @click="select(option.value)">
          <i v-if="searchable" class="ri-check-line text-[13px] shrink-0 w-[14px]" :class="{ 'opacity-0': value !== option.value }" />
          <i v-if="option.icon" :class="[option.icon, 'option-icon text-[16px]']" />
          <span class="flex-1 min-w-0">
            <span class="block font-medium">{{ option.label }}</span>
            <span v-if="option.desc" class="block fs-caption mt-0.5">{{ option.desc }}</span>
          </span>
          <i v-if="!searchable && value === option.value" class="ri-check-line shrink-0" />
        </button>
      </template>
    </div>
  </Teleport>
</template>

<style scoped>
.layout-trigger, .settings-picker-menu {
  border: 1px solid var(--ui-border-panel);
  border-radius: var(--ui-radius-control, 8px);
  color: var(--ui-text-main);
  background: var(--ui-bg-3);
  overflow-wrap: anywhere;
  white-space: normal;
}
.picker-trigger { min-height: 38px; padding: 6px 11px; overflow-wrap: anywhere; white-space: normal; }
.picker-trigger > i { color: var(--ui-text-aux); font-size: 16px; flex-shrink: 0; }
.picker-trigger:not(.model-trigger) > i:first-child { color: var(--brand); }
.picker-trigger:lang(zh-CN) { font-size: 12px; padding-block: 0; }
.picker-trigger.model-trigger {
  min-height: 2rem;
  padding-inline: .75rem;
  border-radius: .375rem;
  color: var(--ui-text-sub);
  font-size: max(14px, var(--ui-size-label, 12px));
}
.model-trigger:lang(zh-CN), .model-trigger > i { font-size: 14px; }
.model-trigger:lang(zh-CN):not(:focus)[aria-expanded=false] > .model-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.picker-trigger:hover, .picker-trigger[aria-expanded=true] { border-color: var(--brand); }
.settings-picker-menu { box-shadow: 0 12px 30px rgb(0 0 0 / 22%); overscroll-behavior: contain; }
.model-menu { background: var(--ui-bg-2); border-radius: .375rem; scroll-padding-top: 3rem; }
.model-search { background: inherit; color: var(--ui-text-aux); z-index: 1; }
.model-group { color: var(--ui-text-aux); }
.model-menu input { background: var(--ui-bg-0); color: var(--ui-text-sub); border-color: var(--ui-border-card); font-size: max(12.5px, var(--ui-size-label)); }
.model-menu button { font-size: max(13px, var(--ui-size-label)); }
.settings-picker-menu button { color: var(--ui-text-sub); overflow-wrap: anywhere; white-space: normal; }
.settings-picker-menu .fs-caption { color: var(--ui-text-aux); }
.option-icon { flex: 0 0 30px; line-height: 30px; text-align: center; border-radius: 8px; background: var(--ui-bg-2); }
#navigation-layout-menu:lang(zh-CN) button { font-size: 12px; line-height: 1.3; }
#navigation-layout-menu:lang(zh-CN) .fs-caption { font-size: 10px; }
.settings-picker-menu button:is(:hover, :focus-visible, [aria-checked=true]) {
  color: var(--brand);
  background: color-mix(in srgb, var(--brand) 10%, var(--ui-bg-3));
}
.picker-trigger:focus-visible, .settings-picker-menu :focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }
</style>
