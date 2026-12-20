<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import '../styles/learning-space.css'

const props = defineProps({
  show: { type: Boolean, default: false },
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  stepLabel: { type: String, default: '' },
  width: { type: String, default: '42rem' },
  panelClass: { type: String, default: '' },
  closeOnBackdrop: { type: Boolean, default: true },
  closable: { type: Boolean, default: true },
  beforeClose: { type: Function, default: null },
})

const emit = defineEmits(['update:show'])
const appStore = useAppStore()
const isDark = computed(() => appStore.isDark)
const panel = ref(null)
let previousBodyOverflow = ''
let previousFocus = null
let locked = false
const closing = ref(false)

async function close(event) {
  if (!props.closable || closing.value) return
  const trigger = event?.currentTarget || document.activeElement
  let accepted = false
  closing.value = true
  try {
    accepted = !props.beforeClose || await props.beforeClose()
    if (accepted) emit('update:show', false)
  } finally {
    closing.value = false
    if (!accepted && props.show) {
      await nextTick()
      if (panel.value?.contains(trigger) && trigger.isConnected && !trigger.matches(':disabled')) trigger.focus({ preventScroll: true })
    }
  }
}

function onBackdropClick(event) {
  if (props.closeOnBackdrop && event.target === event.currentTarget) close()
}

function onKeydown(event) {
  if (!props.show) return
  // beforeClose can open the shared confirmation above this dialog.
  if (closing.value && document.querySelector('.ms-msgbox-card')) return
  if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); if (props.closable && !closing.value) close(); return }
  if (event.key !== 'Tab') return
  const focusable = [...(panel.value?.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, a[href], [tabindex="0"]') || [])].filter(element => element.getClientRects().length && !element.matches(':disabled'))
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (!first) { event.preventDefault(); panel.value?.focus(); return }
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && (document.activeElement === last || !panel.value.contains(document.activeElement))) { event.preventDefault(); first.focus() }
}

function release() {
  if (!locked) return
  locked = false
  document.body.style.overflow = previousBodyOverflow
  document.removeEventListener('keydown', onKeydown)
  if (previousFocus?.isConnected) previousFocus.focus()
}

watch(() => props.show, async (visible) => {
  if (visible) {
    previousFocus = document.activeElement
    previousBodyOverflow = document.body.style.overflow
    locked = true
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeydown)
    await nextTick()
    if (props.show) (panel.value?.querySelector('[autofocus]') || panel.value)?.focus()
  } else release()
}, { immediate: true })

onBeforeUnmount(() => {
  release()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="learning-dialog">
      <div
        v-if="show"
        class="learning-dialog fixed inset-0 z-[60] flex items-center justify-center p-4"
        :class="[appStore.themeClass, isDark ? 'bg-black/55' : 'bg-slate-900/30']"
        @pointerdown="onBackdropClick"
      >
        <section
          ref="panel"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          tabindex="-1"
          class="learning-dialog-panel flex max-h-[min(88vh,56rem)] w-full flex-col overflow-hidden rounded-2xl border shadow-2xl outline-none"
          :class="[panelClass, isDark ? 'border-bdr bg-d1 text-wt-main shadow-black/40' : 'border-bdrL bg-l0 text-lt-main shadow-slate-900/15']"
          :style="{ maxWidth: width, colorScheme: isDark ? 'dark' : 'light' }"
          @pointerdown.stop
        >
          <header class="learning-dialog-header flex shrink-0 items-start justify-between gap-6 px-7 pb-5 pt-6">
            <div class="min-w-0 flex-1">
              <div v-if="stepLabel" class="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-500">{{ stepLabel }}</div>
              <h2 class="learning-dialog-title text-xl font-semibold tracking-tight">{{ title }}</h2>
              <p v-if="subtitle" class="mt-2 text-sm leading-6" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ subtitle }}</p>
            </div>
            <button
              v-if="closable"
              type="button"
              class="-mr-2 -mt-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              :class="isDark ? 'text-wt-dim hover:bg-d3 hover:text-wt-main' : 'text-lt-aux hover:bg-l2 hover:text-lt-main'"
              aria-label="关闭"
              :disabled="closing"
              :aria-busy="closing"
              @click="close"
            >
              <i :class="closing ? 'ri-loader-4-line learning-task-spinner text-xl' : 'ri-close-line text-xl'" aria-hidden="true" />
            </button>
          </header>

          <div class="learning-dialog-content min-h-0 flex-1 overflow-y-auto px-7 pb-6">
            <slot />
          </div>

          <footer v-if="$slots.footer" class="learning-dialog-footer flex shrink-0 flex-wrap items-center justify-between gap-3 border-t px-7 py-4" :class="isDark ? 'border-bdr bg-d2/60' : 'border-bdrL bg-l1/75'">
            <div v-if="$slots['footer-leading']" class="learning-dialog-footer-leading flex min-w-0 items-center gap-2"><slot name="footer-leading" /></div>
            <div class="learning-dialog-footer-actions flex min-w-0 flex-wrap items-center justify-end gap-2"><slot name="footer" :close="close" /></div>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.learning-dialog-footer-leading { flex: 1 1 12rem; }
.learning-dialog-footer-actions { flex: 0 1 auto; max-width: 100%; margin-inline-start: auto; }
.learning-dialog-footer :deep(button) { line-height: 20px; }
.learning-dialog-footer :deep(.learning-flow-secondary) { min-height: 40px; }
.learning-dialog-footer :deep(button > i) { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; flex: 0 0 16px; font-size: 16px; line-height: 1; }
.learning-dialog-footer :deep(button > i::before) { display: block; line-height: 1; }
.learning-dialog-enter-active { transition: opacity 220ms ease; }
.learning-dialog-leave-active { transition: opacity 150ms ease; pointer-events: none; }
.learning-dialog-enter-active .learning-dialog-panel { transition: transform 220ms cubic-bezier(.25,1,.5,1), opacity 220ms ease; }
.learning-dialog-leave-active .learning-dialog-panel { transition: transform 150ms cubic-bezier(.25,1,.5,1), opacity 150ms ease; }
.learning-dialog-enter-from,
.learning-dialog-leave-to { opacity: 0; }
.learning-dialog-enter-from .learning-dialog-panel,
.learning-dialog-leave-to .learning-dialog-panel { transform: translateY(8px) scale(.99); opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .learning-dialog-enter-active,
  .learning-dialog-leave-active,
  .learning-dialog-enter-active .learning-dialog-panel,
  .learning-dialog-leave-active .learning-dialog-panel { transition: none; }
}
</style>
