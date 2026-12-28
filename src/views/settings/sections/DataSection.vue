<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useSettingsStore } from '@/stores/settings'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import { setShortcutBindings } from '@/config/shortcuts'

const appStore = useAppStore()
const ss = useSettingsStore()
const isDark = computed(() => appStore.isDark)
const msg = useMessage()
const mbox = useMessageBox()
const { t } = useI18n({ useScope: 'global' })

const cacheSize = ref('--')
const tempSize = ref('--')
const dataSize = ref('--')
const sizeLoading = ref(true)
const sizeError = ref('')
const cacheClearLoading = ref(false)
const tempClearLoading = ref(false)
const resetConfirm = ref(false)
const cacheClearConfirm = ref(false)
const tempClearConfirm = ref(false)
const backupLoadingMode = ref('')
const backupResult = ref(null)
const backupError = ref('')
const restoreLoading = ref(false)
const configLoadingMode = ref('')
const transferModal = ref(false)
const transferLoading = ref(false)
const transferError = ref('')
const transferSummary = ref(null)
const transferResult = ref(null)
const includeTransferCredentials = ref(true)
const selectedTransferCategories = ref(['providers', 'settings', 'conversations', 'notes', 'memories', 'usage'])
const transferCategories = computed(() => [
  { id: 'providers', icon: 'ri-cloud-line', iconClass: 'text-brand-400' },
  { id: 'settings', icon: 'ri-settings-3-line', iconClass: 'text-violet-400' },
  { id: 'conversations', icon: 'ri-chat-3-line', iconClass: 'text-sky-400' },
  { id: 'notes', icon: 'ri-sticky-note-line', iconClass: 'text-emerald-400' },
  { id: 'memories', icon: 'ri-lightbulb-line', iconClass: 'text-amber-400' },
  { id: 'usage', icon: 'ri-bar-chart-2-line', iconClass: 'text-cyan-400' },
].map(item => ({
  ...item,
  label: t(`settings.data.categories.${item.id}.label`),
  description: t(`settings.data.categories.${item.id}.description`),
})))

function fmtSize(bytes) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB'
}

async function loadDataMetrics() {
  const api = window.electronAPI
  if (!api?.getDataSize || !api?.getCacheSize || !api?.getTempSize) {
    sizeError.value = t('settings.data.metrics.unsupported')
    dataSize.value = t('settings.data.metrics.failed')
    cacheSize.value = t('settings.data.metrics.failed')
    tempSize.value = t('settings.data.metrics.failed')
    sizeLoading.value = false
    return
  }
  sizeLoading.value = true
  sizeError.value = ''
  try {
    const [dataResult, cacheResult, tempResult] = await Promise.all([
      api.getDataSize(),
      api.getCacheSize(),
      api.getTempSize(),
    ])
    if (!dataResult?.success) throw new Error(dataResult?.error || t('settings.data.metrics.dataFailed'))
    if (!cacheResult?.success) throw new Error(cacheResult?.error || t('settings.data.metrics.cacheFailed'))
    if (!tempResult?.success) throw new Error(tempResult?.error || t('settings.data.metrics.tempFailed'))
    dataSize.value = dataResult.data.total
    cacheSize.value = cacheResult.data.formatted
    tempSize.value = tempResult.data.formatted
  } catch (err) {
    sizeError.value = err.message || t('settings.data.metrics.failed')
    dataSize.value = t('settings.data.metrics.failed')
    cacheSize.value = t('settings.data.metrics.failed')
    tempSize.value = t('settings.data.metrics.failed')
  } finally {
    sizeLoading.value = false
  }
}

async function openDataDir() {
  if (!window.electronAPI?.openPath || !ss.workDirRoot) return
  const result = await window.electronAPI.openPath(ss.workDirRoot)
  if (result && result.success === false) {
    console.warn('Open workspace root failed:', result.error)
  }
}

async function clearCache() {
  cacheClearConfirm.value = false
  cacheClearLoading.value = true
  try {
    if (!window.electronAPI?.clearCache) throw new Error(t('settings.data.metrics.cacheUnsupported'))
    const result = await window.electronAPI.clearCache()
    if (!result?.success) throw new Error(result?.error || t('settings.data.metrics.cacheClearFailed'))
    await loadDataMetrics()
    msg.success(t('settings.data.metrics.cacheCleared', { size: fmtSize(result.data?.clearedBytes || 0) }), {
      title: t('settings.data.metrics.cacheClearComplete'),
      duration: 3200,
    })
  } catch (err) {
    msg.error(err.message || t('settings.data.metrics.cacheClearFailed'), { title: t('settings.data.metrics.clearFailed'), duration: 5000 })
  } finally {
    cacheClearLoading.value = false
  }
}

async function clearTempFiles() {
  tempClearConfirm.value = false
  tempClearLoading.value = true
  try {
    if (!window.electronAPI?.clearTempFiles) throw new Error(t('settings.data.metrics.tempUnsupported'))
    const result = await window.electronAPI.clearTempFiles()
    if (!result?.success) throw new Error(result?.error || t('settings.data.metrics.tempClearFailed'))
    await loadDataMetrics()
    msg.success(t('settings.data.metrics.tempCleared', { size: fmtSize(result.data?.clearedBytes || 0) }), {
      title: t('settings.data.metrics.tempClearComplete'),
      duration: 3200,
    })
  } catch (err) {
    msg.error(err.message || t('settings.data.metrics.tempClearFailed'), { title: t('settings.data.metrics.clearFailed'), duration: 5000 })
  } finally {
    tempClearLoading.value = false
  }
}

function downloadJson(data, fileName) {
  const json = JSON.stringify(data, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

async function exportConfig() {
  if (!window.electronAPI?.exportSettings) return
  configLoadingMode.value = 'export'
  try {
    const result = await window.electronAPI.exportSettings()
    if (!result?.success) throw new Error(result?.error || t('settings.data.config.exportFailed'))
    downloadJson(result.data, `reviva-settings-${new Date().toISOString().slice(0, 10)}.json`)
    msg.success(t('settings.data.config.exported'), { title: t('settings.data.config.exportComplete'), duration: 3200 })
  } catch (err) {
    msg.error(err.message || t('settings.data.config.exportFailed'), { title: t('settings.data.transfer.titleFailed'), duration: 5000 })
  } finally {
    configLoadingMode.value = ''
  }
}

async function openTransferModal() {
  transferModal.value = true
  transferError.value = ''
  transferResult.value = null
  transferSummary.value = null
  includeTransferCredentials.value = true
  selectedTransferCategories.value = transferCategories.value.map(item => item.id)
  if (!window.electronAPI?.dataTransfer?.getSummary) return
  try {
    const result = await window.electronAPI.dataTransfer.getSummary()
    if (!result?.success) throw new Error(result?.error || t('settings.data.transfer.summaryFailed'))
    transferSummary.value = result.data
  } catch (err) {
    transferError.value = err.message || t('settings.data.transfer.summaryFailed')
  }
}

function toggleTransferCategory(id) {
  const selected = new Set(selectedTransferCategories.value)
  if (selected.has(id)) selected.delete(id)
  else selected.add(id)
  selectedTransferCategories.value = transferCategories.value.map(item => item.id).filter(item => selected.has(item))
}

function transferCount(id) {
  const summary = transferSummary.value?.[id]
  if (!summary) return t('settings.data.transfer.countLoading')
  return t('settings.data.transfer.count', { count: summary.count ?? 0 })
}

async function exportToApp() {
  if (!selectedTransferCategories.value.length) {
    transferError.value = t('settings.data.transfer.selectOne')
    return
  }
  if (!window.electronAPI?.dataTransfer?.export) return
  transferLoading.value = true
  transferError.value = ''
  try {
    const result = await window.electronAPI.dataTransfer.export({
      // Refs deeply proxy arrays; Electron IPC cannot structured-clone a Vue Proxy.
      categories: [...selectedTransferCategories.value],
      includeCredentials: includeTransferCredentials.value,
    })
    if (result?.canceled) return
    if (!result?.success) throw new Error(result?.error || t('settings.data.transfer.exportFailed'))
    transferResult.value = result.data
    transferModal.value = false
    if (result.data.credentialCount > 0) {
      msg.warning(t('settings.data.transfer.exportedWithCredentials', { fileName: result.data.fileName, count: result.data.credentialCount }), { title: t('settings.data.transfer.titleDone'), duration: 6500 })
    } else {
      msg.success(t('settings.data.transfer.exported', { fileName: result.data.fileName }), { title: t('settings.data.transfer.titleDone'), duration: 4500 })
    }
  } catch (err) {
    transferError.value = err.message || t('settings.data.transfer.exportFailed')
    msg.error(transferError.value, { title: t('settings.data.transfer.titleFailed'), duration: 5200 })
  } finally {
    transferLoading.value = false
  }
}

async function revealTransfer() {
  const filePath = transferResult.value?.path
  if (filePath && window.electronAPI?.showItemInFolder) await window.electronAPI.showItemInFolder(filePath)
}

async function applyImportedRuntimeSettings(importedKeys = []) {
  const api = window.electronAPI
  const keys = new Set(importedKeys)
  const jobs = []
  const enqueue = callback => jobs.push(Promise.resolve().then(callback))
  if (keys.has('autoStart') && api?.setStartup) enqueue(() => api.setStartup(ss.autoStart))
  if (keys.has('minimizeToTray') && api?.setMinimizeToTray) enqueue(() => api.setMinimizeToTray(ss.minimizeToTray))
  if (keys.has('trayIcon') && api?.setTrayIcon) enqueue(() => api.setTrayIcon(ss.trayIcon))
  if (keys.has('singleInstance') && api?.setSingleInstance) enqueue(() => api.setSingleInstance(ss.singleInstance))
  if (keys.has('shortcutBindings') && api?.db?.settings && api?.shortcuts?.register) {
    enqueue(async () => {
      const shortcutBindings = await api.db.settings.get('shortcutBindings')
      if (!shortcutBindings || typeof shortcutBindings !== 'object') {
        return { ok: false, error: t('settings.data.config.shortcutUnavailable') }
      }
      const result = await api.shortcuts.register(shortcutBindings)
      // Keep renderer shortcuts (app actions and input bindings) in sync with
      // a full settings import without requiring a reload.
      if (result?.ok !== false && !result?.failed?.length) setShortcutBindings(shortcutBindings)
      return result
    })
  }
  const results = await Promise.allSettled(jobs)
  return results.some(item => item.status === 'rejected'
    || item.value?.ok === false
    || item.value?.failed?.length)
}

async function importConfig() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json'
  input.onchange = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    configLoadingMode.value = 'import'
    try {
      const text = await file.text()
      const data = JSON.parse(text)
      if (!window.electronAPI?.importSettings) return
      const result = await window.electronAPI.importSettings(data)
      if (!result?.success) throw new Error(result?.error || t('settings.data.config.importFailed'))
      await ss.loadFromDb()
      ss.applyAccentColor()
      ss.applyThemeMode()
      const hasRuntimeWarning = await applyImportedRuntimeSettings(result.data?.importedKeys || [])
      if (hasRuntimeWarning) {
        msg.warning(t('settings.data.config.importRuntimeWarning'), {
          title: t('settings.data.config.importComplete'),
          duration: 5200,
        })
      } else {
        msg.success(t('settings.data.config.importedCount', { count: result.data?.importedCount ?? 0 }), {
          title: result.data?.legacy ? t('settings.data.config.legacyImportComplete') : t('settings.data.config.importComplete'),
          duration: 3800,
        })
      }
    } catch (err) {
      console.error('Import failed:', err)
      msg.error(err.message || t('settings.data.config.importFailed'), { title: t('settings.data.transfer.titleFailed'), duration: 5200 })
    } finally {
      configLoadingMode.value = ''
    }
  }
  input.click()
}

async function createBackup(mode) {
  if (!window.electronAPI?.backup?.create) return
  backupLoadingMode.value = mode
  backupResult.value = null
  backupError.value = ''
  try {
    const result = await window.electronAPI.backup.create({ mode })
    if (result?.canceled) return
    if (!result?.success) throw new Error(result?.error || t('settings.data.backup.failed'))
    backupResult.value = result.data
    if (result.data.missingNoteFiles?.length) {
      const files = result.data.missingNoteFiles
      backupError.value = t('settings.data.backup.missingNotes', { count: files.length, path: files[0] })
      msg.warning(backupError.value, { duration: 8000 })
      await loadDataMetrics()
      return
    }
    msg.success(t('settings.data.backup.createdToast', { fileName: result.data.fileName }), {
      title: t('settings.data.backup.complete'),
      duration: 4200,
    })
    await loadDataMetrics()
  } catch (err) {
    backupError.value = err.message || t('settings.data.backup.failed')
    msg.error(backupError.value, {
      title: t('settings.data.backup.failed'),
      duration: 5200,
    })
  } finally {
    backupLoadingMode.value = ''
  }
}

async function revealBackup() {
  const filePath = backupResult.value?.path
  if (!filePath || !window.electronAPI?.showItemInFolder) return
  await window.electronAPI.showItemInFolder(filePath)
}

async function restoreBackup() {
  const confirmed = await mbox.confirm({
    title: t('settings.data.backup.restoreTitle'),
    subtitle: t('settings.data.backup.restoreSubtitle'),
    message: t('settings.data.backup.restoreWarning'),
    variant: 'warning',
    confirmText: t('settings.data.backup.restoreConfirm'),
    cancelText: t('settings.data.backup.restoreCancel'),
  })
  if (!confirmed) return
  restoreLoading.value = true
  backupError.value = ''
  try {
    const result = await window.electronAPI?.backup?.prepareRestore?.()
    if (result?.canceled) return
    if (!result?.success) throw new Error(result?.error || t('settings.data.backup.restoreFailed'))
    msg.success(t('settings.data.backup.restoreValidated') + ' ' + result.data.safetyBackupPath, { title: t('settings.data.backup.restoreReady'), duration: 3000 })
    await window.electronAPI?.relaunch?.()
  } catch (err) {
    backupError.value = err?.message || t('settings.data.backup.restoreFailed')
    msg.error(backupError.value, { title: t('settings.data.backup.restoreErrorTitle'), duration: 6000 })
  } finally {
    restoreLoading.value = false
  }
}

async function resetSettings() {
  resetConfirm.value = false
  const defaults = {
    themeMode: 'light', accentColor: 'brand', customAccentHex: '#4A6CFF',
    fontSize: 'medium', langPref: 'zh', animations: true, reducedMotion: false,
    answerStyle: 'default', conflictStrategy: 'ask', chatNavigationEnabled: true, chatNavigationStyle: 'directory',
    proxyMode: 'system', proxyType: 'http', proxyHost: '127.0.0.1', proxyPort: '7890',
    proxyAuth: false, proxyUser: '', proxyPass: '',
    maxIter: 100, maxTaskMin: 5, searchLimit: 30, fileOpLimit: 30,
    toolCallLimit: 0, modelCallLimit: 0,
    loopGuard: true, auditDays: 30, pathRedact: true,
    notifyTaskDone: false, notifyTaskFailed: false, notifySound: false, notifySoundType: 'complete', notifyDND: false,
    autoStart: false, minimizeToTray: true, trayIcon: true, singleInstance: true,
  }
  for (const [key, value] of Object.entries(defaults)) {
    await ss.savePreference(key, value)
  }
}

onMounted(async () => {
  loadDataMetrics()
  const result = await window.electronAPI?.backup?.getRestoreResult?.()
  if (result?.data?.success) {
    msg.success(t('settings.data.backup.restored', { fileName: result.data.sourceFileName || t('settings.data.backup.archive') }), { title: t('settings.data.backup.restoredTitle'), duration: 6000 })
  } else if (result?.data && result.data.success === false) {
    backupError.value = [result.data.error || t('settings.data.backup.restoreFailedTitle'),
      result.data.rolledBack && t('settings.data.backup.rolledBack'),
      result.data.safetyBackupPath && t('settings.data.backup.safetyPath', { path: result.data.safetyBackupPath }),
    ].filter(Boolean).join(' ')
    msg.error(backupError.value, { title: t('settings.data.backup.restoreNotComplete'), duration: 8000 })
  }
})
</script>

<template>
  <div class="max-w-6xl mx-auto px-6 lg:px-8 py-6 space-y-5">
    <!-- Local Data -->
    <div class="rounded-xl p-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-2 mb-3">
        <i class="ri-hard-drive-2-line text-emerald-400 text-[14px]" />
        <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.metrics.localData') }}</span>
      </div>
      <div class="grid grid-cols-3 gap-3 mb-3">
        <div class="rounded-lg p-3" :class="isDark ? 'bg-d0 border border-d4' : 'bg-l2 border border-bdrF'">
          <div class="text-[10px] font-medium mb-1" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.data.metrics.dataSize') }}</div>
          <div v-if="sizeLoading" class="h-4 w-20 rounded animate-pulse" :class="isDark ? 'bg-d4' : 'bg-l4'" />
          <div v-else class="text-[16px] font-bold leading-none" :class="sizeError ? (isDark ? 'text-red-400' : 'text-red-500') : (isDark ? 'text-wt-main' : 'text-lt-main')">{{ dataSize }}</div>
        </div>
        <div class="rounded-lg p-3" :class="isDark ? 'bg-d0 border border-d4' : 'bg-l2 border border-bdrF'">
          <div class="text-[10px] font-medium mb-1" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.data.metrics.cache') }}</div>
          <div v-if="sizeLoading" class="h-4 w-16 rounded animate-pulse" :class="isDark ? 'bg-d4' : 'bg-l4'" />
          <div v-else class="text-[16px] font-bold leading-none" :class="sizeError ? (isDark ? 'text-red-400' : 'text-red-500') : (isDark ? 'text-wt-main' : 'text-lt-main')">{{ cacheSize }}</div>
        </div>
        <div class="rounded-lg p-3" :class="isDark ? 'bg-d0 border border-d4' : 'bg-l2 border border-bdrF'">
          <div class="text-[10px] font-medium mb-1" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.data.metrics.temp') }}</div>
          <div v-if="sizeLoading" class="h-4 w-12 rounded animate-pulse" :class="isDark ? 'bg-d4' : 'bg-l4'" />
          <div v-else class="text-[16px] font-bold leading-none" :class="sizeError ? (isDark ? 'text-red-400' : 'text-red-500') : (isDark ? 'text-wt-main' : 'text-lt-main')">{{ tempSize }}</div>
        </div>
      </div>
      <div v-if="sizeError" class="mb-2 flex items-center gap-1.5 text-[10px]" :class="isDark ? 'text-red-400' : 'text-red-500'">
        <i class="ri-error-warning-line text-[11px]" />
        <span>{{ sizeError }}</span>
      </div>
      <div class="space-y-1">
        <button @click="openDataDir" :disabled="!ss.workDirRoot" class="row w-full flex items-center gap-3 py-2.5 px-2 rounded-lg text-left transition-colors disabled:opacity-45 disabled:cursor-not-allowed" :class="isDark ? 'hover:bg-white/4' : 'hover:bg-l4'">
          <i class="ri-folder-open-line text-[14px]" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.metrics.openRoot') }}</div>
            <div class="text-[10px] font-mono truncate" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ ss.workDirRoot || t('settings.data.metrics.notConfigured') }}</div>
          </div>
          <i class="ri-arrow-right-up-line text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
        </button>
        <button @click="cacheClearConfirm = true" :disabled="cacheClearLoading" class="row w-full flex items-center gap-3 py-2.5 px-2 rounded-lg text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed" :class="isDark ? 'hover:bg-white/4' : 'hover:bg-l4'">
          <i class="ri-delete-bin-line text-[14px] text-amber-400" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.metrics.clearCache') }}</div>
            <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.data.metrics.clearCacheDescription') }}</div>
          </div>
          <i v-if="cacheClearLoading" class="ri-loader-4-line text-[12px] animate-spin" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <span v-else class="ctx-pill" :class="isDark ? 'bg-d4 text-wt-dim border border-bdr' : 'bg-l4 text-lt-aux border border-bdrF'">{{ cacheSize }}</span>
        </button>
        <button @click="tempClearConfirm = true" :disabled="tempClearLoading" class="row w-full flex items-center gap-3 py-2.5 px-2 rounded-lg text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed" :class="isDark ? 'hover:bg-white/4' : 'hover:bg-l4'">
          <i class="ri-folder-reduce-line text-[14px] text-cyan-400" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.metrics.clearTemp') }}</div>
            <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.data.metrics.clearTempDescription') }}</div>
          </div>
          <i v-if="tempClearLoading" class="ri-loader-4-line text-[12px] animate-spin" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <span v-else class="ctx-pill" :class="isDark ? 'bg-d4 text-wt-dim border border-bdr' : 'bg-l4 text-lt-aux border border-bdrF'">{{ tempSize }}</span>
        </button>
      </div>
    </div>

    <!-- Export & Backup -->
    <div class="rounded-xl p-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-2 mb-1">
        <i class="ri-download-cloud-line text-brand-400 text-[14px]" />
        <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.config.title') }}</span>
      </div>
      <p class="text-[11px] mb-3" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.data.config.description') }}</p>
      <div class="grid grid-cols-2 gap-2">
        <button @click="exportConfig" :disabled="!!configLoadingMode" class="row flex items-center gap-3 py-3 px-3 rounded-lg text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed" :class="isDark ? 'bg-d0 border border-d4 hover:border-brand-400/30' : 'bg-l2 border border-bdrF hover:border-brand-200'">
          <i class="ri-archive-line text-[16px] text-brand-400" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] font-bold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.config.export') }}</div>
            <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.data.config.exportDescription') }}</div>
          </div>
          <i v-if="configLoadingMode === 'export'" class="ri-loader-4-line text-[12px] animate-spin" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <i v-else class="ri-download-line text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
        </button>
        <button @click="importConfig" :disabled="!!configLoadingMode" class="row flex items-center gap-3 py-3 px-3 rounded-lg text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed" :class="isDark ? 'bg-d0 border border-d4 hover:border-emerald-400/30' : 'bg-l2 border border-bdrF hover:border-emerald-200'">
          <i class="ri-upload-cloud-line text-[16px] text-emerald-400" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] font-bold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.config.import') }}</div>
            <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.data.config.importDescription') }}</div>
          </div>
          <i v-if="configLoadingMode === 'import'" class="ri-loader-4-line text-[12px] animate-spin" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <i v-else class="ri-folder-open-line text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
        </button>
      </div>
      <div class="mt-3 pt-3 flex items-center gap-2 text-[10px]" :class="isDark ? 'text-wt-dim border-t border-d4' : 'text-lt-aux border-t border-bdrF'">
        <i class="ri-error-warning-line text-amber-400 text-[11px]" />
        <span>{{ t('settings.data.config.credentialWarning') }}</span>
      </div>
    </div>

    <!-- Cross-device export -->
    <div class="rounded-xl p-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-2 mb-1">
        <i class="ri-smartphone-line text-violet-400 text-[14px]" />
        <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.transfer.title') }}</span>
      </div>
      <p class="text-[11px] mb-3" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.data.transfer.description') }}</p>
      <button @click="openTransferModal" :disabled="!!transferLoading" class="row w-full flex items-center gap-3 py-3 px-3 rounded-lg text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed" :class="isDark ? 'bg-d0 border border-d4 hover:border-violet-400/30' : 'bg-l2 border border-bdrF hover:border-violet-200'">
        <i class="ri-export-line text-[16px] text-violet-400" />
        <div class="flex-1 min-w-0">
          <div class="text-[12px] font-bold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.transfer.button') }}</div>
          <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.data.transfer.buttonDescription') }}</div>
        </div>
        <i class="ri-arrow-right-line text-[13px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
      </button>
      <div v-if="transferResult" class="mt-3 pt-3 flex items-center gap-2 text-[10px]" :class="isDark ? 'text-wt-dim border-t border-d4' : 'text-lt-aux border-t border-bdrF'">
        <i class="ri-checkbox-circle-line text-emerald-400 text-[11px]" />
        <span class="flex-1 min-w-0 truncate">{{ t('settings.data.transfer.generated', { fileName: transferResult.fileName, size: fmtSize(transferResult.size) }) }}</span>
        <button @click="revealTransfer" class="px-2 py-1 rounded-md font-medium" :class="isDark ? 'bg-d4 text-wt-sub hover:bg-white/8' : 'bg-l4 text-lt-sub hover:bg-l5'">{{ t('settings.data.transfer.locate') }}</button>
      </div>
    </div>

    <!-- Data Backup -->
    <div class="rounded-xl p-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-2 mb-1">
        <i class="ri-safe-2-line text-cyan-400 text-[14px]" />
        <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.backup.title') }}</span>
      </div>
      <p class="text-[11px] mb-3" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.data.backup.description') }}</p>
      <div class="grid gap-2" style="grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));">
        <button @click="createBackup('full')" :disabled="!!backupLoadingMode" class="row flex items-center gap-3 py-3 px-3 rounded-lg text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed" :class="isDark ? 'bg-d0 border border-d4 hover:border-cyan-400/30' : 'bg-l2 border border-bdrF hover:border-cyan-200'">
          <i class="ri-database-2-line text-[16px] text-cyan-400" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] font-bold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.backup.full') }}</div>
            <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.data.backup.fullDescription') }}</div>
          </div>
          <i v-if="backupLoadingMode === 'full'" class="ri-loader-4-line text-[12px] animate-spin" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <i v-else class="ri-download-line text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
        </button>
        <button @click="createBackup('compact')" :disabled="!!backupLoadingMode" class="row flex items-center gap-3 py-3 px-3 rounded-lg text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed" :class="isDark ? 'bg-d0 border border-d4 hover:border-emerald-400/30' : 'bg-l2 border border-bdrF hover:border-emerald-200'">
          <i class="ri-filter-3-line text-[16px] text-emerald-400" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] font-bold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.backup.compact') }}</div>
            <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.data.backup.compactDescription') }}</div>
          </div>
          <i v-if="backupLoadingMode === 'compact'" class="ri-loader-4-line text-[12px] animate-spin" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <i v-else class="ri-download-line text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
        </button>
        <button @click="createBackup('database')" :disabled="!!backupLoadingMode" class="row flex items-center gap-3 py-3 px-3 rounded-lg text-left transition-colors disabled:opacity-50 disabled:cursor-not-allowed" :class="isDark ? 'bg-d0 border border-d4 hover:border-amber-400/30' : 'bg-l2 border border-bdrF hover:border-amber-200'">
          <i class="ri-hard-drive-line text-[16px] text-amber-400" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] font-bold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.backup.database') }}</div>
            <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.data.backup.databaseDescription') }}</div>
          </div>
          <i v-if="backupLoadingMode === 'database'" class="ri-loader-4-line text-[12px] animate-spin" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <i v-else class="ri-download-line text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
        </button>
        <button @click="restoreBackup" :disabled="restoreLoading || !!backupLoadingMode" class="row flex items-center gap-3 py-3 px-3 rounded-lg text-left transition-colors disabled:opacity-55 disabled:cursor-not-allowed" :class="isDark ? 'bg-d0 border border-d4 hover:border-sky-400/30' : 'bg-l2 border border-bdrF hover:border-sky-200'">
          <i class="ri-upload-2-line text-[16px] text-sky-400" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] font-bold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.backup.restore') }}</div>
            <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.data.backup.restoreDescription') }}</div>
          </div>
          <i v-if="restoreLoading" class="ri-loader-4-line animate-spin text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <i v-else class="ri-restart-line text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
        </button>
      </div>
      <div v-if="backupResult" class="mt-3 pt-3 flex items-center gap-2 text-[10px]" :class="isDark ? 'text-wt-dim border-t border-d4' : 'text-lt-aux border-t border-bdrF'">
        <i class="ri-checkbox-circle-line text-emerald-400 text-[11px]" />
        <span class="flex-1 min-w-0 truncate">{{ t('settings.data.backup.created', { fileName: backupResult.fileName, size: fmtSize(backupResult.size), count: backupResult.fileCount }) }}</span>
        <button @click="revealBackup" class="px-2 py-1 rounded-md font-medium" :class="isDark ? 'bg-d4 text-wt-sub hover:bg-white/8' : 'bg-l4 text-lt-sub hover:bg-l5'">{{ t('settings.data.transfer.locate') }}</button>
      </div>
      <div v-if="backupError" class="mt-3 pt-3 flex items-center gap-2 text-[10px]" :class="isDark ? 'text-red-400 border-t border-d4' : 'text-red-500 border-t border-bdrF'">
        <i class="ri-error-warning-line text-[11px]" />
        <span>{{ backupError }}</span>
      </div>
    </div>

    <!-- Danger Zone -->
    <div class="rounded-xl p-4" :class="isDark ? 'bg-red-400/4 border border-red-400/20' : 'bg-red-50/40 border border-red-100'">
      <div class="flex items-center gap-2 mb-3">
        <i class="ri-alarm-warning-line text-red-400 text-[14px]" />
        <span class="section-title text-red-400">{{ t('settings.data.danger.title') }}</span>
      </div>
      <div class="space-y-1.5">
        <button @click="resetConfirm = true" class="row w-full flex items-center gap-3 py-2.5 px-3 rounded-lg text-left transition-colors" :class="isDark ? 'hover:bg-red-400/6' : 'hover:bg-red-50'">
          <i class="ri-refresh-line text-[14px] text-red-400" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.danger.reset') }}</div>
            <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.data.danger.resetDescription') }}</div>
          </div>
          <span class="ctx-pill" :class="isDark ? 'bg-red-400/10 text-red-400 border border-red-400/20' : 'bg-red-50 text-red-500 border border-red-100'">{{ t('settings.data.danger.confirmRequired') }}</span>
        </button>
        <button class="row w-full flex items-center gap-3 py-2.5 px-3 rounded-lg text-left transition-colors opacity-50">
          <i class="ri-delete-bin-line text-[14px] text-red-400" />
          <div class="flex-1 min-w-0">
            <div class="text-[12px] font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.danger.clearData') }}</div>
            <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.data.danger.clearDataDescription') }}</div>
          </div>
          <span class="ctx-pill" :class="isDark ? 'bg-red-400/10 text-red-400 border border-red-400/20' : 'bg-red-50 text-red-500 border border-red-100'">{{ t('settings.data.danger.unavailable') }}</span>
        </button>
      </div>
    </div>
  </div>

  <!-- Cross-device export modal -->
  <Teleport to="body">
    <div v-if="transferModal" class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/55 backdrop-blur-sm" @click="transferModal = false" />
      <div class="relative rounded-2xl overflow-hidden w-full max-w-[560px] max-h-[90vh] flex flex-col"
        :class="isDark ? 'bg-d3 border border-bdr shadow-xl shadow-black/50' : 'bg-l2 border border-bdrF shadow-xl'">
        <div class="px-5 py-4 border-b" :class="isDark ? 'border-d4' : 'border-bdrF'">
          <div class="flex items-center gap-2">
            <i class="ri-smartphone-line text-violet-400 text-[17px]" />
            <span class="fs-title font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.data.transfer.title') }}</span>
          </div>
          <p class="text-[11px] mt-1" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.data.transfer.modalDescription') }}</p>
        </div>
        <div class="flex-1 overflow-y-auto px-5 py-4">
          <div class="grid grid-cols-2 gap-2">
            <button v-for="item in transferCategories" :key="item.id" @click="toggleTransferCategory(item.id)" class="flex items-start gap-3 p-3 rounded-xl text-left border transition-colors" :class="selectedTransferCategories.includes(item.id) ? (isDark ? 'bg-violet-400/10 border-violet-400/45' : 'bg-violet-50 border-violet-200') : (isDark ? 'bg-d0 border-d4 hover:border-wt-dim' : 'bg-l3 border-bdrF hover:border-lt-aux')">
              <span class="mt-0.5 w-5 h-5 rounded-md flex items-center justify-center shrink-0 border" :class="selectedTransferCategories.includes(item.id) ? 'bg-violet-500 border-violet-500 text-white' : (isDark ? 'border-d4 text-transparent' : 'border-bdrF text-transparent')"><i class="ri-check-line text-[13px]" /></span>
              <span class="min-w-0 flex-1">
                <span class="flex items-center gap-1.5">
                  <i :class="[item.icon, item.iconClass]" class="text-[14px]" />
                  <span class="text-[12px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ item.label }}</span>
                </span>
                <span class="block text-[10px] mt-1" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ item.description }}</span>
                <span class="block text-[10px] mt-1 font-mono" :class="isDark ? 'text-violet-300' : 'text-violet-600'">{{ transferCount(item.id) }}</span>
              </span>
            </button>
          </div>
          <label class="mt-4 flex items-start gap-2.5 rounded-lg p-3 cursor-pointer" :class="isDark ? 'bg-amber-400/6 border border-amber-400/20' : 'bg-amber-50 border border-amber-200'">
            <input v-model="includeTransferCredentials" type="checkbox" class="mt-0.5 accent-amber-500" />
            <span class="min-w-0">
              <span class="block text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.data.transfer.credentials') }}</span>
              <span class="block mt-1 text-[10px]" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.data.transfer.credentialsDescription') }}</span>
            </span>
          </label>
          <div class="mt-2 rounded-lg p-3 text-[10px] space-y-1.5" :class="isDark ? 'bg-amber-400/6 border border-amber-400/15 text-wt-aux' : 'bg-amber-50/70 border border-amber-100 text-lt-aux'">
            <div v-if="!includeTransferCredentials" class="flex items-start gap-1.5"><i class="ri-lock-line text-amber-400 text-[12px] mt-0.5" /><span>{{ t('settings.data.transfer.credentialsOmitted') }}</span></div>
            <div class="flex items-start gap-1.5"><i class="ri-file-forbid-line text-amber-400 text-[12px] mt-0.5" /><span>{{ t('settings.data.transfer.attachmentsOmitted') }}</span></div>
            <div v-if="selectedTransferCategories.includes('usage')" class="flex items-start gap-1.5"><i class="ri-information-line text-amber-400 text-[12px] mt-0.5" /><span>{{ t('settings.data.transfer.usageLimit') }}</span></div>
          </div>
          <div v-if="transferError" class="mt-3 flex items-start gap-1.5 text-[11px]" :class="isDark ? 'text-red-400' : 'text-red-500'"><i class="ri-error-warning-line text-[13px] mt-0.5" /><span>{{ transferError }}</span></div>
        </div>
        <div class="px-5 py-3 flex justify-end gap-2 border-t" :class="isDark ? 'border-d4' : 'border-bdrF'">
          <button @click="transferModal = false" class="px-4 py-2 rounded-lg text-[11px] font-medium" :class="isDark ? 'text-wt-sub hover:bg-white/6' : 'text-lt-sub hover:bg-l3'">{{ t('settings.data.transfer.cancel') }}</button>
          <button @click="exportToApp" :disabled="transferLoading || !selectedTransferCategories.length" class="px-4 py-2 rounded-lg text-[11px] font-semibold bg-violet-500 text-white hover:bg-violet-600 disabled:opacity-50 disabled:cursor-not-allowed">
            <i v-if="transferLoading" class="ri-loader-4-line animate-spin mr-1" />
            {{ transferLoading ? t('settings.data.transfer.generating') : t('settings.data.transfer.generate') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- Reset Confirm Modal -->
  <Teleport to="body">
    <div v-if="resetConfirm" class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/50 backdrop-blur-sm" @click="resetConfirm = false" />
      <div class="relative rounded-2xl overflow-hidden w-full max-w-[400px]"
        :class="isDark ? 'bg-d3 border border-bdr shadow-xl shadow-black/50' : 'bg-l2 border border-bdrF shadow-xl'">
        <div class="px-5 py-4">
          <div class="flex items-center gap-2 mb-2">
            <i class="ri-alarm-warning-line text-red-400 text-[16px]" />
            <span class="fs-title font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.data.danger.resetTitle') }}</span>
          </div>
          <p class="text-[12px] mb-4" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.data.danger.resetWarning') }}</p>
          <div class="flex justify-end gap-2">
            <button @click="resetConfirm = false" class="px-4 py-2 rounded-lg text-[11px] font-medium" :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ t('settings.data.danger.cancel') }}</button>
            <button @click="resetSettings" class="px-4 py-2 rounded-lg text-[11px] font-semibold bg-red-500 text-white hover:bg-red-600">{{ t('settings.data.danger.confirmReset') }}</button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- 系统Cache Confirm Modal -->
  <Teleport to="body">
    <div v-if="cacheClearConfirm" class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/50 backdrop-blur-sm" @click="cacheClearConfirm = false" />
      <div class="relative rounded-2xl overflow-hidden w-full max-w-[400px]"
        :class="isDark ? 'bg-d3 border border-bdr shadow-xl shadow-black/50' : 'bg-l2 border border-bdrF shadow-xl'">
        <div class="px-5 py-4">
          <div class="flex items-center gap-2 mb-2">
            <i class="ri-delete-bin-line text-amber-400 text-[16px]" />
            <span class="fs-title font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.data.confirm.clearCacheTitle') }}</span>
          </div>
          <p class="text-[12px] mb-4" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.data.confirm.clearCacheMessage') }}</p>
          <div class="flex justify-end gap-2">
            <button @click="cacheClearConfirm = false" class="px-4 py-2 rounded-lg text-[11px] font-medium" :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ t('settings.data.confirm.cancel') }}</button>
            <button @click="clearCache" :disabled="cacheClearLoading" class="px-4 py-2 rounded-lg text-[11px] font-semibold bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50">{{ t('settings.data.confirm.clear') }}</button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- Temporary Files Confirm Modal -->
  <Teleport to="body">
    <div v-if="tempClearConfirm" class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/50 backdrop-blur-sm" @click="tempClearConfirm = false" />
      <div class="relative rounded-2xl overflow-hidden w-full max-w-[400px]"
        :class="isDark ? 'bg-d3 border border-bdr shadow-xl shadow-black/50' : 'bg-l2 border border-bdrF shadow-xl'">
        <div class="px-5 py-4">
          <div class="flex items-center gap-2 mb-2">
            <i class="ri-folder-reduce-line text-cyan-400 text-[16px]" />
            <span class="fs-title font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.data.confirm.clearTempTitle') }}</span>
          </div>
          <p class="text-[12px] mb-4" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.data.confirm.clearTempMessage') }}</p>
          <div class="flex justify-end gap-2">
            <button @click="tempClearConfirm = false" class="px-4 py-2 rounded-lg text-[11px] font-medium" :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ t('settings.data.confirm.cancel') }}</button>
            <button @click="clearTempFiles" :disabled="tempClearLoading" class="px-4 py-2 rounded-lg text-[11px] font-semibold bg-cyan-500 text-white hover:bg-cyan-600 disabled:opacity-50">{{ t('settings.data.confirm.clear') }}</button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
