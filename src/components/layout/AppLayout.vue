<script setup>
import { computed, onMounted } from 'vue'
import { useAppStore } from '@/stores/app'
import { useSettingsStore } from '@/stores/settings'
import { useWechatBotStore } from '@/stores/wechatBot'
import TitleBar from './TitleBar.vue'
import NavigationBar from './NavigationBar.vue'

const appStore = useAppStore()
const settingsStore = useSettingsStore()
const botStore = useWechatBotStore()

const props = defineProps({
  iconRailWidth: { type: Number, default: 52 },
})

const isDark = computed(() => appStore.isDark)
const navigationPosition = computed(() => settingsStore.navigationLayout === 'sidebar' ? 'left' : settingsStore.navigationLayout)
const isTopNavigation = computed(() => navigationPosition.value === 'top')
const isLeftNavigation = computed(() => navigationPosition.value === 'left')
const isRightNavigation = computed(() => navigationPosition.value === 'right')
const isBottomNavigation = computed(() => navigationPosition.value === 'bottom')
const titlebarNavigationInset = computed(() =>
  window.electronAPI?.platform === 'win32' && settingsStore.windowControlsStyle === 'macos' ? 184 : 0,
)

onMounted(() => { botStore.initStatus() })
</script>

<template>
  <div class="h-full w-full flex flex-col overflow-hidden">
    <TitleBar :show-navigation="isTopNavigation">
      <template #navigation>
        <NavigationBar v-if="isTopNavigation" position="top" :leading-inset="titlebarNavigationInset" />
      </template>
    </TitleBar>

    <div class="flex flex-1 overflow-hidden">
      <NavigationBar v-if="isLeftNavigation" position="left" :icon-rail-width="props.iconRailWidth" />
      <main class="flex-1 min-w-0 overflow-hidden" :class="isDark ? 'bg-d0' : 'bg-l0'">
        <slot />
      </main>
      <NavigationBar v-if="isRightNavigation" position="right" :icon-rail-width="props.iconRailWidth" />
    </div>

    <NavigationBar v-if="isBottomNavigation" position="bottom" />
  </div>
</template>
