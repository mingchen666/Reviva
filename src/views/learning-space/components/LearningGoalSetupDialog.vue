<script setup>
import { computed, ref, watch } from 'vue'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import LearningSpaceDialog from './LearningSpaceDialog.vue'
import LearningSelect from './LearningSelect.vue'
import LearningSourcePicker from './LearningSourcePicker.vue'
import { teachingModes } from '../utils/teachingModes'
import { sourceRef } from '../../../utils/learningSourceRefs.js'
import '../styles/learning-goal-flow.css'

const props = defineProps({
  show: Boolean,
  initialName: { type: String, default: '' },
  agents: { type: Array, default: () => [] },
  sources: { type: Array, default: () => [] },
  busy: Boolean,
  sourcesBusy: Boolean,
  loadKnowledgeBases: { type: Function, default: null },
  loadChapters: { type: Function, default: null },
  importDocuments: { type: Function, default: null },
  importingSources: Boolean,
  sourcesError: { type: String, default: '' },
  error: { type: String, default: '' },
})

const defaultGoal = {
  name: '',
  description: '',
  prior_knowledge: '',
  learning_mode: 'learning',
  web_search_policy: 'on_demand',
  teaching_mode: 'balanced',
}
const purposeOptions = [
  { value: 'learning', label: '学习模式', description: '从基础到进阶理解新知识。' },
  { value: 'review', label: '复习模式', description: '围绕资料和确认范围回顾、练习。' },
]
const webOptions = [
  { value: 'on_demand', label: '资料优先，按需联网' },
  { value: 'sources_only', label: '仅关联资料' },
]

const emit = defineEmits(['update:show', 'submit', 'refresh-sources'])
const messageBox = useMessageBox()
const draft = ref({ ...defaultGoal })
const agentId = ref('')
const selectedSources = ref([])
const selectingChapters = ref(false)
const showSettings = ref(false)
const nameError = ref('')
const nameInput = ref(null)
const defaultAgentId = computed(() => props.agents.find(agent => agent.id === 'learning-space-tutor' || agent.name === '学习导师')?.id || '')
const agentOptions = computed(() => {
  const options = props.agents.map(agent => ({
    value: agent.id,
    label: agent.id === defaultAgentId.value ? agent.name + ' · 默认' : agent.name,
    searchText: agent.description || '',
  }))
  if (!defaultAgentId.value) options.unshift({ value: '', label: '学习导师 · 默认' })
  return options
})
const setupChanged = computed(() => agentId.value !== defaultAgentId.value || ['prior_knowledge', 'learning_mode', 'teaching_mode', 'web_search_policy']
  .some(key => draft.value[key].trim() !== defaultGoal[key]))

watch(() => props.show, visible => {
  if (!visible) return
  draft.value = { ...defaultGoal, name: props.initialName.trim().slice(0, 160) }
  agentId.value = defaultAgentId.value
  selectedSources.value = []
  showSettings.value = false
  nameError.value = ''
}, { immediate: true })
watch(defaultAgentId, (id, previous) => { if (!agentId.value || agentId.value === previous) agentId.value = id })
watch(() => draft.value.learning_mode, mode => { draft.value.web_search_policy = mode === 'review' ? 'sources_only' : 'on_demand' })

async function beforeClose() {
  if (props.busy || props.importingSources) return false
  if (!draft.value.name.trim() && !draft.value.description.trim() && !setupChanged.value && !selectedSources.value.length) return true
  return messageBox.confirm({ title: '放弃创建学习目标？', message: '已经填写的内容还没有保存。', confirmText: '放弃创建', cancelText: '继续填写', variant: 'warning' })
}
defineExpose({ canLeave: beforeClose })

function submit() {
  if (props.busy || props.importingSources || selectingChapters.value) return
  const name = draft.value.name.trim()
  if (!name) {
    nameError.value = '请填写学习目标。'
    nameInput.value?.focus()
    return
  }
  emit('submit', { ...draft.value, name, default_agent_id: agentId.value || undefined, sources: selectedSources.value.map(sourceRef) })
}
</script>

<template>
  <LearningSpaceDialog
    :show="show"
    title="新建学习目标"
    width="42rem"
    panel-class="learning-goal-setup"
    :closable="!busy && !importingSources"
    :before-close="beforeClose"
    :close-on-backdrop="false"
    @update:show="emit('update:show', $event)"
  >
    <form id="learning-goal-setup-form" novalidate @submit.prevent="submit">
      <fieldset class="learning-flow-fields" :disabled="busy" :aria-busy="busy">
        <div class="learning-flow-field">
          <label for="learning-goal-name">你想学会什么？</label>
          <input id="learning-goal-name" ref="nameInput" v-model="draft.name" class="learning-field learning-goal-name-input"
            aria-required="true" :aria-invalid="!!nameError" :aria-describedby="nameError ? 'learning-goal-name-error' : undefined"
            maxlength="160" autofocus placeholder="例如，独立完成一次数据分析"
            @input="nameError = ''" @keydown.enter="event => { if (event.isComposing) event.preventDefault() }">
          <p v-if="nameError" id="learning-goal-name-error" role="alert" class="learning-task-error-text">{{ nameError }}</p>
        </div>

        <div class="learning-flow-field">
          <label for="learning-goal-outcome">学到什么程度 <small>可选</small></label>
          <textarea id="learning-goal-outcome" v-model="draft.description" class="learning-field" rows="2"
            maxlength="4000" placeholder="例如，能自己清洗数据，并向别人解释结论。" />
        </div>

        <div class="learning-setup-options">
          <div class="learning-setup-materials">
            <div class="learning-setup-materials-heading">
              <h3>学习资料 <small>可选</small></h3>
              <p class="learning-flow-hint">可导入 PDF、DOCX、PPTX、XLSX、Markdown 和文本。</p>
            </div>
            <LearningSourcePicker v-model="selectedSources" :options="sources" :busy="sourcesBusy" :error="sourcesError" collapsible
              :disabled="busy || importingSources" :importing="importingSources" :import-documents="importDocuments"
              :load-knowledge-bases="loadKnowledgeBases" :load-chapters="loadChapters"
              @scope-open="selectingChapters = $event" @refresh="emit('refresh-sources')" />
          </div>

          <button type="button" class="learning-flow-disclosure" :aria-expanded="showSettings" aria-controls="learning-setup-settings" @click="showSettings = !showSettings">
            <i class="ri-equalizer-2-line" aria-hidden="true" />
            <span>学习设置</span>
            <small>{{ setupChanged ? '已调整' : '默认设置' }}</small>
            <i class="ri-arrow-down-s-line" aria-hidden="true" />
          </button>
          <div v-show="showSettings" id="learning-setup-settings" class="learning-setup-expanded learning-setup-settings">
            <div class="learning-flow-field">
              <label for="learning-goal-basics">已有基础 <small>可选</small></label>
              <textarea id="learning-goal-basics" v-model="draft.prior_knowledge" class="learning-field" rows="2"
                maxlength="4000" placeholder="写下你已经懂的部分，或者目前卡住的地方。" />
            </div>
            <div class="learning-setup-options-grid">
              <div class="learning-flow-field">
                <label for="learning-goal-purpose">目标用途</label>
                <LearningSelect id="learning-goal-purpose" v-model="draft.learning_mode" label="目标用途" :options="purposeOptions" :disabled="busy" />
              </div>
              <div class="learning-flow-field">
                <label for="learning-goal-agent">默认导师</label>
                <LearningSelect id="learning-goal-agent" v-model="agentId" label="默认导师" :options="agentOptions" :disabled="busy" searchable />
              </div>
              <div class="learning-flow-field">
                <label for="learning-goal-mode">教学方式</label>
                <LearningSelect id="learning-goal-mode" v-model="draft.teaching_mode" label="教学方式" :options="teachingModes" :disabled="busy" />
              </div>
              <div class="learning-flow-field">
                <label for="learning-goal-web-policy">导师联网策略</label>
                <LearningSelect id="learning-goal-web-policy" v-model="draft.web_search_policy" label="导师联网策略" :options="webOptions" :disabled="busy" />
              </div>
            </div>
          </div>
        </div>
      </fieldset>
    </form>

    <template #footer-leading>
      <span v-if="busy" class="learning-flow-hint" role="status">正在保存目标和关联资料，请稍候。</span>
      <div v-else-if="error" class="learning-task-inline-error" role="alert">
        <i class="ri-error-warning-line" aria-hidden="true" />
        <div>
          <strong>保存失败，填写的内容已保留</strong>
          <p>{{ error }}</p>
        </div>
      </div>
      <span v-else-if="importingSources" class="learning-flow-hint" role="status">正在导入资料，完成后即可保存目标。</span>
      <span v-else-if="selectingChapters" class="learning-flow-hint">应用学习范围后即可保存目标。</span>
      <span v-else class="learning-flow-hint">保存后可用 AI 规划路径，也可手动添加知识点。</span>
    </template>
    <template #footer="{ close }">
      <button type="button" class="learning-flow-secondary" :disabled="busy || importingSources" @click="close">取消</button>
      <button type="submit" form="learning-goal-setup-form" class="learning-submit-button" :aria-busy="busy" :disabled="busy || importingSources || selectingChapters">
        <i v-if="busy" class="ri-loader-4-line learning-task-spinner" aria-hidden="true" />
        <span>{{ busy ? '正在保存目标…' : error ? '重试保存' : '保存学习目标' }}</span>
      </button>
    </template>
  </LearningSpaceDialog>
</template>
