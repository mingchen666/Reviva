<script setup>
import { computed, ref } from 'vue'
import { useAppStore } from '@/stores/app'
import { useSettingsStore } from '@/stores/settings'
import { t } from '@/i18n'
import SettingsPicker from './SettingsPicker.vue'

const appStore = useAppStore()
const settingsStore = useSettingsStore()
const isDark = computed(() => appStore.isDark)
const copy = key => t(`settings.defaultModels.${key}`)
const modelCards = [
  { key: 'chat', icon: 'ri-chat-smile-2-line', color: 'text-brand-400' },
  { key: 'skill', icon: 'ri-flashlight-line', color: 'text-brand-400' },
  { key: 'vision', icon: 'ri-eye-line', color: 'text-sky-400' },
  { key: 'title', icon: 'ri-heading', color: 'text-rose-400' },
  { key: 'translation', icon: 'ri-translate-2', color: 'text-sky-400' },
]
const capabilities = {
  tool_calling: ['ri-tools-line', 'text-emerald-400 bg-emerald-400/10', 'text-emerald-600 bg-emerald-50'],
  vision: ['ri-eye-line', 'text-sky-400 bg-sky-400/10', 'text-sky-600 bg-sky-50'],
  search: ['ri-search-line', 'text-amber-400 bg-amber-400/10', 'text-amber-600 bg-amber-50'],
  vector: ['ri-database-2-line', 'text-violet-400 bg-violet-400/10', 'text-violet-600 bg-violet-50'],
  reranking: ['ri-sort-desc', 'text-pink-400 bg-pink-400/10', 'text-pink-600 bg-pink-50'],
}

function flatten(options) {
  return options.flatMap(option => option.children
    ? option.children.map(item => ({ ...item, group: option.label })) : [option])
}

const chatOptions = computed(() => flatten(settingsStore.chatModelOptions))
const visionOptions = computed(() => flatten(settingsStore.visionModelOptions))
const cards = computed(() => modelCards.map(card => {
  const value = settingsStore.defaultModels[card.key]
  const caps = settingsStore.modelCapabilitiesMap[value]
  const key = card.key === 'title' ? 'titleModel' : card.key
  return {
    ...card, value, label: copy(`${key}.label`), desc: copy(`${key}.desc`), tip: copy(`${key}.tip`),
    display: settingsStore.getModelName(value) || copy('unselected'),
    capabilities: Object.keys(capabilities).filter(name => caps?.[name]),
  }
}))

const saving = ref('')
const failure = ref(null)

async function onModelChange(key, value) {
  if (saving.value) return
  saving.value = key
  failure.value = null
  try {
    await settingsStore.saveDefaultModels({ ...settingsStore.defaultModels, [key]: value }, { throwOnError: true })
    settingsStore.defaultModels[key] = value
  } catch (error) {
    failure.value = { key, message: error.message }
  } finally {
    saving.value = ''
  }
}
</script>

<template>
  <div class="models max-w-6xl mx-auto px-6 lg:px-8 py-6 space-y-6">
    <div class="rounded-xl p-4 flex items-start gap-3" :class="isDark ? 'bg-brand-400/6 border border-brand-400/15' : 'bg-brand-50 border border-brand-100'">
      <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" :class="isDark ? 'bg-brand-400/15' : 'bg-brand-100'">
        <i class="ri-settings-4-line text-[16px]" :class="isDark ? 'text-brand-400' : 'text-brand-600'" />
      </div>
      <div class="min-w-0">
        <div class="fs-body font-semibold" :class="isDark ? 'text-brand-400' : 'text-brand-600'">{{ copy('title') }}</div>
        <div class="fs-label mt-1 leading-relaxed" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('intro') }}</div>
      </div>
    </div>
    <div class="model-grid grid grid-cols-2 gap-4">
      <div v-for="card in cards" :key="card.key" class="min-w-0 rounded-xl p-4" :data-model-card="card.key"
        :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
        <div class="flex items-center gap-2.5 mb-3">
          <div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" :class="isDark ? 'bg-brand-400/8' : 'bg-brand-50'">
            <i :class="[card.icon, 'text-[16px]']" style="color: #6C8AFF" />
          </div>
          <div class="flex-1 min-w-0">
            <div class="fs-body font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ card.label }}</div>
            <div class="fs-caption mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ card.desc }}</div>
          </div>
        </div>
        <div class="min-w-0">
          <SettingsPicker :id="`model-${card.key}`" :label="card.label" :value="card.value" :display="card.display" :busy="saving === card.key" :disabled="!!saving && saving !== card.key"
            icon="ri-sparkling-line" searchable :options="card.key === 'vision' ? visionOptions : chatOptions"
            @select="onModelChange(card.key, $event)" />
          <div v-if="failure?.key === card.key" role="alert" class="mt-2 fs-label text-red-500">
            {{ copy('failed') }}
            <details v-if="failure.message"><summary>{{ t('common.details') }}</summary>{{ failure.message }}</details>
          </div>
          <div v-if="card.capabilities.length" class="flex items-center gap-1 flex-wrap mt-1.5">
            <span v-for="name in card.capabilities" :key="name" class="ctx-pill" :class="capabilities[name][isDark ? 1 : 2]">
              <i :class="capabilities[name][0]" class="text-[8px]" />{{ copy(`capabilities.${name}`) }}
            </span>
          </div>
        </div>
      </div>
    </div>
    <div class="rounded-xl p-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-2 mb-3">
        <i class="ri-lightbulb-line text-[14px] text-amber-400" />
        <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('tips') }}</span>
      </div>
      <div class="space-y-2 fs-label" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
        <div v-for="card in cards" :key="card.key" class="flex items-center gap-2"><i :class="[card.icon, card.color]" /><span>{{ card.tip }}</span></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.models { container-type: inline-size; overflow-wrap: anywhere; }
@container (width > 40rem) {
  [data-model-card]:lang(en) {
    display: grid;
    grid-row: span 2;
    grid-template-rows: subgrid;
    grid-template-columns: minmax(0, 1fr);
    row-gap: 0;
  }
  [data-model-card]:lang(en) > :first-child { align-self: start; }
}
.ctx-pill { font-size: 9px; padding: 1px 5px; max-width: 100%; white-space: normal; }
@container (max-width: 40rem) {
  .model-grid:lang(en) { grid-template-columns: minmax(0, 1fr); }
}
</style>
