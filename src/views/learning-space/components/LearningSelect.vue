<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

// A scoped select uses the native popover top layer to escape scrolling dialogs
// while remaining their DOM descendant for theme inheritance and focus trapping.
const props = defineProps({
  id: { type: String, required: true },
  modelValue: { type: [String, Number, Boolean], default: '' },
  options: { type: Array, default: () => [] },
  label: { type: String, default: '' },
  placeholder: { type: String, default: '请选择' },
  disabled: Boolean,
  autofocus: Boolean,
  searchable: Boolean,
  descriptionId: { type: String, default: '' },
  menuWidth: { type: Number, default: 200 },
  alignMenuEnd: Boolean,
})
const emit = defineEmits(['update:modelValue'])
const rootEl = ref(null)
const triggerEl = ref(null)
const menuEl = ref(null)
const searchEl = ref(null)
const open = ref(false)
const active = ref(-1)
const query = ref('')
const menuStyle = ref({})
const selected = computed(() => props.options.find(option => option.value === props.modelValue))
const filtered = computed(() => {
  const term = props.searchable ? query.value.trim().toLocaleLowerCase() : ''
  return props.options.map((option, index) => ({ option, index })).filter(({ option }) => !term || [option.label, option.description, option.searchText].filter(Boolean).join(' ').toLocaleLowerCase().includes(term))
})
const enabled = computed(() => filtered.value.filter(({ option }) => !option.disabled).map(({ index }) => index))
let search = ''
let searchTimer

function positionMenu(event) {
  if (!open.value || !triggerEl.value || menuEl.value?.contains(event?.target)) return
  const rect = triggerEl.value.getBoundingClientRect()
  const below = window.innerHeight - rect.bottom - 12
  const above = rect.top - 12
  const up = below < 180 && above > below
  const width = Math.min(Math.max(props.menuWidth, rect.width), window.innerWidth - 24)
  const left = props.alignMenuEnd ? rect.right - width : rect.left
  menuStyle.value = {
    width: `${width}px`, left: `${Math.max(12, Math.min(left, window.innerWidth - width - 12))}px`,
    top: up ? 'auto' : `${rect.bottom + 6}px`, bottom: up ? `${window.innerHeight - rect.top + 6}px` : 'auto',
    maxHeight: `${Math.max(48, Math.min(280, up ? above : below))}px`,
  }
}
async function revealActive() {
  await nextTick()
  menuEl.value?.querySelector(`[data-option-index="${active.value}"]`)?.scrollIntoView({ block: 'nearest' })
}
async function openMenu() {
  if (props.disabled || triggerEl.value?.matches(':disabled')) return
  open.value = true
  const index = props.options.findIndex(option => option.value === props.modelValue && !option.disabled)
  active.value = index >= 0 ? index : (enabled.value[0] ?? -1)
  await nextTick()
  if (!open.value) return
  positionMenu()
  await nextTick()
  if (!open.value) return
  menuEl.value?.showPopover?.()
  if (props.searchable) searchEl.value?.focus()
  revealActive()
}
function closeMenu() {
  menuEl.value?.hidePopover?.()
  open.value = false
  query.value = ''
  clearTimeout(searchTimer)
  search = ''
}
function choose(index) {
  const option = props.options[index]
  if (!option || option.disabled || props.disabled || triggerEl.value?.matches(':disabled')) return
  emit('update:modelValue', option.value)
  closeMenu()
  triggerEl.value?.focus()
}
function onKey(event) {
  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
  const editing = event.target === searchEl.value
  if (event.key === 'Tab') { closeMenu(); if (editing) triggerEl.value?.focus(); return }
  if (event.key === 'Escape') return
  if (['ArrowDown', 'ArrowUp'].includes(event.key) || (!editing && ['Home', 'End'].includes(event.key))) {
    event.preventDefault()
    if (!open.value) { openMenu(); return }
    const indices = enabled.value
    if (!indices.length) { active.value = -1; return }
    const pos = indices.indexOf(active.value)
    active.value = event.key === 'Home' ? indices[0] : event.key === 'End' ? indices.at(-1) : indices[(pos + (event.key === 'ArrowDown' ? 1 : -1) + indices.length) % indices.length]
    revealActive()
  } else if (event.key === 'Enter' || (!editing && event.key === ' ')) {
    event.preventDefault()
    if (open.value) choose(active.value)
    else openMenu()
  } else if (!editing && event.key.length === 1) {
    event.preventDefault()
    if (!open.value) openMenu()
    if (props.searchable) { query.value += event.key; return }
    search += event.key.toLocaleLowerCase()
    clearTimeout(searchTimer)
    searchTimer = setTimeout(() => { search = '' }, 650)
    const index = props.options.findIndex(option => !option.disabled && String(option.label).toLocaleLowerCase().startsWith(search))
    if (index >= 0) { active.value = index; revealActive() }
  }
}
function clearSearch() { query.value = ''; searchEl.value?.focus() }
function outside(event) { if (!rootEl.value?.contains(event.target)) closeMenu() }
function escape(event) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
  closeMenu()
  triggerEl.value?.focus()
}
function removeListeners() {
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('keydown', escape, true)
  window.removeEventListener('resize', positionMenu)
  window.removeEventListener('scroll', positionMenu, true)
}
watch(open, value => {
  removeListeners()
  if (!value) return
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('keydown', escape, true)
  window.addEventListener('resize', positionMenu)
  window.addEventListener('scroll', positionMenu, true)
})
watch(() => props.disabled, value => { if (value) closeMenu() })
watch(() => props.options, () => { if (open.value) closeMenu() }, { deep: true })
watch(query, () => { if (open.value) { active.value = enabled.value[0] ?? -1; revealActive() } })
onBeforeUnmount(() => { removeListeners(); clearTimeout(searchTimer); menuEl.value?.hidePopover?.() })
</script>

<template>
  <div ref="rootEl" class="learning-select min-w-0" @focusout="event => { if (event.relatedTarget && !rootEl?.contains(event.relatedTarget)) closeMenu() }">
    <button :id="id" ref="triggerEl" type="button" role="combobox" class="learning-select-trigger flex min-h-10 w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-normal" :value="String(modelValue ?? '')" :disabled="disabled" :autofocus="autofocus" :aria-label="label || undefined" :aria-expanded="open" :aria-controls="`${id}-listbox`" :aria-activedescendant="open && !searchable && active >= 0 ? `${id}-option-${active}` : undefined" :aria-describedby="descriptionId || undefined" aria-haspopup="listbox" :title="selected?.label || placeholder" @click="open ? closeMenu() : openMenu()" @keydown="onKey">
      <span class="min-w-0 flex-1 truncate"><slot name="trigger" :selected="selected">{{ selected?.label || placeholder }}</slot></span><i class="ri-arrow-down-s-line shrink-0 text-base transition-transform" :class="{ 'rotate-180': open }" />
    </button>
    <div v-if="open" :id="`${id}-options`" ref="menuEl" popover="manual" class="learning-select-menu flex flex-col overflow-hidden rounded-xl border p-1.5" :style="menuStyle">
      <div v-if="searchable" class="learning-select-search mb-1.5 flex shrink-0 items-center gap-2 border-b px-2 pb-1.5">
        <i class="learning-select-description ri-search-line shrink-0 text-base" aria-hidden="true" />
        <input :id="`${id}-search`" ref="searchEl" v-model="query" type="text" role="combobox" class="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none" :aria-label="`搜索${label || '选项'}`" :placeholder="`搜索${label || '选项'}`" :aria-controls="`${id}-listbox`" :aria-expanded="open" :aria-activedescendant="active >= 0 ? `${id}-option-${active}` : undefined" aria-autocomplete="list" autocomplete="off" spellcheck="false" @keydown="onKey" />
        <button v-if="query" type="button" class="learning-select-clear flex h-7 w-7 shrink-0 items-center justify-center rounded-md" aria-label="清空搜索" @pointerdown.prevent @click.stop.prevent="clearSearch"><i class="ri-close-line" aria-hidden="true" /></button>
      </div>
      <div :id="`${id}-listbox`" role="listbox" :aria-label="label || selected?.label || placeholder" class="thin-scroll min-h-0 overflow-y-auto">
        <div v-for="{ option, index } in filtered" :id="`${id}-option-${index}`" :key="String(option.value)" :data-option-index="index" :data-value="String(option.value)" role="option" :aria-selected="option.value === modelValue" :aria-disabled="!!option.disabled" class="learning-select-option flex cursor-pointer items-start gap-2 rounded-lg px-3 py-2.5 text-sm font-normal" :class="{ 'is-active': index === active, 'is-selected': option.value === modelValue, 'is-disabled': option.disabled }" @mousemove="active = index" @pointerdown.prevent @click.stop.prevent="choose(index)">
          <slot name="option" :option="option"><span class="min-w-0 flex-1"><span class="block break-words leading-5">{{ option.label }}</span><span v-if="option.description" class="learning-select-description mt-1 block text-xs leading-5">{{ option.description }}</span></span></slot><i v-if="option.value === modelValue" class="ri-check-line shrink-0" aria-hidden="true" />
        </div>
      </div>
      <div v-if="!filtered.length" role="status" class="learning-select-description px-3 py-4 text-xs leading-5">{{ query.trim() && options.length ? '没有找到匹配的选项，试试其他关键词。' : '暂无可选项' }}</div>
    </div>
  </div>
</template>

<style scoped>
.learning-select-trigger { border-color: var(--ui-control-border); background: var(--ui-control-bg-strong, var(--ui-bg-2)); color: var(--ui-text-main); border-radius: var(--ui-radius-control, 10px); }
.learning-select-trigger:hover:not(:disabled) { border-color: var(--ui-accent-text); }
.learning-select-trigger[aria-expanded='true'] { border-color: var(--ui-focus-ring); }
.learning-select .learning-select-trigger:focus-visible { border-color: transparent; outline: 2px solid var(--ui-focus-ring); outline-offset: -2px; }
.learning-select-menu { position: fixed; inset: auto; margin: 0; z-index: 65; border: 1px solid var(--ui-border-card); background: var(--ui-bg-1); color: var(--ui-text-main); box-shadow: var(--ui-shadow-dialog, 0 8px 24px rgba(0,0,0,.12)); }
.learning-select-description { color: var(--ui-text-sub); }
.learning-select-search { border-color: var(--ui-border-card); }
.learning-select-clear:hover { background: var(--ui-bg-2); }
.learning-select-option.is-active { background: var(--ui-fill-hover); }
.learning-select-option.is-selected { color: var(--ui-accent-soft-text); background: var(--ui-accent-soft); }
.learning-select-option.is-selected.is-active { background: var(--ui-accent-soft-strong); }
.learning-select-option.is-selected .learning-select-description { color: inherit; }
.learning-select-option.is-disabled { opacity: .45; cursor: not-allowed; }
</style>
