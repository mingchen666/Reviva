<script setup>
import { computed } from 'vue'
import LearningSpaceDialog from './LearningSpaceDialog.vue'

const props = defineProps({
  show: Boolean,
  draft: { type: Object, required: true },
  pendingAction: { type: String, default: '' },
  beforeClose: { type: Function, required: true },
  isDark: Boolean,
  fieldClass: { type: String, default: '' },
})
const emit = defineEmits(['update:show', 'update:draft', 'save'])
const showEvidence = computed({ get: () => props.show, set: value => emit('update:show', value) })
const reflectionDraft = computed(() => props.draft)
function updateDraft(field, value) { emit('update:draft', { ...props.draft, [field]: value }) }
</script>

<template>
  <LearningSpaceDialog :show="showEvidence" :closable="!pendingAction" :before-close="beforeClose" :close-on-backdrop="false" title="记录学习状态" subtitle="用自己的话记下当前节点的理解或疑问，帮助导师调整后续讲解。" step-label="学习记录" width="40rem" @update:show="showEvidence = $event">
    <div class="mb-4 grid grid-cols-3 gap-2" role="group" aria-label="选择学习状态">
      <button v-for="state in [{ value: 'understood', label: '我能解释', icon: 'ri-chat-check-line' }, { value: 'needs_review', label: '需要复习', icon: 'ri-refresh-line' }, { value: 'has_question', label: '我有疑问', icon: 'ri-question-line' }]" :key="state.value" type="button" class="flex items-center gap-2 rounded-xl border px-3 py-3 text-left text-xs font-medium transition-colors" :class="reflectionDraft.state === state.value ? (isDark ? 'border-brand-400/60 bg-brand-400/8 text-wt-main' : 'border-brand-500/50 bg-brand-50 text-lt-main') : (isDark ? 'border-bdr text-wt-sub hover:bg-d2' : 'border-bdrL text-lt-sub hover:bg-l2')" :aria-pressed="reflectionDraft.state === state.value" @click="updateDraft('state', state.value)"><i :class="[state.icon, 'text-base text-brand-500']" />{{ state.label }}</button>
    </div>
    <label for="learning-reflection" class="mb-2 block text-xs font-semibold">写下你的复述、问题或例子</label>
    <textarea id="learning-reflection" :value="reflectionDraft.quote" class="learning-field min-h-36 resize-y leading-6" :class="fieldClass" maxlength="4000" placeholder="不需要写得完整，记录下此刻真实的理解就好。" @input="updateDraft('quote', $event.target.value)" />
    <template #footer="{ close }">
      <span class="mr-auto text-[11px] opacity-60">这条记录关联当前目标和知识点</span>
      <button type="button" class="h-10 rounded-xl px-3.5 text-xs font-medium" :class="isDark ? 'text-wt-sub hover:bg-d2' : 'text-lt-sub hover:bg-l2'" @click="close">取消</button>
      <button type="button" class="h-10 rounded-xl bg-brand-500 px-4 text-xs font-semibold text-white transition-colors hover:bg-brand-600 disabled:opacity-45" :disabled="!reflectionDraft.quote.trim() || !!pendingAction" @click="emit('save')">保存记录</button>
    </template>
  </LearningSpaceDialog>
</template>
