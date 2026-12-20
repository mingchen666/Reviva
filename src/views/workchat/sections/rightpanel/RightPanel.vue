<script setup>
import { defineAsyncComponent, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import { useRecycleBinStore } from '@/stores/recycleBin'
const WorkspaceTab = defineAsyncComponent(() => import('./WorkspaceTab.vue'))
const PreviewTab = defineAsyncComponent(() => import('./PreviewTab.vue'))
const ArtifactModal = defineAsyncComponent(() => import('./ArtifactModal.vue'))

const props = defineProps({
  previewFile: Object,
  isDark: Boolean,
  width: Number,
  selectedAgent: Object,
  allAgents: Array,
  ctxItems: Array,
  groupId: { type: String, default: 'default' },
})

const emit = defineEmits(['close', 'preview-file', 'open-media', 'tool-action', 'select-skill'])
const { t } = useI18n()

const activeTab = ref('workspace')
const viewingArtifact = ref(null)
const viewingTask = ref(null)
const msg = useMessage()
const mbox = useMessageBox()
const recycleBin = useRecycleBinStore()

// Auto-switch to preview tab when a file is selected
watch(
  () => props.previewFile,
  (file) => {
    if (file?.path) activeTab.value = 'preview'
  },
)

function openArtifactModal(payload) {
  if (payload?.artifact) {
    viewingArtifact.value = payload.artifact
    viewingTask.value = payload.task || null
    return
  }
  viewingArtifact.value = payload
  viewingTask.value = null
}

function closeArtifactModal() {
  viewingArtifact.value = null
  viewingTask.value = null
}

async function deleteArtifact(a) {
  if (!a?.id) return
  const confirmed = await mbox.confirm(() => ({
    title: t('workchat.workspace.deleteResult'),
    subtitle: t('workchat.workspace.moveToTrash'),
    message: t('workchat.workspace.deleteResultMessage', { name: a.title || t('workchat.artifacts.results') }),
    variant: 'danger',
    confirmText: t('workchat.workspace.moveToRecycleBin'),
    cancelText: t('workchat.common.cancel'),
  }))
  if (!confirmed) return
  const result = await recycleBin.trashArtifact(a.id)
  if (result.success) {
    viewingArtifact.value = null
    viewingTask.value = null
    window.dispatchEvent(new CustomEvent('reviva:artifacts-updated', { detail: { artifactId: a.id } }))
    msg.success(t('workchat.workspace.movedToRecycleBin'))
  } else {
    msg.error(result.error || t('workchat.workspace.deleteFailed'))
  }
}
</script>

<template>
  <div
    class="flex flex-col shrink-0 min-h-0 overflow-hidden"
    :class="isDark ? 'bg-d1' : 'bg-l1'"
    :style="{ width: width + 'px', borderLeft: `1px solid ${isDark ? '#2e2e3a' : '#dddcd9'}` }">
    <!-- Header: Tabs + Close -->
    <div
      class="h-10 flex items-center justify-between px-3 shrink-0"
      :class="isDark ? 'border-b border-d4' : 'border-b border-bdrL'">
      <div class="flex items-center gap-1">
        <button
          @click="activeTab = 'workspace'"
          class="px-3 py-1.5 rounded-md fs-body font-semibold transition-all duration-150"
          :class="
            activeTab === 'workspace'
              ? isDark
                ? 'text-brand-400 bg-brand-400/10 shadow-[0_1px_2px_rgba(108,138,255,0.08)]'
                : 'text-brand-500 bg-brand-50 shadow-sm'
              : isDark
                ? 'text-wt-sub hover:text-wt-main hover:bg-white/4'
                : 'text-lt-sub hover:text-lt-main hover:bg-l4'
          ">
          <svg-icon icon-class="wand-magic-sparkles" size="13" class="mr-0.5"/>
          {{ $t('workchat.workspace.tab') }}
        </button>
        <button
          @click="activeTab = 'preview'"
          class="px-3 py-1.5 rounded-md fs-body font-semibold transition-all duration-150"
          :class="
            activeTab === 'preview'
              ? isDark
                ? 'text-brand-400 bg-brand-400/10 shadow-[0_1px_2px_rgba(108,138,255,0.08)]'
                : 'text-brand-500 bg-brand-50 shadow-sm'
              : isDark
                ? 'text-wt-sub hover:text-wt-main hover:bg-white/4'
                : 'text-lt-sub hover:text-lt-main hover:bg-l4'
          ">
          <i class="ri-eye-line text-[13px] mr-0.5" />
          {{ $t('workchat.workspace.previewTab') }}
        </button>
      </div>
      <button
        @click="emit('close')"
        :title="$t('workchat.workspace.closeSidebar')"
        class="h-6 w-6 rounded flex items-center justify-center transition-colors"
        :class="
          isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'
        ">
        <i class="ri-close-line text-[18px]" />
      </button>
    </div>

    <!-- Tab content -->
    <PreviewTab
      v-if="activeTab === 'preview'"
      :preview-file="previewFile"
      :is-dark="isDark"
      @preview-file="(f) => emit('preview-file', f)"
      @open-media="(f) => emit('open-media', f)"
      @close="
        activeTab = 'workspace';
        emit('preview-file', null)
      " />
    <Suspense v-else>
      <WorkspaceTab
        :is-dark="isDark"
        :selected-agent="selectedAgent"
        :group-id="groupId"
        @view-artifact="openArtifactModal"
        @delete-artifact="deleteArtifact"
        @tool-action="(t) => emit('tool-action', t)"
        @select-skill="(skill) => emit('select-skill', skill)" />
      <template #fallback>
        <div role="status" class="flex-1 px-4 py-3 text-[13px]"
          :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.workspace.loading') }}</div>
      </template>
    </Suspense>
  </div>

  <!-- Artifact Modal (rendered outside panel so it's not clipped) -->
  <ArtifactModal
    v-if="viewingArtifact"
    :artifact="viewingArtifact"
    :task="viewingTask"
    :ctx-items="ctxItems || []"
    :is-dark="isDark"
    @close="closeArtifactModal"
    @delete="deleteArtifact" />
</template>
