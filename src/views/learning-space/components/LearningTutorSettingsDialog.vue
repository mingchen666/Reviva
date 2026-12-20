<script setup>
import { computed, ref, watch } from 'vue'
import LearningSpaceDialog from './LearningSpaceDialog.vue'
import { teachingModes, teachingModeLabel } from '../utils/teachingModes'
import LearningSelect from './LearningSelect.vue'

const props = defineProps({
  show: Boolean,
  goal: { type: Object, required: true },
  agents: { type: Array, default: () => [] },
  agentId: { type: String, default: '' },
  teachingMode: { type: String, default: '' },
  busy: Boolean,
})
const emit = defineEmits(['update:show', 'apply'])
const draftAgentId = ref('')
const draftTeachingMode = ref('')
const error = ref('')
const defaultAgentName = computed(() => props.agents.find(agent => agent.id === props.goal.default_agent_id)?.name || '学习导师')
const agentOptions = computed(() => [{ value: '', label: `沿用目标 · ${defaultAgentName.value}` }, ...props.agents.map(agent => ({ value: agent.id, label: agent.name, searchText: agent.description || '' }))])
const modeOptions = computed(() => [{ value: '', label: `沿用目标 · ${teachingModeLabel(props.goal.teaching_mode)}` }, ...teachingModes])
const modeDescription = computed(() => teachingModes.find(mode => mode.value === (draftTeachingMode.value || props.goal.teaching_mode))?.description || teachingModes[0].description)

watch(() => props.show, visible => {
  if (!visible) return
  draftAgentId.value = props.agentId
  draftTeachingMode.value = props.teachingMode
  error.value = ''
}, { immediate: true })

function restoreDefaults() { draftAgentId.value = ''; draftTeachingMode.value = ''; error.value = '' }
function apply() {
  if (props.busy) return
  if (draftAgentId.value && !props.agents.some(agent => agent.id === draftAgentId.value)) { error.value = '这位导师已不可用，请重新选择。'; return }
  if (draftTeachingMode.value && !teachingModes.some(mode => mode.value === draftTeachingMode.value)) { error.value = '请选择一种有效的教学方式。'; return }
  emit('apply', { agentId: draftAgentId.value, teachingMode: draftTeachingMode.value })
  emit('update:show', false)
}
</script>

<template>
  <LearningSpaceDialog :show="show" title="本轮对话设置" subtitle="为下一轮回复选择导师与教学方式，发送后自动恢复目标默认值。" width="32rem" :closable="!busy" @update:show="emit('update:show', $event)">
    <fieldset class="space-y-5" :disabled="busy">
      <div>
        <label for="learning-tutor-agent" class="block text-sm font-semibold">本轮导师</label>
        <LearningSelect id="learning-tutor-agent" v-model="draftAgentId" class="mt-2" label="本轮导师" :options="agentOptions" :disabled="busy" autofocus searchable />
      </div>
      <div>
        <label for="learning-tutor-mode" class="mb-2 block text-sm font-semibold">教学方式</label>
        <LearningSelect id="learning-tutor-mode" v-model="draftTeachingMode" label="本轮教学方式" description-id="learning-tutor-mode-help" :options="modeOptions" :disabled="busy" />
        <p id="learning-tutor-mode-help" class="tutor-setting-muted mt-2 text-xs leading-5">{{ modeDescription }}</p>
      </div>
      <p v-if="error" role="alert" class="text-xs text-red-500">{{ error }}</p>
      <p class="tutor-setting-muted text-xs leading-5">这里的调整只影响下一轮对话。要长期使用，请修改顶部的「目标设置」。</p>
    </fieldset>
    <template #footer-leading>
      <button type="button" class="tutor-settings-reset rounded-lg py-2 text-xs font-medium hover:underline" :disabled="busy" @click="restoreDefaults">恢复目标默认</button>
    </template>
    <template #footer="{ close }">
      <button type="button" class="learning-flow-secondary" :disabled="busy" @click="close">取消</button>
      <button type="button" class="learning-submit-button" :disabled="busy" @click="apply">应用到本轮</button>
    </template>
  </LearningSpaceDialog>
</template>

<style scoped>
.tutor-setting-muted { color: var(--ui-text-sub); }
.tutor-settings-reset { color: var(--ui-accent-text); }
.tutor-settings-reset:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }
</style>
