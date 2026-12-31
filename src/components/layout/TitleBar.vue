<script setup>
import { ref, onMounted, onBeforeUnmount, computed } from 'vue'
import { useAppStore } from '@/stores/app'
import { useSettingsStore } from '@/stores/settings'
import AppLogo from '@/components/AppLogo.vue'

const appStore = useAppStore()
const settingsStore = useSettingsStore()
const isDark = computed(() => appStore.isDark)
const isMac = window.electronAPI?.platform === 'darwin'
const usesMacControls = computed(() => window.electronAPI?.platform === 'win32' && settingsStore.windowControlsStyle === 'macos')
const isMaximized = ref(false)
const props = defineProps({
  showNavigation: { type: Boolean, default: false },
})

onMounted(async () => {
  if (isMac || !window.electronAPI?.window) return
  try {
    isMaximized.value = await window.electronAPI.window.isMaximized()
  } catch {
    /* ignore */
  }
  window.electronAPI.window.onMaximizedChanged((v) => {
    isMaximized.value = v
  })
})

onBeforeUnmount(() => {
  window.electronAPI?.window?.removeMaximizedListeners?.()
})

function minimize() {
  window.electronAPI?.window?.minimize()
}
function toggleMax() {
  window.electronAPI?.window?.maximize()
}
function close() {
  window.electronAPI?.window?.close()
}
</script>

<template>
  <div
    v-if="!isMac || props.showNavigation"
    class="app-titlebar relative flex items-center shrink-0 drag-region select-none"
    :class="[isDark ? 'bg-d1' : 'bg-l1', { 'app-titlebar--navigation': props.showNavigation }]">
    <div v-if="usesMacControls" class="mac-window-controls no-drag" role="group" aria-label="窗口控制">
      <button type="button" class="mac-window-btn mac-window-btn--close" aria-label="关闭" title="关闭" @click="close">
        <span class="mac-window-dot"><i class="ri-close-line" aria-hidden="true" /></span>
      </button>
      <button type="button" class="mac-window-btn mac-window-btn--minimize" aria-label="最小化" title="最小化" @click="minimize">
        <span class="mac-window-dot"><i class="ri-subtract-line" aria-hidden="true" /></span>
      </button>
      <button
        type="button"
        class="mac-window-btn mac-window-btn--maximize"
        :aria-label="isMaximized ? '还原' : '最大化'"
        :title="isMaximized ? '还原' : '最大化'"
        @click="toggleMax">
        <span class="mac-window-dot"><i :class="isMaximized ? 'ri-file-copy-line' : 'ri-checkbox-blank-line'" aria-hidden="true" /></span>
      </button>
    </div>
    <!-- Brand -->
    <div class="titlebar-brand flex items-center gap-2 p-2 shrink-0" :class="{ 'titlebar-brand--mac-controls': usesMacControls }">
      <AppLogo class="h-6 w-6" display="mark" alt="" />
      <span class="fs-title font-semibold tracking-wide" :class="isDark ? 'text-wt-main' : 'text-lt-main'">
        Reviva
      </span>
    </div>

    <div v-if="props.showNavigation" class="flex-1 min-w-0 h-full" :class="{ 'titlebar-navigation--mac-controls': usesMacControls }">
      <slot name="navigation" />
    </div>
    <!-- Draggable spacer -->
    <div v-else class="flex-1 h-full" />

    <!-- Window controls -->
    <div v-if="!isMac && !usesMacControls" class="flex items-center h-full shrink-0 no-drag">
      <button
        class="title-btn"
        :class="isDark ? 'text-wt-sub hover:bg-white/8' : 'text-lt-sub hover:bg-l3'"
        @click="minimize"
        aria-label="最小化">
        <i class="ri-subtract-line text-[16px]" />
      </button>
      <button
        class="title-btn"
        :class="isDark ? 'text-wt-sub hover:bg-white/8' : 'text-lt-sub hover:bg-l3'"
        @click="toggleMax"
        :aria-label="isMaximized ? '还原' : '最大化'">
        <i :class="isMaximized ? 'ri-file-copy-line' : 'ri-checkbox-blank-line'" class="text-[14px]" />
      </button>
      <button
        class="title-btn close-btn"
        :class="isDark ? 'text-wt-sub' : 'text-lt-sub'"
        @click="close"
        aria-label="关闭">
        <i class="ri-close-line text-[18px]" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.app-titlebar {
  height: 32px;
}
.app-titlebar--navigation {
  height: 40px;
  background: var(--ui-nav-bg, var(--ui-bg-1));
}
.app-titlebar::after {
  content: '';
  position: absolute;
  inset: auto 0 0;
  height: 1px;
  background: var(--ui-border-panel);
  background: color-mix(in srgb, var(--ui-border-panel) 70%, var(--ui-text-main) 30%);
  pointer-events: none;
  z-index: 30;
}
.app-titlebar--navigation::after {
  background: var(--ui-nav-border, var(--ui-border-panel));
}
.app-titlebar--navigation .title-btn {
  height: 40px;
}
.titlebar-brand--mac-controls {
  position: relative;
  z-index: 30;
}
.titlebar-navigation--mac-controls {
  position: absolute;
  inset: 0;
  z-index: 10;
}
.title-btn {
  width: 46px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    background 0.12s,
    color 0.12s;
}
.close-btn:hover {
  background: #e81123;
  color: #fff;
}
.mac-window-controls {
  position: relative;
  z-index: 30;
  display: flex;
  align-items: center;
  align-self: stretch;
  flex-shrink: 0;
  padding: 0 8px;
}
.mac-window-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  border-radius: 6px;
}
.mac-window-btn:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: -2px;
}
.mac-window-dot {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 12px;
  height: 12px;
  border: 1px solid rgba(0, 0, 0, 0.12);
  border-radius: 50%;
  color: rgba(0, 0, 0, 0.65);
}
.mac-window-btn--close .mac-window-dot { background: #ff6058; }
.mac-window-btn--minimize .mac-window-dot { background: #ffbd2e; }
.mac-window-btn--maximize .mac-window-dot { background: #28c840; }
.mac-window-dot i {
  font-size: 10px;
  line-height: 1;
  opacity: 0;
}
.mac-window-controls:hover .mac-window-dot i,
.mac-window-controls:focus-within .mac-window-dot i {
  opacity: 1;
}
.mac-window-btn:active .mac-window-dot {
  filter: brightness(0.85);
}
</style>
