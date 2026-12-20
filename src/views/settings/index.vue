<script setup>
import { computed, onBeforeUnmount, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useSettingsStore } from '@/stores/settings'
import LeftPanel from '@/components/layout/LeftPanel.vue'
import MainContent from '@/components/layout/MainContent.vue'
import { getAppVersion } from '@/utils/tools'
import { t } from '@/i18n'
import { navGroups, sectionIcons, sectionName } from './navigation'

const appVersion = getAppVersion()
const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const settingsStore = useSettingsStore()
const isDark = computed(() => appStore.isDark)
const activeSection = computed(() => route.meta.settingsSection || 'default-models')
const previousTitle = document.title
watchEffect(() => {
  if (route.meta.settingsSection) document.title = `${sectionName(activeSection.value)} · Reviva`
})
onBeforeUnmount(() => { document.title = previousTitle })
</script>

<template>
  <div class="settings-shell flex h-full overflow-hidden">
    <LeftPanel :width="260" :resizable="false">
      <div class="min-h-10 flex items-center px-4" :class="isDark ? 'border-b border-d4' : 'border-b border-bdrL'">
        <span class="settings-title fs-body font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('navigation.settings') }}</span>
      </div>
      <nav class="flex-1 overflow-y-auto px-2 py-1" :aria-label="t('navigation.settings')">
        <div v-for="group in navGroups" :key="group.id">
          <div class="text-[10px] font-bold uppercase tracking-[0.1em] px-3 py-1" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t(`navigation.groups.${group.id}`) }}</div>
          <div class="space-y-0.5">
            <button v-for="key in group.keys" :key="key" :aria-current="activeSection === key ? 'page' : undefined"
              class="section-nav-item w-full flex items-center gap-2 px-2.5 py-[6px] rounded-md relative"
              :class="activeSection === key
                ? (isDark ? 'bg-white/6 text-wt-main' : 'bg-l3 text-lt-main')
                : (isDark ? 'text-wt-sub hover:bg-white/4' : 'text-lt-sub hover:bg-l4')"
              @click="router.push('/settings/' + key)">
              <span v-show="activeSection === key" class="absolute left-0 top-2 bottom-2 w-[2.5px] rounded-r" :style="{ backgroundColor: settingsStore.currentAccentHex }" />
              <span class="w-[22px] h-[22px] rounded-md flex items-center justify-center shrink-0" :class="activeSection === key ? (isDark ? 'bg-d0' : 'bg-l2') : ''">
                <i :class="[sectionIcons[key], 'text-[15px]', activeSection === key ? (isDark ? 'text-brand-400' : 'text-brand-500') : '']" />
              </span>
              <span class="flex flex-1 min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-left">
                <span class="fs-title font-medium">{{ sectionName(key) }}</span>
                <span v-if="key === 'preference'" class="text-[10px] font-semibold px-1.5 py-[1px] rounded" :class="isDark ? 'bg-d4 text-wt-dim' : 'bg-l4 text-lt-aux'">{{ t('navigation.languageHint') }}</span>
              </span>
            </button>
          </div>
        </div>
      </nav>
      <div class="px-4 py-2 flex items-center justify-between text-[12.5px]" :class="isDark ? 'border-t border-d4 text-wt-dim' : 'border-t border-bdrL text-lt-aux'">
        <span>v{{ appVersion }}</span><span>© Reviva</span>
      </div>
    </LeftPanel>
    <MainContent padding="p-0" class="min-w-0">
      <div class="h-full flex flex-col">
        <header class="flex items-center flex-wrap justify-between gap-x-4 gap-y-1 min-h-10 px-5 py-2 shrink-0" :class="isDark ? 'border-b border-d4' : 'border-b border-bdrL'">
          <div class="flex items-center gap-2 min-w-0">
            <i :class="[sectionIcons[activeSection], 'text-[14px]', isDark ? 'text-wt-aux' : 'text-lt-aux']" />
            <span class="settings-title fs-body font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ sectionName(activeSection) }}</span>
          </div>
          <span class="fs-caption" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t(`navigation.sections.${activeSection}.hint`) }}</span>
        </header>
        <div class="settings-scroll flex-1 min-h-0 overflow-y-auto">
          <router-view />
        </div>
      </div>
    </MainContent>
  </div>
</template>

<style scoped>
.section-nav-item, header { overflow-wrap: anywhere; white-space: normal; }
.section-nav-item:lang(zh-CN) .fs-title { font-size: 14px; }
.settings-title:lang(zh-CN) { font-size: 13px; }
header:lang(zh-CN) .fs-caption { font-size: 11px; }
.section-nav-item:focus-visible { outline: 2px solid var(--brand); }
</style>
