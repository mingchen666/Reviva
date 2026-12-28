<script setup>
import { ref, watch, computed, onMounted, onBeforeUnmount, defineAsyncComponent } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import { useRecycleBinStore } from '@/stores/recycleBin'
import { useSettingsStore } from '@/stores/settings'
import { useTasksStore } from '@/stores/tasks'
import { GENERATION_TASK_TOOL_IDS } from '@/config/creationTools'
import BuiltinTools from './BuiltinTools.vue'
import ArtifactList from './ArtifactList.vue'

// Async import: the skills panel chunk is only loaded when it is visible
const AgentSkills = defineAsyncComponent(() => import('./AgentSkills.vue'))

const props = defineProps({
  isDark: Boolean,
  selectedAgent: Object,
  groupId: { type: String, default: 'default' },
})

const emit = defineEmits(['view-artifact', 'delete-artifact', 'tool-action', 'select-skill'])
const { t: translate } = useI18n()

const artifacts = ref([])
const tasks = ref([])
const refreshingResults = ref(false)
let refreshRequestId = 0
const TASK_TOOLS = GENERATION_TASK_TOOL_IDS
const msg = useMessage()
const mbox = useMessageBox()
const recycleBin = useRecycleBinStore()
const settingsStore = useSettingsStore()
const showAgentSkills = computed(() => settingsStore.agentSkillsPanelEnabled === true)

async function refreshResults() {
  const requestId = ++refreshRequestId
  const groupId = props.groupId
  refreshingResults.value = true
  try {
    const [nextArtifacts, nextTasks] = await Promise.all([
      window.electronAPI?.db?.artifacts?.listByGroup?.(groupId) || Promise.resolve([]),
      window.electronAPI?.db?.tasks?.listByGroup?.(groupId, TASK_TOOLS) || Promise.resolve([]),
    ])
    if (requestId !== refreshRequestId || groupId !== props.groupId) return
    artifacts.value = Array.isArray(nextArtifacts) ? nextArtifacts : []
    tasks.value = Array.isArray(nextTasks) ? nextTasks : []
  } catch (e) {
    if (requestId === refreshRequestId) console.error('[WorkspaceTab] refreshResults error:', e)
  } finally {
    if (requestId === refreshRequestId) refreshingResults.value = false
  }
}

function taskArtifactIds(t) {
  const ids = []
  if (t?.artifact_id) ids.push(t.artifact_id)
  if (Array.isArray(t?.params?.artifactIds)) ids.push(...t.params.artifactIds)
  return [...new Set(ids.filter(Boolean))]
}

function taskArtifacts(t) {
  const ids = taskArtifactIds(t)
  return artifacts.value.filter((a) => ids.includes(a.id))
}

function clonePlain(value, fallback) {
  try {
    return JSON.parse(JSON.stringify(value ?? fallback))
  } catch {
    return fallback
  }
}

function taskSnapshot(t) {
  return clonePlain(t, {})
}

function onTaskProgress(d) {
  const idx = tasks.value.findIndex((t) => t.id === d.taskId)
  if (idx >= 0) {
    if (!['running', 'pending'].includes(tasks.value[idx].status)) return
    tasks.value[idx] = { ...tasks.value[idx], progress: d.progress, result: d.message, status: 'running' }
  } else {
    refreshResults()
  }
}

function onTaskCompleted(d) {
  window.dispatchEvent(new CustomEvent('reviva:artifacts-created', { detail: d || {} }))
}

function onTaskCancelled(d) {
  const cached = useTasksStore()
  if (cached.loaded) cached.loadFromDb()
  const task = tasks.value.find(t => t.id === d.taskId)
  if (task) Object.assign(task, { status: 'cancelled', result: '', error: d.error, progress: 0 })
  refreshResults()
}

function onTaskFailed(d) {
  const idx = tasks.value.findIndex((t) => t.id === d.taskId)
  if (idx >= 0) {
    tasks.value[idx] = { ...tasks.value[idx], status: 'failed', error: d.error, progress: 0 }
  } else {
    refreshResults()
  }
}

function onLegacyWindowEvent(e) {
  if (!e?.detail?.groupId || e.detail.groupId === props.groupId) {
    refreshResults()
  }
}

onMounted(() => {
  refreshResults()
  window.electronAPI?.genTasks?.onProgress?.(onTaskProgress)
  window.electronAPI?.genTasks?.onCompleted?.(onTaskCompleted)
  window.electronAPI?.genTasks?.onCancelled?.(onTaskCancelled)
  window.electronAPI?.genTasks?.onFailed?.(onTaskFailed)
  window.addEventListener('reviva:gen-task-created', refreshResults)
  window.addEventListener('reviva:artifacts-created', onLegacyWindowEvent)
  window.addEventListener('reviva:artifacts-updated', refreshResults)
})

watch(() => props.groupId, refreshResults)

onBeforeUnmount(() => {
  refreshRequestId += 1
  window.electronAPI?.genTasks?.removeListeners?.()
  window.removeEventListener('reviva:gen-task-created', refreshResults)
  window.removeEventListener('reviva:artifacts-created', onLegacyWindowEvent)
  window.removeEventListener('reviva:artifacts-updated', refreshResults)
})

async function cancelTask(t) {
  if (!window.electronAPI?.genTasks?.cancel) return
  await window.electronAPI.genTasks.cancel(t.id)
  await refreshResults()
}

async function dismissTask(t) {
  if (!window.electronAPI?.db?.tasks?.delete) return
  const confirmed = await mbox.confirm(() => ({
    title: translate('workchat.workspace.deleteTask'),
    subtitle: translate('workchat.workspace.deleteTaskSubtitle'),
    message: translate('workchat.workspace.deleteResultMessage', { name: t.name || translate('workchat.workspace.taskName') }),
    variant: 'danger',
    confirmText: translate('workchat.common.delete'),
    cancelText: translate('workchat.common.cancel'),
  }))
  if (!confirmed) return
  await window.electronAPI.db.tasks.delete(t.id)
  refreshResults()
}

async function renameArtifact(a) {
  if (!a?.id || !window.electronAPI?.db?.artifacts?.update) return
  const title = await mbox.prompt(() => ({
    title: translate('workchat.workspace.renameArtifact'),
    message: translate('workchat.workspace.newArtifactName'),
    value: a.title || '',
    placeholder: translate('workchat.workspace.artifactName'),
    confirmText: translate('workchat.common.confirm'),
    cancelText: translate('workchat.common.cancel'),
  }))
  const nextTitle = title?.trim()
  if (!nextTitle || nextTitle === a.title) return
  await window.electronAPI.db.artifacts.update(a.id, { title: nextTitle })
  window.dispatchEvent(new CustomEvent('reviva:artifacts-updated', { detail: { artifactId: a.id } }))
  msg.success(translate('workchat.workspace.renamed'))
}

async function renameTask(t) {
  if (!t?.id || !window.electronAPI?.db?.tasks?.update) return
  const name = await mbox.prompt(() => ({
    title: translate('workchat.workspace.renameArtifact'),
    message: translate('workchat.workspace.newArtifactName'),
    value: t.name || '',
    placeholder: translate('workchat.workspace.artifactName'),
    confirmText: translate('workchat.common.confirm'),
    cancelText: translate('workchat.common.cancel'),
  }))
  const nextName = name?.trim()
  if (!nextName || nextName === t.name) return
  await window.electronAPI.db.tasks.update(t.id, { name: nextName })
  const linked = taskArtifacts(t)
  if (linked.length === 1 && window.electronAPI?.db?.artifacts?.update) {
    await window.electronAPI.db.artifacts.update(linked[0].id, { title: nextName })
  }
  refreshResults()
  msg.success(translate('workchat.workspace.renamed'))
}

async function deleteTaskResults(t) {
  const linked = taskArtifacts(t)
  if (!linked.length) {
    await dismissTask(t)
    return
  }
  const confirmed = await mbox.confirm(() => ({
    title: translate('workchat.workspace.deleteResult'),
    subtitle: translate('workchat.workspace.moveToTrash'),
    message: translate('workchat.workspace.deleteResultWithArtifacts', { name: t.name || translate('workchat.artifacts.results'), count: linked.length }),
    variant: 'danger',
    confirmText: translate('workchat.workspace.moveToRecycleBin'),
    cancelText: translate('workchat.common.cancel'),
  }))
  if (!confirmed) return
  let fullTask = t
  try {
    fullTask = await window.electronAPI?.db?.tasks?.get?.(t.id) || t
  } catch { /* keep the available summary snapshot as a safe fallback */ }
  const results = []
  for (const artifact of linked) {
    results.push(await recycleBin.trashArtifact(artifact.id, { title: t.name, task: taskSnapshot(fullTask) }))
  }
  const failed = results.filter((r) => !r.success)
  if (failed.length) {
    refreshResults()
    msg.error(failed[0].error || translate('workchat.workspace.deleteFailed'))
    return
  }
  if (window.electronAPI?.db?.tasks?.delete) {
    await window.electronAPI.db.tasks.delete(t.id)
  }
  refreshResults()
  msg.success(translate('workchat.workspace.movedToRecycleBin'))
}

async function viewArtifactDetail(payload) {
  const summary = payload?.artifact || payload
  if (!summary?.id) return
  try {
    const fullArtifact = await window.electronAPI?.db?.artifacts?.get?.(summary.id)
    if (!fullArtifact) {
      msg.error(translate('workchat.workspace.notFound'))
      return
    }
    emit('view-artifact', payload?.artifact
      ? { ...payload, artifact: fullArtifact }
      : fullArtifact)
  } catch (error) {
    console.error('[WorkspaceTab] load artifact detail error:', error)
    msg.error(error.message || translate('workchat.workspace.loadFailed'))
  }
}
</script>

<template>
  <div class="flex-1 flex flex-col overflow-hidden min-h-0">
    <div class="flex-1 flex flex-col overflow-hidden min-h-0">
      <BuiltinTools :is-dark="isDark" @tool-action="(t) => emit('tool-action', t)" />
      <AgentSkills
        v-if="showAgentSkills"
        :is-dark="isDark"
        :selected-agent="selectedAgent"
        @select-skill="(skill) => emit('select-skill', skill)" />
      <ArtifactList
        :is-dark="isDark"
        :artifacts="artifacts"
        :tasks="tasks"
        :refreshing="refreshingResults"
        @refresh="refreshResults"
        @view-artifact="viewArtifactDetail"
        @delete-artifact="(a) => emit('delete-artifact', a)"
        @rename-artifact="renameArtifact"
        @rename-task="renameTask"
        @delete-task-results="deleteTaskResults"
        @cancel-task="cancelTask"
        @dismiss-task="dismissTask" />
    </div>
  </div>
</template>
