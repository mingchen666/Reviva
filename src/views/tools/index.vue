<script setup>
import { ref, computed, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useAgentsStore } from '@/stores/agents'
import { useSettingsStore } from '@/stores/settings'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import LeftPanel from '@/components/layout/LeftPanel.vue'
import MainContent from '@/components/layout/MainContent.vue'
import ToolList from './sections/ToolList.vue'

const ToolDetail = defineAsyncComponent(() => import('./sections/ToolDetail.vue'))
const ToolEdit = defineAsyncComponent(() => import('./sections/ToolEdit.vue'))
const McpManager = defineAsyncComponent(() => import('./sections/McpManager.vue'))

const appStore = useAppStore()
const agentsStore = useAgentsStore()
const settingsStore = useSettingsStore()
const { t } = useI18n()
const msg = useMessage()
const mbox = useMessageBox()
const isDark = computed(() => appStore.isDark)
const accentHex = computed(() => settingsStore.currentAccentHex)
const accentRgb = computed(() => settingsStore.currentAccentRgb)

const activeTab = ref('tools')
const selectedTool = ref(null)
const searchQuery = ref('')
const filterCat = ref('all')
const showToolModal = ref(false)
const modalTool = ref(null)

const catFilters = computed(() => [
  { key: 'all', label: t('capabilities.tools.page.all'), icon: 'ri-apps-line', count: agentsStore.toolList.length },
  ...agentsStore.TOOL_CATEGORIES.map(c => ({
    key: c.key,
    label: t(`capabilities.tools.page.categories.${c.key}`, c.label),
    icon: c.icon,
    count: agentsStore.toolList.filter(t => t.cat === c.key).length,
  })),
])

const filteredTools = computed(() => {
  let list = agentsStore.toolList
  if (filterCat.value !== 'all') list = list.filter(t => t.cat === filterCat.value)
  if (searchQuery.value) {
    const q = searchQuery.value.toLowerCase()
    list = list.filter(t =>
      (t.name || '').toLowerCase().includes(q)
      || (t.desc || t.description || '').toLowerCase().includes(q)
      || (t.id || '').toLowerCase().includes(q),
    )
  }
  return list
})

const activeCategoryLabel = computed(() => {
  if (filterCat.value === 'all') return t('capabilities.tools.page.allTools')
  return t(`capabilities.tools.page.categories.${filterCat.value}`, agentsStore.TOOL_CATEGORIES.find(c => c.key === filterCat.value)?.label || t('capabilities.tools.page.categoryFallback'))
})

const builtinCount = computed(() => agentsStore.builtinTools.length)
const customCount = computed(() => agentsStore.customTools.length)

function getCatInfo(tool) {
  const category = agentsStore.TOOL_CATEGORIES.find(c => c.key === tool.cat) || { key: 'custom', icon: 'ri-tools-line', color: '#FACC15' }
  return { ...category, label: t(`capabilities.tools.page.categories.${category.key}`, category.label || t('capabilities.tools.page.custom')) }
}

function isToolConfigured(tool) {
  return agentsStore._isConfigured(tool)
}

function getStatus(tool) {
  if (tool.runtimeDisabled) return { text: t('capabilities.tools.page.unsupported'), tone: 'muted' }
  if (tool.needsConfig && !isToolConfigured(tool)) return { text: t('capabilities.tools.page.needsConfig'), tone: 'warning' }
  return { text: t('capabilities.tools.page.available'), tone: 'ok' }
}

function selectTool(tool) {
  selectedTool.value = tool
}

function setFilterCat(cat) {
  filterCat.value = cat
  selectedTool.value = null
}

function startCreate() {
  modalTool.value = {
    name: '', desc: '', icon: 'ri-tools-line', color: '#4ADE80', cat: 'custom',
    type: 'api', apiUrl: '', method: 'POST', headers: {}, params: [],
    responseFormat: 'JSON', scriptPath: '', sandbox: '', permReq: '',
    archCompat: ['react', 'plan_exec', 'hybrid'], builtin: false, enabled: true,
    providerConfig: {},
  }
  showToolModal.value = true
}

function startEditTool() {
  const t = JSON.parse(JSON.stringify(selectedTool.value))
  modalTool.value = {
    ...t,
    desc: t.desc || t.description || '',
    cat: t.cat || t.category || 'custom',
    apiUrl: t.apiUrl || t.api_url || '',
    scriptPath: t.scriptPath || t.script_path || '',
    permReq: t.permReq || t.perm_required || '',
    archCompat: t.archCompat || t.arch_compat || [],
    responseFormat: t.responseFormat || t.response_format || 'JSON',
    providerConfig: t.providerConfig || {},
  }
  showToolModal.value = true
}

function startConfigTool() {
  const t = JSON.parse(JSON.stringify(selectedTool.value))
  modalTool.value = {
    ...t,
    providerConfig: t.providerConfig || {},
    isBuiltinConfig: true,
  }
  showToolModal.value = true
}

function cancelToolEdit() { showToolModal.value = false; modalTool.value = null }

function saveToolEdit() {
  if (!modalTool.value) return
  if (modalTool.value.isBuiltinConfig) {
    agentsStore.updateToolProviderConfig(modalTool.value.id, modalTool.value.providerConfig)
  } else if (modalTool.value.id) {
    agentsStore.updateTool(modalTool.value.id, modalTool.value)
    selectedTool.value = agentsStore.toolList.find(t => t.id === modalTool.value.id)
  } else {
    agentsStore.addTool(modalTool.value)
  }
  showToolModal.value = false
  modalTool.value = null
}

async function deleteTool() {
  if (!selectedTool.value || selectedTool.value.builtin) return
  const tool = selectedTool.value
  const confirmed = await mbox.confirm({
    title: t('common.deleteTitle'),
    message: t('common.deleteNamed', { name: tool.name }),
    variant: 'danger',
    confirmText: t('common.confirm'),
    cancelText: t('common.cancel'),
  })
  if (!confirmed) return
  try {
    await agentsStore.removeTool(tool.id)
    selectedTool.value = null
    msg.success(t('common.deleted'))
  } catch (error) {
    msg.error(error.message || t('common.deleteFailed'))
  }
}
</script>

<template>
  <div class="flex flex-col h-full overflow-hidden">
    <div class="h-9 flex items-center px-4 shrink-0 gap-4" :class="isDark ? 'border-b border-d4' : 'border-b border-bdrL'">
      <button @click="activeTab = 'tools'" class="text-[14px] font-semibold transition-colors flex items-center gap-1.5"
        :class="activeTab === 'tools' ? (isDark ? 'text-wt-main' : 'text-lt-main') : (isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main')">
        <i class="ri-tools-line text-[14px]" /> {{ t('capabilities.tools.page.tools') }}
      </button>
      <button @click="activeTab = 'mcp'" class="text-[14px] font-semibold transition-colors flex items-center gap-1.5"
        :class="activeTab === 'mcp' ? (isDark ? 'text-wt-main' : 'text-lt-main') : (isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main')">
        <svg-icon icon-class="mcp" size="14"/> {{ t('capabilities.tools.page.mcp') }}
      </button>
    </div>

    <McpManager v-if="activeTab === 'mcp'" />

    <div v-else class="flex flex-1 overflow-hidden">
      <LeftPanel :width="272" :resizable="false">
        <div class="h-10 flex items-center px-4 shrink-0" :class="isDark ? 'border-b border-d4' : 'border-b border-bdrL'">
          <span class="text-[13px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.tools.page.tools') }}</span>
          <span class="ml-auto text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('capabilities.tools.page.toolCount', { count: agentsStore.toolList.length }) }}</span>
        </div>

        <div class="px-3 py-2">
          <div class="relative">
            <i class="ri-search-line absolute left-2.5 top-[8px] text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
            <input v-model="searchQuery" type="text" :placeholder="t('capabilities.tools.page.search')" class="w-full h-8 rounded-lg py-0 pl-7 pr-2 text-[12px] outline-none transition-colors"
              :class="isDark ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim focus:border-emerald-400/40' : 'bg-l2 border border-bdrL text-lt-sub placeholder-lt-aux focus:border-emerald-400'" />
          </div>
        </div>

        <div class="px-3 pb-2 flex gap-1 overflow-x-auto">
          <button v-for="f in catFilters" :key="f.key" @click="setFilterCat(f.key)" class="ctx-pill cursor-pointer whitespace-nowrap"
            :class="filterCat === f.key ? (isDark ? 'text-wt-main bg-white/6' : 'text-lt-main bg-l3') : (isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main')">
            {{ f.label }}
          </button>
        </div>

        <div class="px-4 pt-2 pb-1.5">
          <span class="section-title" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('capabilities.tools.page.list', { count: filteredTools.length }) }}</span>
        </div>

        <div class="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
          <div v-for="tool in filteredTools" :key="tool.id" @click="selectTool(tool)">
            <ToolList :tool="tool" :selected="selectedTool?.id === tool.id" :is-dark="isDark" />
          </div>
        </div>

        <div class="px-3 py-2.5" :class="isDark ? 'border-t border-d4' : 'border-t border-bdrL'">
          <button @click="startCreate()" class="w-full h-8 rounded-lg text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors"
            :style="{ color: accentHex, background: isDark ? `rgba(${accentRgb},0.1)` : `rgba(${accentRgb},0.05)`, border: isDark ? `1px solid rgba(${accentRgb},0.2)` : `1px solid rgba(${accentRgb},0.15)` }">
            <i class="ri-add-line text-[12px]" /> {{ t('capabilities.tools.page.createCustom') }}
          </button>
        </div>
      </LeftPanel>

      <MainContent padding="p-0">
        <ToolDetail
          v-if="selectedTool"
          :tool="selectedTool"
          :is-dark="isDark"
          @edit="startEditTool"
          @config="startConfigTool"
          @delete="deleteTool"
        />

        <div v-else class="flex-1 flex flex-col overflow-hidden">
          <div class="h-10 flex items-center justify-between px-5 shrink-0" :class="isDark ? 'border-b border-d4' : 'border-b border-bdrL'">
            <div class="flex items-center gap-2">
              <i class="ri-apps-2-line text-[14px]" :style="{ color: accentHex }" />
              <span class="text-[13px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ activeCategoryLabel }}</span>
              <span class="ctx-pill text-[9px]" :class="isDark ? 'bg-d4 text-wt-dim border border-bdr' : 'bg-l4 text-lt-aux border border-bdrF'">{{ t('capabilities.tools.page.toolCount', { count: filteredTools.length }) }}</span>
            </div>
            <div class="flex items-center gap-2 text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
              <span>{{ t('capabilities.tools.page.builtinCount', { count: builtinCount }) }}</span>
              <span>·</span>
              <span>{{ t('capabilities.tools.page.customCount', { count: customCount }) }}</span>
            </div>
          </div>

          <div class="flex-1 overflow-y-auto">
            <div class="px-6 py-5 fade-up">
              <div class="rounded-xl p-4 mb-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
                <div class="flex items-start justify-between gap-4">
                  <div>
            <h1 class="text-[18px] font-bold mb-1" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.tools.page.workspace') }}</h1>
                    <p class="text-[12px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                      {{ t('capabilities.tools.page.intro') }}
                    </p>
                  </div>
                  <button @click="startCreate()" class="h-8 px-3 rounded-lg text-[12px] font-medium flex items-center gap-1.5 shrink-0"
                    :style="{ color: accentHex, background: isDark ? `rgba(${accentRgb},0.1)` : `rgba(${accentRgb},0.05)`, border: isDark ? `1px solid rgba(${accentRgb},0.2)` : `1px solid rgba(${accentRgb},0.15)` }">
                    <i class="ri-add-line text-[12px]" /> {{ t('capabilities.tools.page.create') }}
                  </button>
                </div>
              </div>

              <div v-if="filteredTools.length" class="tool-overview-grid">
                <article
                  v-for="tool in filteredTools"
                  :key="tool.id"
                  class="tool-overview-card rounded-xl p-4 cursor-pointer transition-all"
                  :class="isDark ? 'bg-d3 border border-bdr hover:bg-white/[0.035] hover:border-white/12' : 'bg-l3 border border-bdrF hover:bg-white hover:border-bdrL'"
                  @click="selectTool(tool)"
                >
                  <div class="flex items-start justify-between gap-3 mb-3">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <div class="w-10 h-10 rounded-lg flex items-center justify-center shrink-0" :class="isDark ? 'bg-d0 border border-d4' : 'bg-l2 border border-bdrF'">
                        <i :class="tool.icon + ' text-[19px]'" :style="'color:' + (getCatInfo(tool).color || tool.color)" />
                      </div>
                      <div class="min-w-0">
                        <div class="text-[13px] font-semibold truncate" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ tool.name }}</div>
                        <div class="text-[10px] font-mono truncate mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ tool.id }}</div>
                      </div>
                    </div>
                  </div>

                  <p class="text-[11px] leading-relaxed line-clamp-2 min-h-[34px]" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'" :title="tool.desc || tool.description">{{ tool.desc || tool.description }}</p>

                  <div class="mt-3 flex items-center gap-1.5 flex-wrap">
                    <span class="ctx-pill text-[9px]" :class="isDark ? 'bg-d4 text-wt-sub border border-bdr' : 'bg-l4 text-lt-sub border border-bdrF'">
                      <i :class="getCatInfo(tool).icon + ' text-[9px]'" :style="'color:' + getCatInfo(tool).color" /> {{ getCatInfo(tool).label }}
                    </span>
                    <span v-if="tool.builtin" class="ctx-pill text-[9px]" :class="isDark ? 'bg-blue-400/8 text-blue-400 border border-blue-400/20' : 'bg-blue-50 text-blue-600 border border-blue-100'">{{ t('capabilities.tools.page.builtin') }}</span>
                    <span v-else class="ctx-pill text-[9px]" :class="isDark ? 'bg-brand-400/8 text-brand-400 border border-brand-400/20' : 'bg-brand-50 text-brand-500 border border-brand-100'">{{ t('capabilities.tools.page.custom') }}</span>
                    <span v-if="tool.type === 'router'" class="ctx-pill text-[9px]" :class="isDark ? 'bg-cyan-400/8 text-cyan-400 border border-cyan-400/20' : 'bg-cyan-50 text-cyan-600 border border-cyan-100'">{{ t('capabilities.tools.page.route') }}</span>
                    <span
                      class="ctx-pill text-[9px] ml-auto"
                      :class="getStatus(tool).tone === 'ok'
                        ? (isDark ? 'bg-emerald-400/8 text-emerald-400 border border-emerald-400/20' : 'bg-emerald-50 text-emerald-600 border border-emerald-100')
                        : getStatus(tool).tone === 'warning'
                          ? (isDark ? 'bg-amber-400/8 text-amber-400 border border-amber-400/20' : 'bg-amber-50 text-amber-600 border border-amber-100')
                          : (isDark ? 'bg-d4 text-wt-dim border border-bdr' : 'bg-l4 text-lt-aux border border-bdrF')"
                    >{{ getStatus(tool).text }}</span>
                  </div>
                </article>
              </div>

              <div v-else class="min-h-[320px] flex flex-col items-center justify-center text-center rounded-xl"
                :class="isDark ? 'bg-d3 border border-bdr text-wt-dim' : 'bg-l3 border border-bdrF text-lt-aux'">
                <i class="ri-search-line text-[22px] mb-2" />
                <div class="text-[13px] font-semibold mb-1" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('capabilities.tools.page.noMatch') }}</div>
                <div class="text-[11px]">{{ t('capabilities.tools.page.tryAgain') }}</div>
              </div>
            </div>
          </div>
        </div>
      </MainContent>
    </div>

    <ToolEdit v-if="showToolModal && modalTool" :edit-tool="modalTool" :is-dark="isDark" @cancel="cancelToolEdit" @save="saveToolEdit" />
  </div>
</template>

<style scoped>
.tool-overview-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(248px, 1fr));
  gap: 12px;
}

.tool-overview-card {
  min-height: 152px;
}
</style>
