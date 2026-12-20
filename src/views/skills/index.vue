<script setup>
import { computed, ref, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useAgentsStore } from '@/stores/agents'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import LeftPanel from '@/components/layout/LeftPanel.vue'
import MainContent from '@/components/layout/MainContent.vue'
import SkillMarket from './sections/SkillMarket.vue'
import SkillList from './sections/SkillList.vue'

const SkillDetail = defineAsyncComponent(() => import('./sections/SkillDetail.vue'))
const SkillEdit = defineAsyncComponent(() => import('./sections/SkillEdit.vue'))
const SkillImport = defineAsyncComponent(() => import('./sections/SkillImport.vue'))
const SkillAiGenerate = defineAsyncComponent(() => import('./sections/SkillAiGenerate.vue'))

const appStore = useAppStore()
const agentsStore = useAgentsStore()
const msg = useMessage()
const mbox = useMessageBox()
const { t } = useI18n()
const isDark = computed(() => appStore.isDark)
const customSkills = computed(() => agentsStore.customSkills)

const selectedSkill = ref(null)
const activeTab = ref('builtin')
const marketCat = ref('all')
const showEdit = ref(false)
const showImport = ref(false)
const showAi = ref(false)
const modalSkill = ref(null)
const importBusy = ref(false)
const saveBusy = ref(false)

function openMine() {
  activeTab.value = 'mine'
  selectedSkill.value = null
}

function startCreate() {
  modalSkill.value = {
    id: '', englishName: '', name: '', desc: '', icon: 'ri-brain-line', color: '#6C8AFF', category: '其他',
    promptContent: '', outputTypes: [], allowedTools: [], _isNew: true,
  }
  showEdit.value = true
}

async function startEditSkill() {
  if (!selectedSkill.value) return
  const clone = JSON.parse(JSON.stringify(selectedSkill.value))
  const file = await window.electronAPI?.skill?.readFile?.(clone.id, 'SKILL.md')
  clone.promptContent = file?.success ? file.data : (clone.promptContent || clone.prompt_content || '')
  clone.englishName = clone.id
  clone._isNew = false
  modalSkill.value = clone
  showEdit.value = true
}

async function saveSkill() {
  if (!modalSkill.value || saveBusy.value) return
  const skill = JSON.parse(JSON.stringify(modalSkill.value))
  if (!skill.id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(skill.id)) return msg.warning(t('capabilities.skills.messages.invalidId'))
  if (!skill.name?.trim()) return msg.warning(t('capabilities.skills.messages.nameRequired'))
  if (!skill.promptContent?.trim()) return msg.warning(t('capabilities.skills.messages.contentRequired'))
  saveBusy.value = true
  try {
    if (skill._isNew) await agentsStore.addSkill(skill)
    else await agentsStore.updateSkill(skill.id, skill)
    selectedSkill.value = agentsStore.customSkills.find(item => item.id === skill.id) || null
    showEdit.value = false
    modalSkill.value = null
    msg.success(skill._isNew ? t('capabilities.skills.messages.created') : t('capabilities.skills.messages.saved'))
  } catch (err) {
    msg.error(err.message || t('capabilities.skills.messages.saveFailed'))
  } finally {
    saveBusy.value = false
  }
}

function handleGenerated(skill) {
  showAi.value = false
  modalSkill.value = JSON.parse(JSON.stringify({ ...skill, _isNew: true }))
  showEdit.value = true
}

async function handleImport(payload) {
  if (importBusy.value) return
  importBusy.value = true
  try {
    const result = await agentsStore.importSkill(payload.sessionId, payload.options)
    if (!result?.success) throw new Error(result?.error || t('capabilities.skills.messages.importFailed'))
    const id = result.data?.id || payload.options.id
    selectedSkill.value = agentsStore.customSkills.find(item => item.id === id) || null
    showImport.value = false
    msg.success(t('capabilities.skills.messages.imported'))
  } catch (err) {
    msg.error(err.message || t('capabilities.skills.messages.importFailed'))
  } finally {
    importBusy.value = false
  }
}

async function deleteSkill() {
  const skill = selectedSkill.value
  if (!skill || skill.source === 'platform' || skill.builtin) return
  const refs = [
    ...agentsStore.agents.filter(agent => agent.skills?.includes(skill.id)).map(agent => agent.name),
    ...agentsStore.customSubAgents.filter(agent => agent.skills?.includes(skill.id)).map(agent => agent.name),
  ]
  const confirmed = await mbox.confirm({
    title: refs.length ? t('capabilities.skills.messages.deleteLinked') : t('capabilities.skills.messages.deleteTitle'),
    subtitle: refs.length ? t('capabilities.skills.messages.usedBy', { count: refs.length }) : t('capabilities.skills.messages.irreversible'),
    message: refs.length ? t('capabilities.skills.messages.deleteLinkedMessage', { name: skill.name, agents: refs.join(', ') }) : t('capabilities.skills.messages.deleteMessage', { name: skill.name }),
    variant: 'danger', confirmText: refs.length ? t('capabilities.skills.messages.deleteLinked') : t('capabilities.skills.messages.confirmDelete'), cancelText: t('capabilities.skills.messages.cancel'),
  })
  if (!confirmed) return
  try {
    const result = await agentsStore.removeSkill(skill.id, { force: refs.length > 0 })
    if (!result?.success) throw new Error(result?.error || t('capabilities.skills.messages.deleteFailed'))
    selectedSkill.value = null
    msg.success(t('capabilities.skills.messages.deleted'))
  } catch (err) {
    msg.error(err.message || t('capabilities.skills.messages.deleteFailed'))
  }
}
</script>

<template>
  <div class="flex h-full overflow-hidden">
    <LeftPanel :width="260" :resizable="false">
      <div class="h-10 flex items-center px-3 shrink-0 gap-1" :class="isDark ? 'border-b border-d4' : 'border-b border-bdrL'">
        <button class="flex-1 h-7 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors" :class="activeTab === 'builtin' ? (isDark ? 'bg-d3 text-wt-main' : 'bg-l3 text-lt-main') : (isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main')" @click="activeTab = 'builtin'; selectedSkill = null">
          <i class="ri-shield-star-line text-[12px]" />{{ t('capabilities.skills.page.builtin') }}
        </button>
        <button class="flex-1 h-7 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors" :class="activeTab === 'mine' ? (isDark ? 'bg-d3 text-wt-main' : 'bg-l3 text-lt-main') : (isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main')" @click="openMine">
          <i class="ri-user-settings-line text-[12px]" />{{ t('capabilities.skills.page.custom') }}
        </button>
      </div>

      <div v-if="activeTab === 'builtin'" class="flex-1 overflow-y-auto p-3">
        <div class="px-2 py-2.5 text-[11px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
          <div class="font-semibold mb-1" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('capabilities.skills.page.builtinCount', { count: agentsStore.platformSkills.length }) }}</div>
          {{ t('capabilities.skills.page.builtinHint') }}
        </div>
      </div>

      <div v-else class="flex-1 flex flex-col min-h-0">
        <div class="px-3 py-2 flex items-center gap-1.5 shrink-0" :class="isDark ? 'border-b border-d4' : 'border-b border-bdrL'">
          <button class="flex-1 h-7 rounded-md text-[12.5px] font-semibold flex items-center justify-center gap-1" :class="isDark ? 'bg-agent-400/10 text-agent-400 hover:bg-agent-400/15' : 'bg-agent-50 text-agent-600 hover:bg-agent-100'" :title="t('capabilities.skills.page.createAiTitle')" @click="showAi = true"><i class="ri-sparkling-2-line" />{{ t('capabilities.skills.page.aiCreate') }}</button>
          <button class="flex-1 h-7 rounded-md flex items-center gap-1 justify-center" :class="isDark ? 'bg-d3 hover:text-wt-main' : 'bg-l3 hover:text-lt-main'" :title="t('capabilities.skills.page.importTitle')" @click="showImport = true"><i class="ri-upload-cloud-line text-[14px]" /> {{ t('capabilities.skills.page.import') }}</button>
          <button class="flex-1 h-7 rounded-md flex items-center gap-1 justify-center" :class="isDark ? 'bg-d3 hover:text-wt-main' : 'bg-l3 hover:text-lt-main'" :title="t('capabilities.skills.page.createTitle')" @click="startCreate"><i class="ri-add-line text-[16px]" /> {{ t('capabilities.skills.page.create') }}</button>
        </div>
        <div class="flex-1 overflow-y-auto p-2 space-y-0.5">
          <SkillList v-for="skill in customSkills" :key="skill.id" :skill="skill" :selected="selectedSkill?.id === skill.id" :is-dark="isDark" @click="selectedSkill = skill" />
          <div v-if="!customSkills.length" class="py-10 px-4 text-center text-[11px] leading-relaxed" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('capabilities.skills.page.empty') }}</div>
        </div>
      </div>
    </LeftPanel>

    <MainContent padding="p-0">
      <SkillMarket v-if="activeTab === 'builtin'" :is-dark="isDark" v-model:active-cat="marketCat" />

      <template v-else>
        <SkillDetail v-if="selectedSkill" :key="selectedSkill.id" :skill="selectedSkill" :is-dark="isDark" @edit="startEditSkill" @delete="deleteSkill" />
        <div v-else class="flex-1 flex flex-col overflow-hidden">
          <div class="h-10 flex items-center px-5 shrink-0" :class="isDark ? 'border-b border-d4' : 'border-b border-bdrL'">
            <i class="ri-flashlight-line text-brand-400 text-[14px] mr-2" /><span class="text-[13px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.skills.page.customSkills') }}</span>
            <span class="ml-2 text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('capabilities.skills.page.workspace') }}</span>
          </div>
          <div class="flex-1 overflow-y-auto">
            <div class="max-w-4xl mx-auto px-8 py-12">
              <h1 class="text-[20px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.skills.page.introTitle') }}</h1>
              <p class="mt-2 text-[12px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('capabilities.skills.page.intro') }}</p>
              <div class="mt-8 divide-y" :class="isDark ? 'divide-d4 border-y border-d4' : 'divide-bdrL border-y border-bdrL'">
                <button class="w-full py-4 flex items-center gap-4 text-left group" @click="showAi = true"><i class="ri-sparkling-2-line w-9 h-9 rounded-lg flex items-center justify-center text-[18px] text-agent-400" :class="isDark ? 'bg-agent-400/8' : 'bg-agent-50'" /><div class="flex-1"><div class="text-[12px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.skills.page.aiCreate') }}</div><div class="text-[10px] mt-1" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('capabilities.skills.page.aiDescription') }}</div></div><i class="ri-arrow-right-s-line" :class="isDark ? 'text-wt-dim group-hover:text-wt-sub' : 'text-lt-sub group-hover:text-lt-main'" /></button>
                <button class="w-full py-4 flex items-center gap-4 text-left group" @click="showImport = true"><i class="ri-upload-cloud-line w-9 h-9 rounded-lg flex items-center justify-center text-[18px] text-brand-400" :class="isDark ? 'bg-brand-400/8' : 'bg-brand-50'" /><div class="flex-1"><div class="text-[12px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.skills.page.importExisting') }}</div><div class="text-[10px] mt-1" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('capabilities.skills.page.importDescription') }}</div></div><i class="ri-arrow-right-s-line" :class="isDark ? 'text-wt-dim group-hover:text-wt-sub' : 'text-lt-sub group-hover:text-lt-main'" /></button>
                <button class="w-full py-4 flex items-center gap-4 text-left group" @click="startCreate"><i class="ri-code-s-slash-line w-9 h-9 rounded-lg flex items-center justify-center text-[18px] text-emerald-400" :class="isDark ? 'bg-emerald-400/8' : 'bg-emerald-50'" /><div class="flex-1"><div class="text-[12px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('capabilities.skills.page.manualCreate') }}</div><div class="text-[10px] mt-1" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('capabilities.skills.page.manualDescription') }}</div></div><i class="ri-arrow-right-s-line" :class="isDark ? 'text-wt-dim group-hover:text-wt-sub' : 'text-lt-sub group-hover:text-lt-main'" /></button>
              </div>
            </div>
          </div>
        </div>
      </template>
    </MainContent>

    <SkillEdit v-if="showEdit && modalSkill" :edit-skill="modalSkill" :is-dark="isDark" @cancel="showEdit = false; modalSkill = null" @save="saveSkill" />
    <SkillImport v-if="showImport" :is-dark="isDark" :busy="importBusy" @cancel="showImport = false" @import="handleImport" />
    <SkillAiGenerate v-if="showAi" :is-dark="isDark" @cancel="showAi = false" @generate="handleGenerated" />
  </div>
</template>
