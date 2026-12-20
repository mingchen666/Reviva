<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useSettingsStore } from '@/stores/settings'
import { CREATION_TOOLS, getCreationTool, normalizeCreationToolPreferences } from '@/config/creationTools'

const appStore = useAppStore()
const settingsStore = useSettingsStore()
const { t } = useI18n()
const isDark = computed(() => appStore.isDark)
const copy = (key, params) => t(`settings.creationTools.${key}`, params)
const toolCopy = (id, key) => copy(`tools.items.${id}.${key}`)
const dragId = ref('')
const toolsExpanded = ref(true)
const saving = ref(false)
const saveError = ref('')

const preferences = computed(() => normalizeCreationToolPreferences(settingsStore.creationToolPreferences))
const orderedTools = computed(() => preferences.value.order.map(getCreationTool).filter(Boolean))
const hiddenIds = computed(() => new Set(preferences.value.hiddenIds))
const visibleCount = computed(() => orderedTools.value.filter(tool => !hiddenIds.value.has(tool.id)).length)
const agentSkillsEnabled = computed(() => settingsStore.agentSkillsPanelEnabled === true)

async function persist(next) {
  saving.value = true
  saveError.value = ''
  try {
    const result = await settingsStore.savePreference('creationToolPreferences', next)
    if (result?.success === false) throw new Error(result.error || copy('errors.save'))
  } catch (error) {
    saveError.value = error?.message || copy('errors.saveRetry')
  } finally {
    saving.value = false
  }
}

function toggleTool(toolId) {
  const nextHidden = new Set(hiddenIds.value)
  if (nextHidden.has(toolId)) nextHidden.delete(toolId)
  else nextHidden.add(toolId)
  persist({ order: preferences.value.order, hiddenIds: [...nextHidden] })
}

async function toggleAgentSkills() {
  saving.value = true
  saveError.value = ''
  try {
    const result = await settingsStore.savePreference('agentSkillsPanelEnabled', !agentSkillsEnabled.value)
    if (result?.success === false) throw new Error(result.error || copy('errors.save'))
  } catch (error) {
    saveError.value = error?.message || copy('errors.saveRetry')
  } finally {
    saving.value = false
  }
}

function onDragStart(toolId) {
  dragId.value = toolId
}

function onDrop(targetId) {
  const movingId = dragId.value
  dragId.value = ''
  if (!movingId || movingId === targetId) return
  const nextOrder = [...preferences.value.order]
  const from = nextOrder.indexOf(movingId)
  const to = nextOrder.indexOf(targetId)
  if (from < 0 || to < 0) return
  nextOrder.splice(from, 1)
  nextOrder.splice(to, 0, movingId)
  persist({ order: nextOrder, hiddenIds: preferences.value.hiddenIds })
}

function resetDefaults() {
  persist(normalizeCreationToolPreferences())
}

function toggleToolsExpanded() {
  toolsExpanded.value = !toolsExpanded.value
}

function colorClass(tool) {
  const map = {
    brand: isDark.value ? 'bg-brand-400/10 text-brand-300' : 'bg-brand-50 text-brand-600',
    agent: isDark.value ? 'bg-agent-400/10 text-agent-300' : 'bg-agent-50 text-agent-600',
    emerald: isDark.value ? 'bg-emerald-400/10 text-emerald-300' : 'bg-emerald-50 text-emerald-600',
    amber: isDark.value ? 'bg-amber-400/10 text-amber-300' : 'bg-amber-50 text-amber-700',
    pink: isDark.value ? 'bg-pink-400/10 text-pink-300' : 'bg-pink-50 text-pink-600',
    sky: isDark.value ? 'bg-sky-400/10 text-sky-300' : 'bg-sky-50 text-sky-600',
  }
  return map[tool.color] || map.brand
}
</script>

<template>
  <div class="creation-tools max-w-6xl lg:px-8 mx-auto px-6 py-6">
    <div class="mb-5">
      <h2 class="text-[15px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('title') }}</h2>
      <p class="mt-1 text-[12px] leading-relaxed" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('description') }}</p>
    </div>

    <!-- Creation tools: visibility, ordering and collapse -->
    <div class="flex items-center gap-1.5 mb-2">
      <button @click="toggleToolsExpanded" :aria-expanded="toolsExpanded" class="flex items-center gap-1.5 rounded-md -ml-1 px-1 py-1.5 transition-colors" :class="isDark ? 'hover:bg-white/5' : 'hover:bg-l4'" :title="copy(toolsExpanded ? 'tools.collapse' : 'tools.expand')">
        <i class="ri-layout-grid-line text-[13px]" :class="isDark ? 'text-brand-400' : 'text-brand-500'" />
        <span class="text-[12px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('tools.heading') }}</span>
        <span class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('tools.visibleCount', { visible: visibleCount, total: CREATION_TOOLS.length }) }}</span>
        <i v-if="saving" class="ri-loader-4-line animate-spin text-[13px]" :class="isDark ? 'text-brand-300' : 'text-brand-500'" />
        <i class="ri-arrow-down-s-line text-[14px] transition-transform duration-200 ml-0.5" :class="[toolsExpanded ? '' : '-rotate-90', isDark ? 'text-wt-dim' : 'text-lt-aux']" />
      </button>
      <button @click="resetDefaults" :disabled="saving" class="ml-auto h-7 px-2.5 rounded-lg text-[11px] font-medium border transition-colors disabled:opacity-50 shrink-0" :class="isDark ? 'border-d4 text-wt-sub hover:text-wt-main hover:bg-white/5' : 'border-bdrF text-lt-sub hover:text-lt-main hover:bg-l4'">
        <i class="ri-refresh-line" /> {{ copy('tools.reset') }}
      </button>
    </div>

    <div class="grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
      :class="toolsExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'">
      <div class="overflow-hidden">
        <div class="space-y-2">
          <article v-for="tool in orderedTools" :key="tool.id" :data-tool-id="tool.id" draggable="true" @dragstart="onDragStart(tool.id)" @dragend="dragId = ''" @dragover.prevent @drop="onDrop(tool.id)"
            class="group rounded-xl px-3 py-2.5 flex items-center gap-3 border transition-all"
            :class="[
              dragId === tool.id ? 'opacity-50 scale-[0.99]' : '',
              hiddenIds.has(tool.id)
                ? (isDark ? 'bg-d2/50 border-d4 opacity-65' : 'bg-l2/60 border-bdrF opacity-70')
                : (isDark ? 'bg-d2 border-d4 hover:border-brand-400/25' : 'bg-white border-bdrF hover:border-brand-200 shadow-sm')
            ]">
            <button class="w-6 h-7 rounded-md flex items-center justify-center cursor-grab active:cursor-grabbing" :class="isDark ? 'text-wt-dim hover:text-wt-aux hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'" :title="copy('tools.drag')">
              <i class="ri-draggable text-[15px]" />
            </button>
            <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" :class="colorClass(tool)"><i :class="tool.icon + ' text-[16px]'" /></div>
            <div class="min-w-0 flex-1">
              <div class="text-[12px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ toolCopy(tool.id, 'name') }}</div>
              <div class="mt-0.5 text-[10px] truncate" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ toolCopy(tool.id, 'description') }}</div>
            </div>
            <button @click="toggleTool(tool.id)" class="w-9 h-5 rounded-full p-[2px] transition-colors shrink-0" :class="hiddenIds.has(tool.id) ? (isDark ? 'bg-d4' : 'bg-l4') : 'bg-brand-500'" :title="copy(hiddenIds.has(tool.id) ? 'tools.show' : 'tools.hide')">
              <span class="block w-4 h-4 rounded-full bg-white transition-transform" :style="{ transform: hiddenIds.has(tool.id) ? 'translateX(0)' : 'translateX(16px)' }" />
            </button>
          </article>
        </div>
        <p class="mt-2 px-1 text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('tools.reorderHint') }}</p>
      </div>
    </div>

    <!-- Agent skills panel toggle -->
    <div class="flex items-center gap-1.5 mt-6 mb-2">
      <i class="ri-flashlight-line text-[13px]" :class="isDark ? 'text-agent-400' : 'text-agent-500'" />
      <span class="text-[12px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('agentSkills.heading') }}</span>
    </div>
    <article class="rounded-xl px-3 py-2.5 flex items-center gap-3 border transition-all"
      :class="agentSkillsEnabled
        ? (isDark ? 'bg-d2 border-d4 hover:border-brand-400/25' : 'bg-white border-bdrF hover:border-brand-200 shadow-sm')
        : (isDark ? 'bg-d2/50 border-d4 opacity-65' : 'bg-l2/60 border-bdrF opacity-70')">
      <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" :class="isDark ? 'bg-agent-400/10 text-agent-300' : 'bg-agent-50 text-agent-500'"><i class="ri-flashlight-line text-[16px]" /></div>
      <div class="min-w-0 flex-1">
        <div class="text-[12px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('agentSkills.title') }}</div>
        <div class="mt-0.5 text-[10px] truncate" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('agentSkills.description') }}</div>
      </div>
      <button @click="toggleAgentSkills" :disabled="saving" class="w-9 h-5 rounded-full p-[2px] transition-colors shrink-0 disabled:opacity-50" :class="agentSkillsEnabled ? 'bg-brand-500' : (isDark ? 'bg-d4' : 'bg-l4')" :title="copy(agentSkillsEnabled ? 'agentSkills.hide' : 'agentSkills.show')">
        <span class="block w-4 h-4 rounded-full bg-white transition-transform" :style="{ transform: agentSkillsEnabled ? 'translateX(16px)' : 'translateX(0)' }" />
      </button>
    </article>

    <p v-if="saveError" class="mt-3 text-[11px] text-red-400"><i class="ri-error-warning-line" /> {{ saveError }}</p>
  </div>
</template>
