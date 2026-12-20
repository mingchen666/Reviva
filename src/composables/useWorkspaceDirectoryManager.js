import { computed, onMounted, ref } from 'vue'
import { useSettingsStore } from '@/stores/settings'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import { t } from '@/i18n'

function failure(key, cause) {
  return { ok: false, key, error: cause?.error || cause?.message, errorCode: cause?.errorCode, errorParams: cause?.errorParams }
}

function dialog(action, params) {
  return {
    title: t(`settings.directory.${action}.title`),
    message: t(`settings.directory.${action}.message`, params),
    confirmText: t(`settings.directory.${action}.confirm`),
  }
}

export function useWorkspaceDirectoryManager() {
  const settingsStore = useSettingsStore()
  const messageBox = useMessageBox()

  const workspaceState = computed(() => settingsStore.workspaceState)
  const activeWorkspace = computed(() => workspaceState.value.activeWorkspace)
  const pendingWorkspace = computed(() => workspaceState.value.pendingWorkspace)
  const workspaces = computed(() => workspaceState.value.workspaces || [])
  const workDirRoot = computed(() => activeWorkspace.value?.rootPath || settingsStore.workDirRoot)
  const isReady = computed(() => !!activeWorkspace.value || settingsStore.isWorkspaceReady)

  const verifying = ref(false)
  const verifyResult = ref(null)
  const showChangeModeModal = ref(false)
  const showMigrateModal = ref(false)
  const showRestartPrompt = ref(false)
  const showRestartModal = ref(false)
  const requiresImmediateRestart = ref(false)
  const pendingNewPath = ref('')
  const pendingWorkspaceName = ref('')
  const migrating = ref(false)
  const migrateResult = ref(null)
  const restarting = ref(false)
  const cleaningMigration = ref(false)
  const canCleanupFailedMigration = computed(() => !!pendingNewPath.value && migrateResult.value?.ok === false)

  async function relaunchApp() {
    restarting.value = true
    try {
      const result = await window.electronAPI?.relaunch?.()
      if (result?.error) throw new Error(result.error)
    } catch (error) {
      restarting.value = false
      verifyResult.value = failure('restartFailed', error)
    }
  }

  function dismissRestartPrompt() {
    if (requiresImmediateRestart.value) return
    showRestartPrompt.value = false
    showRestartModal.value = false
  }

  function showRestartConfirmation({ required = false } = {}) {
    requiresImmediateRestart.value = required
    showRestartPrompt.value = true
    showRestartModal.value = true
  }

  function selectNewDir() {
    showChangeModeModal.value = true
  }

  function firstTimeSetup() {
    showChangeModeModal.value = true
  }

  async function chooseDirectory(action) {
    try {
      const result = await window.electronAPI?.workspace?.selectDirectory({ title: t(`native.workspace.${action}`) })
      if (!result || result.canceled) return ''
      if (result.error) verifyResult.value = failure('selectFailed', result)
      return result.path || ''
    } catch (error) {
      verifyResult.value = failure('selectFailed', error)
      return ''
    }
  }

  async function createIndependentWorkspace() {
    showChangeModeModal.value = false
    const rootPath = await chooseDirectory('create')
    if (!rootPath) return
    const name = await messageBox.prompt(() => ({
      ...dialog('create', { path: rootPath }),
      defaultValue: rootPath.replace(/[\\/]+$/, '').split(/[\\/]/).pop(),
      placeholder: t('settings.directory.create.name'),
    }))
    if (!name?.trim()) return
    try {
      const hadActiveWorkspace = !!activeWorkspace.value
      const result = await settingsStore.createWorkspace({ rootPath, name: name.trim() })
      if (!result?.success) {
        verifyResult.value = failure('createFailed', result)
        return
      }
      verifyResult.value = { ok: true, key: 'created', params: { path: rootPath } }
      showRestartConfirmation({ required: !hadActiveWorkspace })
    } catch (error) {
      verifyResult.value = failure('createFailed', error)
    }
  }

  async function openExistingWorkspace() {
    showChangeModeModal.value = false
    const rootPath = await chooseDirectory('open')
    if (!rootPath) return
    const confirmed = await messageBox.confirm(() => dialog('open', { path: rootPath }))
    if (!confirmed) return
    try {
      const hadActiveWorkspace = !!activeWorkspace.value
      const result = await settingsStore.openWorkspace({ rootPath })
      if (!result?.success) {
        verifyResult.value = failure('openFailed', result)
        return
      }
      verifyResult.value = { ok: true, key: result.pendingRestart ? 'opened' : 'alreadyActive' }
      if (result.pendingRestart) showRestartConfirmation({ required: !hadActiveWorkspace })
    } catch (error) {
      verifyResult.value = failure('openFailed', error)
    }
  }

  async function prepareMigration() {
    showChangeModeModal.value = false
    if (!activeWorkspace.value) return
    const rootPath = await chooseDirectory('migrate')
    if (!rootPath) return
    pendingNewPath.value = rootPath
    pendingWorkspaceName.value = t('settings.directory.migrate.copyName', { name: activeWorkspace.value.name })
    migrateResult.value = null
    showMigrateModal.value = true
  }

  async function confirmMigration() {
    migrating.value = true
    migrateResult.value = null
    try {
      const result = await settingsStore.migrateWorkspace({
        targetRoot: pendingNewPath.value,
        name: pendingWorkspaceName.value,
      })
      if (!result?.success) {
        migrateResult.value = failure('migrateFailed', result)
        return
      }
      verifyResult.value = { ok: true, key: 'migrated', params: { path: pendingNewPath.value } }
      showMigrateModal.value = false
      showRestartConfirmation()
    } catch (error) {
      migrateResult.value = failure('migrateFailed', error)
    } finally {
      migrating.value = false
    }
  }

  async function cleanupFailedMigration() {
    if (!canCleanupFailedMigration.value || cleaningMigration.value) return
    const confirmed = await messageBox.confirm(() => ({
      ...dialog('cleanup', { path: pendingNewPath.value }),
      variant: 'danger',
    }))
    if (!confirmed) return
    cleaningMigration.value = true
    try {
      const result = await settingsStore.cleanupFailedWorkspaceMigration(pendingNewPath.value)
      if (!result?.success) {
        migrateResult.value = failure('cleanupFailed', result)
        return
      }
      migrateResult.value = { ok: true, key: 'cleaned' }
      verifyResult.value = migrateResult.value
    } catch (error) {
      migrateResult.value = failure('cleanupFailed', error)
    } finally {
      cleaningMigration.value = false
    }
  }

  function cancelMigration() {
    if (migrating.value || cleaningMigration.value) return
    showMigrateModal.value = false
    pendingNewPath.value = ''
    migrateResult.value = null
  }

  async function switchWorkspace(workspace) {
    const confirmed = await messageBox.confirm(() => dialog('switch', { name: workspace.name, path: workspace.rootPath }))
    if (!confirmed) return
    try {
      const result = await settingsStore.switchWorkspace(workspace.id)
      if (!result?.success) {
        verifyResult.value = failure('switchFailed', result)
        return
      }
      showRestartConfirmation()
    } catch (error) {
      verifyResult.value = failure('switchFailed', error)
    }
  }

  async function cancelPendingSwitch() {
    try {
      const result = await settingsStore.cancelWorkspaceSwitch()
      if (result?.success) {
        requiresImmediateRestart.value = false
        showRestartPrompt.value = false
        showRestartModal.value = false
        verifyResult.value = { ok: true, key: 'canceled' }
      } else {
        verifyResult.value = failure('cancelFailed', result)
      }
    } catch (error) {
      verifyResult.value = failure('cancelFailed', error)
    }
  }

  async function verify() {
    verifying.value = true
    verifyResult.value = null
    try {
      const state = await settingsStore.loadWorkspaceState()
      if (state?.error) {
        verifyResult.value = failure('verifyFailed', state)
        return
      }
      const current = state?.activeWorkspace
      verifyResult.value = current?.available === false
        ? failure('verifyFailed', current)
        : { ok: !!current, key: current ? 'verified' : 'empty' }
    } catch (error) {
      verifyResult.value = failure('verifyFailed', error)
    } finally {
      verifying.value = false
    }
  }

  onMounted(async () => {
    try {
      const state = await settingsStore.loadWorkspaceState()
      if (state?.error) {
        verifyResult.value = failure('loadFailed', state)
        return
      }
      showRestartPrompt.value = !!state.pendingWorkspace
      requiresImmediateRestart.value = !!state.pendingWorkspace && !state.activeWorkspace
    } catch (error) {
      verifyResult.value = failure('loadFailed', error)
    }
  })

  return {
    workspaceState,
    activeWorkspace,
    pendingWorkspace,
    workspaces,
    workDirRoot,
    isReady,
    verifying,
    verifyResult,
    showChangeModeModal,
    showMigrateModal,
    showRestartPrompt,
    showRestartModal,
    requiresImmediateRestart,
    pendingNewPath,
    migrating,
    migrateResult,
    restarting,
    cleaningMigration,
    canCleanupFailedMigration,
    relaunchApp,
    dismissRestartPrompt,
    selectNewDir,
    firstTimeSetup,
    createIndependentWorkspace,
    openExistingWorkspace,
    prepareMigration,
    confirmMigration,
    cleanupFailedMigration,
    cancelMigration,
    switchWorkspace,
    cancelPendingSwitch,
    verify,
  }
}
