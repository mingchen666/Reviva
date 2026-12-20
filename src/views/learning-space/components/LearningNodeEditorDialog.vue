<script setup>
import { computed } from 'vue'
import LearningSpaceDialog from './LearningSpaceDialog.vue'
import LearningSelect from './LearningSelect.vue'
import LearningConceptResolver from './LearningConceptResolver.vue'

const props = defineProps({
  show: Boolean,
  goalId: { type: String, default: '' },
  draft: { type: Object, required: true },
  pendingAction: { type: String, default: '' },
  beforeClose: { type: Function, required: true },
  parentOptions: { type: Array, required: true },
  isDark: Boolean,
  fieldClass: { type: String, default: '' },
})
const emit = defineEmits(['update:show', 'update:draft', 'save', 'remove', 'open-source', 'open-usage'])
const showNodeEdit = computed({ get: () => props.show, set: value => emit('update:show', value) })
const nodeDraft = computed(() => props.draft)
function updateDraft(field, value) { emit('update:draft', { ...props.draft, [field]: value }) }
function resolveConcept(choice) { emit('update:draft', { ...props.draft, ...choice }) }
const nodeStatusOptions = [{ value: 'not_started', label: '未开始' }, { value: 'in_progress', label: '学习中' }, { value: 'completed', label: '已完成' }]
</script>

<template>
  <LearningSpaceDialog :show="showNodeEdit" :closable="!pendingAction" :before-close="beforeClose" :close-on-backdrop="false" :title="nodeDraft.id ? '编辑知识点' : '新增知识点'" subtitle="把学习内容拆成一个清晰、可继续的知识点。" step-label="知识路径" width="48rem" @update:show="showNodeEdit = $event">
    <fieldset class="grid min-w-0 gap-x-5 gap-y-4 border-0 p-0 grid-cols-2" :disabled="!!pendingAction" :aria-busy="!!pendingAction">
      <label class="block text-xs font-semibold col-span-2">节点标题
        <input :value="nodeDraft.title" class="learning-field mt-2" :class="fieldClass" maxlength="160" placeholder="例如：向量的几何意义" @input="updateDraft('title', $event.target.value)" />
      </label>
      <div v-if="!nodeDraft.id" class="col-span-2">
        <LearningConceptResolver v-if="show" :goal-id="goalId" :title="nodeDraft.title" :choice="nodeDraft" :is-dark="isDark" @resolve="resolveConcept" @open-source="emit('open-source', $event)" @open-usage="emit('open-usage', $event)" />
      </div>
      <label class="block text-xs font-semibold">学习状态
        <LearningSelect id="learning-node-status" :model-value="nodeDraft.status" class="mt-2" label="学习状态" :options="nodeStatusOptions" @update:model-value="updateDraft('status', $event)" />
      </label>
      <label v-if="!nodeDraft.id" class="block text-xs font-semibold">前置知识 <span class="font-normal opacity-50">· 明确需要先学时选择</span>
        <LearningSelect id="learning-node-parent" :model-value="nodeDraft.parent_node_id" class="mt-2" label="前置节点" :options="parentOptions" @update:model-value="updateDraft('parent_node_id', $event)" />
      </label>
      <div v-else class="flex items-end text-xs leading-5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">调整前置依赖请在「关系图」中完成。</div>
      <label class="block text-xs font-semibold col-span-2">节点摘要
        <textarea :value="nodeDraft.summary" class="learning-field mt-2 min-h-20 resize-y leading-6" :class="fieldClass" maxlength="800" placeholder="这部分要解决什么问题？" @input="updateDraft('summary', $event.target.value)" />
      </label>
      <p class="col-span-2 rounded-lg border px-3 py-2 text-xs leading-5" :class="isDark ? 'border-bdr text-wt-dim' : 'border-bdrF text-lt-aux'">讲义作为独立 Markdown 文档，在知识点阅读区编辑并直接保存。</p>
    </fieldset>
    <template #footer="{ close }">
      <button v-if="nodeDraft.id" type="button" class="mr-auto h-10 rounded-xl px-3 text-xs font-medium text-red-500 transition-colors hover:bg-red-400/8" :disabled="!!pendingAction" @click="emit('remove', nodeDraft)">删除节点</button>
      <button type="button" class="h-10 rounded-xl px-3.5 text-xs font-medium" :class="isDark ? 'text-wt-sub hover:bg-d2' : 'text-lt-sub hover:bg-l2'" :disabled="!!pendingAction" @click="close">取消</button>
      <button type="button" class="h-10 rounded-xl bg-brand-500 px-4 text-xs font-semibold text-white transition-colors hover:bg-brand-600 disabled:opacity-50" :disabled="!nodeDraft.title?.trim() || (!nodeDraft.id && nodeDraft.conceptResolved === false) || !!pendingAction" @click="emit('save')">{{ pendingAction === 'saveNode' ? '正在保存…' : '保存节点' }}</button>
    </template>
  </LearningSpaceDialog>
</template>
