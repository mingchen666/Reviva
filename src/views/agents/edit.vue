<script setup>
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter, useRoute } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useAgentsStore } from '@/stores/agents'

const router = useRouter()
const route = useRoute()
const appStore = useAppStore()
const agentsStore = useAgentsStore()
const { t, locale } = useI18n()

const isDark = computed(() => appStore.isDark)
const isEdit = computed(() => !!route.params.id)

const form = ref({
  name: '',
  description: '',
  icon: 'ri-sparkling-2-line',
  color: '#A78BFA',
  architecture: 'react',
  maxIterations: 10,
  planningModel: '',
  reflectPersist: false,
  complexityClassifier: false,
  systemPrompt: '',
  permissions: {
    fileRead: false,
    fileWrite: false,
    fileRename: false,
    noteRead: true,
    noteWrite: true,
    kbSearch: true,
  },
  tools: ['kb_search'],
  skills: [],
  subAgents: [],
})

// Load existing agent data for editing
if (isEdit.value) {
  const existing = agentsStore.agents.find(a => a.id === route.params.id)
  if (existing) {
    const existingPermissions = existing.permissions || {}
    form.value = {
      ...form.value,
      ...existing,
      permissions: {
        ...form.value.permissions,
        ...existingPermissions,
      },
      maxIterations: existing.maxIter ?? existing.maxIterations ?? form.value.maxIterations,
    }
  }
}

const availableTools = computed(() => [
  { key: 'web_search_tavily', label: t('capabilities.agents.standaloneToolOptions.search', { provider: 'Tavily' }), icon: 'ri-search-line' },
  { key: 'web_search_searxng', label: t('capabilities.agents.standaloneToolOptions.search', { provider: 'SearXNG' }), icon: 'ri-search-eye-line' },
  { key: 'web_search_bing', label: t('capabilities.agents.standaloneToolOptions.search', { provider: 'Bing' }), icon: 'ri-search-line' },
  { key: 'file_read', label: t('capabilities.agents.standaloneToolOptions.read'), icon: 'ri-file-text-line' },
  { key: 'file_write', label: t('capabilities.agents.standaloneToolOptions.write'), icon: 'ri-edit-line' },
  { key: 'pptx_export_local', label: t('capabilities.agents.standaloneToolOptions.export'), icon: 'ri-file-ppt-line' },
  { key: 'file_rename', label: t('capabilities.agents.standaloneToolOptions.rename'), icon: 'ri-price-tag-3-line' },
  { key: 'file_list', label: t('capabilities.agents.standaloneToolOptions.files'), icon: 'ri-folder-open-line' },
  { key: 'kb_search', label: t('capabilities.agents.standaloneToolOptions.knowledge'), icon: 'ri-database-2-line' },
])

const availableSkills = [
  { key: 'summary', label: '摘要' },
  { key: 'outline', label: '大纲' },
  { key: 'flashcards', label: '闪卡' },
  { key: 'flashcard-generator', label: '闪卡生成器' },
  { key: 'quizzes', label: '测验题' },
  { key: 'quiz-generator', label: '测验生成器' },
  { key: 'mindmap', label: '思维导图' },
  { key: 'cram_sheet', label: '速记版' },
]

const availableSubAgents = [
  { key: 'Reader', label: 'Reader' },
  { key: 'Summarizer', label: 'Summarizer' },
  { key: 'Quiz', label: 'Quiz' },
  { key: 'Review Planner', label: 'Review Planner' },
  { key: 'researcher', label: 'Researcher' },
  { key: 'local-analyst', label: 'Local Analyst' },
  { key: 'writer', label: 'Writer' },
  { key: 'reviewer', label: 'Reviewer' },
  { key: 'flashcard-generator', label: 'Flashcard Generator' },
  { key: 'quiz-generator', label: 'Quiz Generator' },
  { key: 'study-planner', label: 'Study Planner' },
]

function toggleTool(key) {
  const idx = form.value.tools.indexOf(key)
  if (idx > -1) form.value.tools.splice(idx, 1)
  else form.value.tools.push(key)
}

function toggleSkill(key) {
  const idx = form.value.skills.indexOf(key)
  if (idx > -1) form.value.skills.splice(idx, 1)
  else form.value.skills.push(key)
}

function toggleSubAgent(key) {
  const idx = form.value.subAgents.indexOf(key)
  if (idx > -1) form.value.subAgents.splice(idx, 1)
  else form.value.subAgents.push(key)
}

function save() {
  if (!form.value.name) return
  form.value.architecture = 'react'
  form.value.reflectPersist = false
  form.value.complexityClassifier = false
  if (isEdit.value) {
    agentsStore.updateAgent(route.params.id, form.value)
  } else {
    agentsStore.addAgent(form.value)
  }
  router.push('/agents')
}
</script>

<template>
  <div class="max-w-4xl mx-auto px-6 lg:px-8 py-5">
    <!-- Header -->
    <div class="flex items-center justify-between mb-6" :class="locale === 'en' ? 'standalone-agent-header--english' : ''">
      <div class="flex items-center gap-3">
        <button class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'hover:bg-d3 text-wt-aux' : 'hover:bg-l3 text-lt-aux'" @click="router.push('/agents')">
          <i class="ri-arrow-left-line text-[16px]" />
        </button>
        <h1 class="text-[20px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t(isEdit ? 'capabilities.agents.standalone.edit' : 'capabilities.agents.standalone.create') }}</h1>
      </div>
      <div class="flex items-center gap-2">
        <n-button @click="router.push('/agents')">{{ t('capabilities.agents.standalone.cancel') }}</n-button>
        <n-button type="primary" @click="save">{{ t('capabilities.agents.standalone.save') }}</n-button>
      </div>
    </div>

    <div class="space-y-6">
      <!-- Basic Info -->
      <section class="rounded-xl p-5" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
        <h3 class="text-[14px] font-semibold mb-4" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.agents.standalone.basic') }}</h3>
        <n-form label-placement="top">
          <div class="grid grid-cols-2 gap-4" :class="locale === 'en' ? 'standalone-agent-grid--english' : ''">
            <n-form-item :label="t('capabilities.agents.standalone.nameRequired')">
              <n-input v-model:value="form.name" :placeholder="t('capabilities.agents.standalone.namePlaceholder')" />
            </n-form-item>
            <n-form-item :label="t('capabilities.agents.standalone.descriptionOptional')">
              <n-input v-model:value="form.description" :placeholder="t('capabilities.agents.standalone.descriptionPlaceholder')" />
            </n-form-item>
          </div>
        </n-form>
      </section>

      <!-- Runtime limits -->
      <section class="rounded-xl p-5" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
        <h3 class="text-[14px] font-semibold mb-4 flex items-center gap-2" :class="isDark ? 'text-wt-main' : 'text-lt-main'">
          <i class="ri-timer-line text-brand-400 text-[14px]" />{{ t('capabilities.agents.standalone.runtime') }}
        </h3>
        <n-form label-placement="top">
          <n-form-item :label="t('capabilities.agents.standalone.iterations')">
            <n-input-number v-model:value="form.maxIterations" :min="0" :max="200" :placeholder="t('capabilities.agents.standalone.unlimited')" style="width: 200px" />
          </n-form-item>
        </n-form>
      </section>

      <!-- System Prompt -->
      <section class="rounded-xl p-5" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
        <h3 class="text-[14px] font-semibold mb-4" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.agents.standalone.prompt') }}</h3>
        <n-input
          v-model:value="form.systemPrompt"
          type="textarea"
          :placeholder="t('capabilities.agents.standaloneToolOptions.promptPlaceholder')"
          :rows="8"
        />
      </section>

      <!-- Permissions -->
      <section class="rounded-xl p-5" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
        <h3 class="text-[14px] font-semibold mb-4" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.agents.standalone.permissions') }}</h3>
        <div class="space-y-3">
          <div v-for="(label, key) in Object.fromEntries(['fileRead', 'fileWrite', 'fileRename', 'noteRead', 'noteWrite', 'kbSearch'].map(key => [key, t(`capabilities.agents.standalone.${key}`)]))" :key="key" class="flex items-center justify-between py-2">
            <div>
              <span class="text-[13px]" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ label }}</span>
              <span v-if="key === 'kbSearch'" class="text-[10px] ml-2" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('capabilities.agents.standalone.defaultOn') }}</span>
            </div>
            <n-switch v-model:value="form.permissions[key]" />
          </div>
        </div>
        <div class="mt-3 px-3 py-2 rounded-lg text-[11px]" :class="isDark ? 'bg-d3 text-wt-aux' : 'bg-l3 text-lt-aux'">
          {{ t('capabilities.agents.standalone.filesAuthorized') }}
        </div>
      </section>

      <!-- Tools -->
      <section class="rounded-xl p-5" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
        <h3 class="text-[14px] font-semibold mb-4" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.agents.standalone.tools') }}</h3>
        <div class="grid grid-cols-2 gap-2">
          <div
            v-for="tool in availableTools"
            :key="tool.key"
            class="flex items-center gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer transition-all"
            :class="form.tools.includes(tool.key)
              ? (isDark ? 'bg-brand-400/10 border border-brand-400/20' : 'bg-brand-50 border border-brand-100')
              : (isDark ? 'bg-d3 border border-transparent hover:border-d4' : 'bg-l3 border border-transparent hover:border-bdrF')"
            @click="toggleTool(tool.key)"
          >
            <div
              class="w-5 h-5 rounded flex items-center justify-center text-[10px]"
              :class="form.tools.includes(tool.key) ? 'bg-brand-400 text-white' : (isDark ? 'bg-d4 text-wt-dim' : 'bg-l4 text-lt-aux')"
            >
              <i v-if="form.tools.includes(tool.key)" class="ri-check-line" />
            </div>
            <i :class="`${tool.icon} text-[14px] ${form.tools.includes(tool.key) ? (isDark ? 'text-brand-400' : 'text-brand-600') : (isDark ? 'text-wt-aux' : 'text-lt-aux')}`" />
            <span class="text-[12px]" :class="form.tools.includes(tool.key) ? (isDark ? 'text-brand-400' : 'text-brand-600') : (isDark ? 'text-wt-sub' : 'text-lt-sub')">{{ tool.label }}</span>
          </div>
        </div>
      </section>

      <!-- Skills -->
      <section class="rounded-xl p-5" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
        <h3 class="text-[14px] font-semibold mb-4" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.agents.standalone.skills') }}</h3>
        <div class="flex flex-wrap gap-2">
          <div
            v-for="skill in availableSkills"
            :key="skill.key"
            class="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-all"
            :class="form.skills.includes(skill.key)
              ? (isDark ? 'bg-brand-400/10 border border-brand-400/20' : 'bg-brand-50 border border-brand-100')
              : (isDark ? 'bg-d3 border border-transparent' : 'bg-l3 border border-transparent')"
            @click="toggleSkill(skill.key)"
          >
            <div
              class="w-4 h-4 rounded flex items-center justify-center text-[9px]"
              :class="form.skills.includes(skill.key) ? 'bg-brand-400 text-white' : (isDark ? 'bg-d4' : 'bg-l4')"
            >
              <i v-if="form.skills.includes(skill.key)" class="ri-check-line" />
            </div>
            <span class="text-[12px]" :class="form.skills.includes(skill.key) ? (isDark ? 'text-brand-400' : 'text-brand-600') : (isDark ? 'text-wt-aux' : 'text-lt-aux')">{{ skill.label }}</span>
          </div>
        </div>
      </section>

      <!-- SubAgents -->
      <section class="rounded-xl p-5" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
        <h3 class="text-[14px] font-semibold mb-4" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.agents.standalone.subAgents') }}</h3>
        <div class="flex flex-wrap gap-2">
          <div
            v-for="sub in availableSubAgents"
            :key="sub.key"
            class="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-all"
            :class="form.subAgents.includes(sub.key)
              ? (isDark ? 'bg-agent-400/10 border border-agent-400/20' : 'bg-agent-50 border border-agent-100')
              : (isDark ? 'bg-d3 border border-transparent' : 'bg-l3 border border-transparent')"
            @click="toggleSubAgent(sub.key)"
          >
            <div
              class="w-4 h-4 rounded flex items-center justify-center text-[9px]"
              :class="form.subAgents.includes(sub.key) ? 'bg-agent-400 text-white' : (isDark ? 'bg-d4' : 'bg-l4')"
            >
              <i v-if="form.subAgents.includes(sub.key)" class="ri-check-line" />
            </div>
            <span class="text-[12px]" :class="form.subAgents.includes(sub.key) ? (isDark ? 'text-agent-400' : 'text-agent-500') : (isDark ? 'text-wt-aux' : 'text-lt-aux')">{{ sub.label }}</span>
          </div>
        </div>
      </section>

      <!-- Save Button -->
      <div class="flex justify-end gap-3 pt-2 pb-8">
        <n-button @click="router.push('/agents')">{{ t('capabilities.agents.standalone.cancel') }}</n-button>
        <n-button type="primary" size="large" @click="save">{{ t(isEdit ? 'capabilities.agents.standalone.saveChanges' : 'capabilities.agents.standalone.create') }}</n-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@media (max-width: 680px) {
  .standalone-agent-grid--english { grid-template-columns: minmax(0, 1fr); }
}

.standalone-agent-header--english { flex-wrap: wrap; gap: 0.75rem; }
</style>
