<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import MsModal from '@/components/MsModal/MsModal.vue'

const appStore = useAppStore()
const { t, locale } = useI18n()
const isDark = computed(() => appStore.isDark)
const copy = (key, params) => t(`settings.pythonEnv.${key}`, params)
const msg = useMessage()
const messageBox = useMessageBox()

const pythonStatus = ref(null)
const venvInitializing = ref(false)
const venvInitResult = ref(null)
const venvRebuilding = ref(false)
const venvDeleting = ref(false)
const showVenvManage = ref(false)
const detectingSystemPython = ref(false)
const systemPythonResult = ref(null)
const pendingVenvPath = ref('')
const interpreterSource = ref('builtin')
const pypiMirrorId = ref('aliyun')
const pypiMirrorPresets = ref([])
const pypiCustomUrl = ref('')
const pypiMirrorLoading = ref(false)
const packages = ref([])
const loadingPackages = ref(false)
const packageSearch = ref('')
const installingPackage = ref(false)
const installPackageName = ref('')
const uninstallingPackage = ref('')
const packageActionResult = ref(null)
const packageInfo = ref(null)
const loadingPackageInfo = ref('')
const switchingSource = ref(false)
const showInstallDetail = ref(false)
const showInstallPackageModal = ref(false)

const venvReady = computed(() => !!pythonStatus.value?.venv?.ready)
const venvBusy = computed(() => venvInitializing.value || venvRebuilding.value || venvDeleting.value)
const canApplyVenvPath = computed(() => {
  const pendingPath = pendingVenvPath.value.trim()
  const currentPath = pythonStatus.value?.venv?.path?.trim() || ''
  return !!pendingPath && pendingPath !== currentPath
})
const pathInputClass = computed(() => isDark.value
  ? 'bg-d0 text-wt-main border border-d4 focus:border-brand-400/50'
  : 'bg-white text-lt-main border border-bdrF focus:border-brand-400/50')
const pathReadonlyClass = computed(() => isDark.value
  ? 'bg-d0/50 text-wt-dim/80 border border-d4/70'
  : 'bg-l2/60 text-lt-aux/90 border border-bdrF')
const pathButtonClass = computed(() => isDark.value
  ? 'bg-d4/60 text-wt-aux hover:bg-d4 hover:text-wt-sub border border-d4'
  : 'bg-l4/70 text-lt-aux hover:bg-l4 hover:text-lt-sub border border-bdrF')
const pathPrimaryButtonClass = computed(() => isDark.value
  ? 'bg-brand-400/10 text-brand-400 hover:bg-brand-400/20 border border-brand-400/20'
  : 'bg-brand-50 text-brand-500 hover:bg-brand-100 border border-brand-100')
const packagesCount = computed(() => packages.value.length)

const PACKAGE_INPUT_RE = /^([A-Za-z0-9_.-]+(?:\[[A-Za-z0-9_,.\-]+\])?)(.*)$/
function parseInstallInput(raw) {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return { valid: false, name: '', spec: '', display: '' }
  const m = trimmed.match(PACKAGE_INPUT_RE)
  if (!m) return { valid: false, name: '', spec: '', display: '' }
  const name = m[1]
  const spec = (m[2] || '').trim()
  if (!/^[A-Za-z0-9_.-]/.test(name)) return { valid: false, name, spec, display: trimmed }
  return { valid: true, name, spec, display: spec ? `${name}${spec}` : name }
}
const installInputHint = computed(() => {
  const parsed = parseInstallInput(installPackageName.value)
  if (!installPackageName.value.trim()) return copy('installPackage.hint')
  if (!parsed.valid) return copy('installPackage.invalid')
  if (parsed.spec) return copy('installPackage.installSpecified', { package: parsed.display })
  return copy('installPackage.installLatest', { name: parsed.name })
})

const filteredPackages = computed(() => {
  const q = packageSearch.value.trim().toLowerCase()
  const list = [...packages.value].sort((a, b) => a.name.localeCompare(b.name))
  if (!q) return list
  return list.filter(p => p.name.toLowerCase().includes(q))
})

async function loadPythonStatus() {
  try {
    const res = await window.electronAPI?.getPythonStatus?.()
    if (res?.success) {
      pythonStatus.value = res.data
      interpreterSource.value = res.data?.interpreter?.source || 'builtin'
      pendingVenvPath.value = res.data?.venv?.path || ''
      await loadPypiMirror()
    }
  } catch {}
}

async function initVenv() {
  if (venvInitializing.value) return
  venvInitializing.value = true
  venvInitResult.value = null
  try {
    const res = await window.electronAPI?.ensureVenv?.()
    venvInitResult.value = res
    await loadPythonStatus()
    if (res?.success) msg.success(res.alreadyReady ? copy('result.alreadyReady') : copy('result.initialized'))
    else msg.error(res?.error || copy('result.initializationFailed'))
  } finally {
    venvInitializing.value = false
  }
}

async function rebuildVenv() {
  if (venvRebuilding.value) return
  const confirmed = await messageBox.confirm({
    title: copy('confirm.rebuildTitle'),
    message: copy('confirm.rebuildMessage'),
    variant: 'warning',
    confirmText: copy('confirm.rebuildConfirm'),
    cancelText: copy('actions.cancel'),
  })
  if (!confirmed) return
  venvRebuilding.value = true
  venvInitResult.value = null
  try {
    const res = await window.electronAPI?.rebuildVenv?.()
    venvInitResult.value = res
    await loadPythonStatus()
    if (res?.success) msg.success(copy('result.rebuilt'))
    else msg.error(res?.error || copy('result.rebuildFailed'))
  } finally {
    venvRebuilding.value = false
  }
}

async function deleteVenv() {
  if (venvDeleting.value) return
  const confirmed = await messageBox.confirm({
    title: copy('confirm.deleteTitle'),
    message: copy('confirm.deleteMessage'),
    variant: 'danger',
    confirmText: copy('confirm.deleteConfirm'),
    cancelText: copy('actions.cancel'),
  })
  if (!confirmed) return
  venvDeleting.value = true
  venvInitResult.value = null
  try {
    const res = await window.electronAPI?.deleteVenv?.()
    await loadPythonStatus()
    packages.value = []
    showVenvManage.value = false
    packageInfo.value = null
    packageActionResult.value = null
    if (res?.success) msg.success(res.removed ? copy('result.deleted') : copy('result.notFound'))
    else msg.error(res?.error || copy('result.deleteFailed'))
  } finally {
    venvDeleting.value = false
  }
}

async function applyVenvPath() {
  const p = pendingVenvPath.value?.trim()
  if (!p) return
  const res = await window.electronAPI?.setVenvPath?.(p)
  if (res?.success) {
    await loadPythonStatus()
    msg.success(copy('result.pathUpdated'))
  } else {
    venvInitResult.value = { success: false, error: res?.error || copy('result.invalidPath') }
    msg.error(res?.error || copy('result.pathInvalid'))
  }
}
async function chooseVenvPath() {
  const dir = await window.electronAPI?.openDirectory?.()
  if (dir) {
    pendingVenvPath.value = dir
  }
}

async function loadPypiMirror() {
  try {
    const res = await window.electronAPI?.getPypiMirror?.()
    if (res?.success) {
      pypiMirrorPresets.value = res.data.presets || []
      pypiMirrorId.value = res.data.current?.id || 'aliyun'
      if (res.data.current?.id === 'custom') pypiCustomUrl.value = res.data.current.url || ''
    }
  } catch {}
}

function mirrorLabel(preset) {
  const keys = { aliyun: 'mirror.aliyun', tsinghua: 'mirror.tsinghua', ustc: 'mirror.ustc', douban: 'mirror.douban', none: 'mirror.official' }
  return keys[preset.id] ? copy(keys[preset.id]) : preset.label
}

async function applyPypiMirror(id) {
  if (id === pypiMirrorId.value) return
  pypiMirrorId.value = id
  const customUrl = id === 'custom' ? pypiCustomUrl.value.trim() : undefined
  if (id === 'custom' && !customUrl) {
    msg.error(copy('mirror.customUrlRequired'))
    return
  }
  try {
    const res = await window.electronAPI?.setPypiMirror?.(id, customUrl)
    if (res?.success) msg.success(copy('mirror.changed'))
    else msg.error(res?.error || copy('mirror.changeFailed'))
  } catch (e) { msg.error(e.message) }
}

async function applyPypiCustomUrl() {
  const url = pypiCustomUrl.value.trim()
  if (!url) { msg.error(copy('mirror.urlRequired')); return }
  try { new URL(url) } catch { msg.error(copy('mirror.urlInvalid')); return }
  const res = await window.electronAPI?.setPypiMirror?.('custom', url)
  if (res?.success) msg.success(copy('mirror.customSet'))
  else msg.error(res?.error || copy('mirror.saveFailed'))
}

async function detectSystemPython() {
  if (detectingSystemPython.value) return
  detectingSystemPython.value = true
  systemPythonResult.value = null
  try {
    const res = await window.electronAPI?.detectSystemPython?.()
    if (res?.success) systemPythonResult.value = res.data
    return res?.data
  } finally {
    detectingSystemPython.value = false
  }
}

async function applyInterpreterSource(source) {
  if (source === interpreterSource.value) return
  if (source === 'builtin') {
    switchingSource.value = true
    try {
      await window.electronAPI?.setInterpreterSource?.('builtin')
      interpreterSource.value = 'builtin'
      await loadPythonStatus()
      await messageBox.alert({
        title: copy('confirm.switchBuiltinTitle'),
        message: copy('confirm.switchBuiltinMessage'),
        variant: 'info',
        confirmText: copy('actions.know'),
      })
    } finally {
      switchingSource.value = false
    }
    return
  }
  if (switchingSource.value) return
  switchingSource.value = true
  try {
    const data = await detectSystemPython()
    if (!data?.found) {
      await messageBox.alert({
        title: copy('confirm.systemNotFoundTitle'),
        message: copy('confirm.systemNotFoundMessage'),
        variant: 'warning',
        confirmText: copy('actions.know'),
      })
      return
    }
    if (!data?.ok) {
      await messageBox.alert({
        title: copy('confirm.systemVersionTitle'),
        message: copy('confirm.systemVersionMessage', { version: data.version }),
        variant: 'warning',
        confirmText: copy('actions.know'),
      })
      return
    }
    const confirmed = await messageBox.confirm({
      title: copy('confirm.switchSystemTitle'),
      message: copy('confirm.switchSystemMessage', { version: data.version }),
      variant: 'info',
      confirmText: copy('confirm.switch'),
      cancelText: copy('actions.cancel'),
    })
    if (!confirmed) return
    await window.electronAPI?.setInterpreterSource?.('system')
    interpreterSource.value = 'system'
    await loadPythonStatus()
    await messageBox.alert({
      title: copy('confirm.switchedSystemTitle'),
      message: copy('confirm.switchedSystemMessage'),
      variant: 'success',
      confirmText: copy('actions.know'),
    })
  } finally {
    switchingSource.value = false
  }
}

async function loadPackages() {
  if (!venvReady.value) { packages.value = []; return }
  loadingPackages.value = true
  try {
    const res = await window.electronAPI?.listPackages?.()
    if (res?.success) packages.value = res.packages || []
    else {
      packages.value = []
      msg.error(res?.error || copy('packages.listFailed'))
    }
  } finally {
    loadingPackages.value = false
  }
}

function openInstallPackageModal() {
  installPackageName.value = ''
  showInstallPackageModal.value = true
}

async function installCustomPackage() {
  const parsed = parseInstallInput(installPackageName.value)
  if (!parsed.valid || installingPackage.value) return false
  installingPackage.value = true
  packageActionResult.value = null
  showInstallDetail.value = false
  try {
    const res = await window.electronAPI?.installPackages?.({ packages: [parsed.display], label: parsed.display })
    packageActionResult.value = res
    if (res?.success) {
      installPackageName.value = ''
      msg.success(copy('installPackage.success', { name: parsed.name }))
      await loadPackages()
      return true
    } else {
      msg.error(res?.error || copy('installPackage.failed', { name: parsed.name }))
      return false
    }
  } finally {
    installingPackage.value = false
  }
}

async function confirmInstallPackage() {
  const success = await installCustomPackage()
  if (success) showInstallPackageModal.value = false
}

async function uninstallPkg(name) {
  if (uninstallingPackage.value) return
  const confirmed = await messageBox.confirm({
    title: copy('packages.uninstallTitle'),
    message: copy('packages.uninstallMessage', { name }),
    variant: 'warning',
    confirmText: copy('packages.uninstallConfirm'),
    cancelText: copy('actions.cancel'),
  })
  if (!confirmed) return
  uninstallingPackage.value = name
  packageActionResult.value = null
  showInstallDetail.value = false
  try {
    const res = await window.electronAPI?.uninstallPackage?.(name)
    packageActionResult.value = res
    if (res?.success) {
      msg.success(copy('packages.uninstallSuccess', { name }))
      await loadPackages()
      if (packageInfo.value?.name?.toLowerCase() === name.toLowerCase()) packageInfo.value = null
    } else {
      msg.error(res?.error || copy('packages.uninstallFailed', { name }))
    }
  } finally {
    uninstallingPackage.value = ''
  }
}

async function showPackageInfo(name) {
  loadingPackageInfo.value = name
  packageInfo.value = null
  try {
    const res = await window.electronAPI?.getPackageInfo?.(name)
    if (res?.success) packageInfo.value = { name, ...res.info }
    else msg.error(res?.error || copy('packages.infoFailed', { name }))
  } finally {
    loadingPackageInfo.value = ''
  }
}

onMounted(() => { loadPythonStatus() })
onMounted(() => { loadPackages() })
watch(() => pythonStatus.value?.venv?.ready, (ready) => { if (ready) loadPackages() })
</script>
<template>
  <div class="python-env max-w-6xl mx-auto px-5 lg:px-6 py-5 space-y-3" :class="{ 'is-english': locale === 'en' }">
    <!-- Info Banner -->
    <div class="rounded-xl p-3" :class="isDark ? 'bg-brand-400/6 border border-brand-400/20' : 'bg-brand-50/60 border border-brand-100'">
      <div class="flex items-start gap-2">
        <i class="ri-python-line text-brand-400 text-[14px] mt-[1px]" />
        <div class="flex-1 min-w-0">
          <div class="text-[14px] font-semibold mb-0.5" :class="isDark ? 'text-brand-400' : 'text-brand-600'">{{ copy('banner.title') }}</div>
          <p class="text-[11px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
            {{ copy('banner.description') }}
          </p>
        </div>
      </div>
    </div>

    <!-- Venv Panel -->
    <div class="rounded-xl p-5" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-2 mb-4">
        <i class="ri-python-line text-[18px]" :class="isDark ? 'text-brand-400' : 'text-brand-500'" />
        <span class="text-[13px] font-bold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('sections.venv') }}</span>
        <span class="ml-auto text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('sections.interpreterVersion', { version: pythonStatus?.interpreter?.version || '—' }) }}</span>
      </div>

      <!-- Environment explanation -->
      <div class="mb-4 text-[11px] leading-relaxed rounded-lg p-3" :class="isDark ? 'bg-d0/50 text-wt-dim border border-d4' : 'bg-l2/50 text-lt-aux border border-bdrF'">
        {{ copy('sections.explanation') }} <span :class="isDark ? 'text-wt-aux' : 'text-lt-sub'">{{ copy('sections.firstUse') }}</span>
      </div>

      <!-- Environment status -->
      <div class="venv-status-card py-3 px-4 rounded-lg mb-2"
        :class="isDark ? 'bg-d0/60 border border-d4' : 'bg-l2/60 border border-bdrF'">
        <div class="venv-status-row flex items-center gap-4">
          <div class="venv-status-info flex items-center gap-3 flex-1 min-w-0">
            <div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              :class="venvReady
                ? (isDark ? 'bg-emerald-400/10 border border-emerald-400/20' : 'bg-emerald-50 border border-emerald-100')
                : (isDark ? 'bg-amber-400/10 border border-amber-400/20' : 'bg-amber-50 border border-amber-100')">
              <span v-if="venvBusy" class="loader-ring" :style="{ '--ring-color': isDark ? '#6C8AFF' : '#4A6CFF' }" />
              <i v-else-if="venvReady" class="ri-check-line text-[24px]" :class="isDark ? 'text-emerald-400' : 'text-emerald-600'" />
              <i v-else class="ri-error-warning-line text-[18px]" :class="isDark ? 'text-amber-400' : 'text-amber-600'" />
            </div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-[13px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">
                  {{ venvDeleting ? copy('sections.deleting') : venvRebuilding ? copy('sections.rebuilding') : venvInitializing ? copy('sections.initializing') : (venvReady ? copy('sections.ready') : copy('sections.notReady')) }}
                </span>
                <span v-if="pythonStatus?.interpreter?.version" class="ctx-pill text-[10px]"
                  :class="isDark ? 'bg-brand-400/10 text-brand-400 border border-brand-400/20' : 'bg-brand-50 text-brand-500 border border-brand-100'">
                  {{ pythonStatus.interpreter.source === 'system' ? copy('sections.interpreterSystem') : copy('sections.interpreterBuiltin') }} Python {{ pythonStatus.interpreter.version }}
                </span>
                <span v-if="pythonStatus?.interpreter?.fallback" class="ctx-pill text-[10px]"
                  :class="isDark ? 'bg-amber-400/10 text-amber-400 border border-amber-400/20' : 'bg-amber-50 text-amber-600 border border-amber-100'">
                  {{ copy('sections.fallback') }}
                </span>
              </div>
              <div v-if="venvReady" class="mt-1.5 max-w-full rounded-md px-2.5 h-9 flex items-center gap-2"
                :class="pathReadonlyClass" :title="pythonStatus.venv.path">
                <i class="ri-folder-3-line text-[14px] shrink-0" :class="isDark ? 'text-brand-400/70' : 'text-brand-500/80'" />
                <span class="flex-1 min-w-0 truncate text-[13.5px] font-mono">{{ pythonStatus.venv.path }}</span>
              </div>
              <div v-if="pythonStatus?.interpreter?.reason" class="text-[10.5px] mt-1" :class="isDark ? 'text-amber-400/80' : 'text-amber-600/90'">
                {{ pythonStatus.interpreter.reason }}
              </div>
            </div>
          </div>
          <div class="venv-status-actions flex items-center gap-2 flex-nowrap shrink-0" role="group" :aria-label="copy('sections.operationLabel')">
            <button v-if="!venvReady" type="button" @click="initVenv" :disabled="venvBusy"
              :title="copy('actions.initializeTitle')"
              class="h-8 px-4 rounded-md text-[12px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
              :class="isDark ? 'bg-emerald-400/10 text-emerald-400 hover:bg-emerald-400/20 border border-emerald-400/20' : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-100'">
              <span v-if="venvInitializing" class="loader-ring" :style="{ '--ring-color': isDark ? '#34D399' : '#059669' }" />
              <i v-else class="ri-play-circle-line text-[14px]" />
              {{ venvInitializing ? copy('sections.initializing') : copy('actions.initialize') }}
            </button>
            <template v-else>
              <button type="button" @click="rebuildVenv" :disabled="venvBusy"
                :title="copy('actions.rebuildTitle')"
                class="h-8 px-3.5 rounded-md text-[13px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                :class="isDark ? 'bg-amber-400/10 text-amber-400 hover:bg-amber-400/20 border border-amber-400/20' : 'bg-amber-50 text-amber-600 hover:bg-amber-100 border border-amber-100'">
                <span v-if="venvRebuilding" class="loader-ring" :style="{ '--ring-color': isDark ? '#FBBF24' : '#D97706' }" />
                <i v-else class="ri-refresh-line text-[14px]" />
                {{ venvRebuilding ? copy('sections.rebuilding') : copy('actions.rebuild') }}
              </button>
              <button type="button" @click="deleteVenv" :disabled="venvBusy"
                :title="copy('actions.deleteTitle')"
                class="h-8 px-3.5 rounded-md text-[13px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
                :class="isDark ? 'bg-red-400/10 text-red-400 hover:bg-red-400/20 border border-red-400/20' : 'bg-red-50 text-red-600 hover:bg-red-100 border border-red-100'">
                <span v-if="venvDeleting" class="loader-ring" :style="{ '--ring-color': isDark ? '#F87171' : '#EF4444' }" />
                <i v-else class="ri-delete-bin-line text-[14px]" />
                {{ venvDeleting ? copy('sections.deleting') : copy('actions.delete') }}
              </button>
            </template>
            <button v-if="venvReady" type="button" @click="showVenvManage = !showVenvManage" :disabled="venvBusy"
              :title="venvBusy ? copy('sections.busy') : copy('sections.manageTitle')"
              class="h-8 px-4 rounded-md text-[13px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
              :class="isDark ? 'bg-d4/60 text-wt-aux hover:bg-d4 hover:text-wt-sub border border-d4' : 'bg-l4/70 text-lt-aux hover:bg-l4 hover:text-lt-sub border border-bdrF'">
              <i class="ri-settings-3-line text-[14px]" />
              {{ copy('sections.managing') }}
            </button>
          </div>
        </div>
        <div class="mt-2.5 flex items-center gap-1.5 text-[10.5px] leading-snug" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
          <i class="ri-alert-line text-[12px] shrink-0" :class="isDark ? 'text-amber-400/80' : 'text-amber-600/90'" />
          <span>{{ venvBusy ? copy('sections.busyHint') : venvReady ? copy('sections.readyHint') : copy('sections.notReadyHint') }}</span>
        </div>
      </div>

      <!-- Environment location when not initialized -->
      <div v-if="!venvReady" class="mb-3 rounded-lg p-3.5" :class="isDark ? 'bg-d0/40 border border-d4' : 'bg-l2/40 border border-bdrF'">
        <div class="text-[12px] font-semibold mb-2" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('location.title') }}</div>
        <div class="flex items-center gap-2">
          <div class="flex-1 min-w-0 relative">
            <i class="ri-folder-3-line text-[13px] absolute left-2.5 top-1/2 -translate-y-1/2" :class="isDark ? 'text-brand-400/70' : 'text-brand-500/80'" />
            <input v-model="pendingVenvPath" type="text" spellcheck="false" :title="pendingVenvPath" :placeholder="copy('location.placeholder')"
              :aria-label="copy('location.ariaLabel')"
              class="w-full h-9 pl-8 pr-3 rounded-md text-[12px] font-mono"
              :class="pathInputClass"
              @change="applyVenvPath" />
          </div>
          <button type="button" @click="chooseVenvPath" class="h-9 px-3 rounded-md text-[12px] font-medium flex items-center gap-1 shrink-0"
            :class="pathButtonClass" :title="copy('actions.chooseDirectory')">
            <i class="ri-folder-open-line text-[13px]" /> {{ copy('actions.browse') }}
          </button>
        </div>
        <div class="text-[10.5px] mt-1.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('location.default', { path: pythonStatus?.venv?.defaultPath || copy('location.userData') }) }}</div>
        <div class="text-[10.5px] mt-0.5" :class="isDark ? 'text-amber-400/70' : 'text-amber-600/80'">{{ copy('location.workspaceWarning') }}</div>
      </div>

      <!-- Initialization, rebuild and deletion results -->
      <div v-if="venvInitResult" class="mb-3 text-[11px] leading-snug px-3 py-2 rounded whitespace-pre-wrap break-all"
        :class="venvInitResult.success
          ? (isDark ? 'bg-emerald-400/8 text-emerald-300/85 border border-emerald-400/15' : 'bg-emerald-50/70 text-emerald-700/85 border border-emerald-100')
          : (isDark ? 'bg-red-400/8 text-red-300/85 border border-red-400/15' : 'bg-red-50/70 text-red-600/85 border border-red-100')">
        {{ venvInitResult.success ? (venvInitResult.alreadyReady ? copy('result.alreadyReady') : copy('result.initialized')) : (venvInitResult.error || copy('result.initializationFailed')) }}
        <span v-if="!venvInitResult.success && (venvInitResult.stderr || venvInitResult.stdout)" class="block font-mono mt-0.5">
          {{ (venvInitResult.stderr || venvInitResult.stdout || '').slice(-260) }}
        </span>
        <span v-if="venvInitResult.bootstrapError" class="block font-mono mt-0.5">{{ venvInitResult.bootstrapError }}</span>
      </div>

      <!-- Environment management panel -->
      <div v-if="showVenvManage && venvReady" class="rounded-lg p-4 space-y-3"
        :class="isDark ? 'bg-d0/40 border border-d4' : 'bg-l2/40 border border-bdrF'">
        <!-- Path -->
        <div>
        <div class="text-[12px] font-semibold mb-2" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('location.venvPath') }}</div>
          <div class="flex items-center gap-2">
            <div class="flex-1 min-w-0 relative">
              <i class="ri-folder-3-line text-[15px] absolute left-2.5 top-1/2 -translate-y-1/2" :class="isDark ? 'text-brand-400/70' : 'text-brand-500/80'" />
              <input v-model="pendingVenvPath" type="text" spellcheck="false" :aria-label="copy('location.ariaLabel')" :placeholder="copy('location.placeholder')"
                class="w-full h-8 pl-8 pr-3 rounded-md text-[14px] font-mono"
                :class="pathInputClass" @keyup.enter="applyVenvPath" />
            </div>
            <button type="button" @click="applyVenvPath" :disabled="!canApplyVenvPath"
              class="h-8 px-3 rounded-md text-[12px] font-medium disabled:opacity-50 disabled:cursor-not-allowed"
              :class="pathPrimaryButtonClass">
              {{ copy('actions.apply') }}
            </button>
            <button type="button" @click="chooseVenvPath" class="h-8 px-3 rounded-md text-[12px] font-medium flex items-center gap-1"
              :class="pathButtonClass">
              <i class="ri-folder-open-line text-[12px]" /> {{ copy('actions.browse') }}
            </button>
          </div>
          <div class="text-[10.5px] mt-1.5 flex items-center gap-1.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
            <i class="ri-information-line text-[11px] shrink-0" />
            <span>{{ copy('location.pathChanged', { path: pythonStatus?.venv?.defaultPath }) }}</span>
          </div>
        </div>

                <!-- PyPI mirror -->
        <div>
          <div class="text-[11px] font-semibold mb-1" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('mirror.title') }}</div>
          <div class="flex items-center gap-2 flex-wrap">
            <button v-for="preset in pypiMirrorPresets" :key="preset.id"
              @click="applyPypiMirror(preset.id)"
              class="h-8 px-3 rounded-md text-[11px] font-medium transition-colors"
              :class="pypiMirrorId === preset.id
                ? (isDark ? 'bg-brand-400/15 text-brand-400 border border-brand-400/30' : 'bg-brand-100 text-brand-600 border border-brand-300')
                : (isDark ? 'bg-d4/50 text-wt-aux border border-d4 hover:bg-d4' : 'bg-l4/70 text-lt-aux border border-bdrF hover:bg-l4')">
              {{ mirrorLabel(preset) }}
            </button>
            <button @click="applyPypiMirror('custom')"
              class="h-8 px-3 rounded-md text-[11px] font-medium transition-colors"
              :class="pypiMirrorId === 'custom'
                ? (isDark ? 'bg-brand-400/15 text-brand-400 border border-brand-400/30' : 'bg-brand-100 text-brand-600 border border-brand-300')
                : (isDark ? 'bg-d4/50 text-wt-aux border border-d4 hover:bg-d4' : 'bg-l4/70 text-lt-aux border border-bdrF hover:bg-l4')">
              {{ copy('mirror.custom') }}
            </button>
          </div>
          <div v-if="pypiMirrorId === 'custom'" class="flex items-center gap-2 mt-2">
            <input v-model="pypiCustomUrl" type="text" :placeholder="copy('mirror.customPlaceholder')"
              class="flex-1 h-8 px-2 rounded-md text-[11px] font-mono"
              :class="isDark ? 'bg-d0 border border-d4 text-wt-main' : 'bg-l2 border border-bdrF text-lt-main'"
              @keyup.enter="applyPypiCustomUrl" />
            <button @click="applyPypiCustomUrl"
              class="h-8 px-3 rounded-md text-[11px] font-medium"
              :class="isDark ? 'bg-d4/60 text-wt-aux hover:bg-d4 border border-d4' : 'bg-l4/70 text-lt-aux hover:bg-l4 border border-bdrF'">
              {{ copy('actions.apply') }}
            </button>
          </div>
          <div class="text-[10px] mt-1.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('mirror.installHint') }}</div>
        </div>

        <!-- Interpreter source -->
        <div>
          <div class="text-[11px] font-semibold mb-2" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('interpreter.title') }}</div>
          <div class="flex items-center gap-2">
            <button @click="applyInterpreterSource('builtin')" :disabled="switchingSource"
              class="h-8 px-3.5 rounded-md text-[11.5px] font-medium transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              :class="interpreterSource === 'builtin'
                ? (isDark ? 'bg-brand-400/15 text-brand-400 border border-brand-400/30' : 'bg-brand-100 text-brand-600 border border-brand-300')
                : (isDark ? 'bg-d4/50 text-wt-aux border border-d4 hover:bg-d4' : 'bg-l4/70 text-lt-aux border border-bdrF hover:bg-l4')">
              {{ copy('interpreter.builtin') }}
            </button>
            <button @click="applyInterpreterSource('system')" :disabled="switchingSource"
              class="h-8 px-3.5 rounded-md text-[11.5px] font-medium transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              :class="interpreterSource === 'system'
                ? (isDark ? 'bg-brand-400/15 text-brand-400 border border-brand-400/30' : 'bg-brand-100 text-brand-600 border border-brand-300')
                : (isDark ? 'bg-d4/50 text-wt-aux border border-d4 hover:bg-d4' : 'bg-l4/70 text-lt-aux border border-bdrF hover:bg-l4')">
              {{ copy('interpreter.system') }}
            </button>
            <button @click="detectSystemPython" :disabled="detectingSystemPython"
              class="h-8 px-3 rounded-md text-[11px] flex items-center gap-1 disabled:opacity-50"
              :class="isDark ? 'bg-d4/50 text-wt-aux hover:bg-d4 border border-d4' : 'bg-l4/70 text-lt-aux hover:bg-l4 border border-bdrF'">
              <span v-if="detectingSystemPython" class="loader-ring" :style="{ '--ring-color': isDark ? '#6C8AFF' : '#4A6CFF' }" />
              {{ detectingSystemPython ? copy('actions.detectingSystem') : copy('actions.detectSystem') }}
            </button>
          </div>
          <div v-if="systemPythonResult" class="text-[10.5px] mt-1.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
            <template v-if="systemPythonResult.found">
              {{ copy('interpreter.detected', { version: systemPythonResult.version }) }}<span v-if="!systemPythonResult.ok"> {{ copy('interpreter.tooOld') }}</span>
            </template>
            <template v-else>{{ copy('interpreter.notFound') }}</template>
          </div>
          <div class="text-[10px] mt-1.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('interpreter.needsRebuild') }}</div>
        </div>

        <!-- Installed packages -->
        <div class="border-t" :class="isDark ? 'border-d4' : 'border-bdrF'">
          <div class="flex items-center gap-2 mb-2.5">
            <div class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('packages.title') }}</div>
            <span class="text-[10px] font-600" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('packages.count', { count: packagesCount }) }}</span>
            <button @click="openInstallPackageModal" :disabled="installingPackage"
              class="ml-auto h-7 px-2.5 rounded-md text-[10.5px] font-medium flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
              :class="isDark ? 'bg-emerald-400/10 text-emerald-400 hover:bg-emerald-400/20 border border-emerald-400/20' : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-100'">
              <span v-if="installingPackage" class="loader-ring" :style="{ '--ring-color': isDark ? '#34D399' : '#059669' }" />
              <i v-else class="ri-add-line text-[11px]" />
              {{ copy('actions.installPackage') }}
            </button>
            <button @click="loadPackages" :disabled="loadingPackages"
              class="h-7 px-2.5 rounded-md text-[10.5px] flex items-center gap-1 disabled:opacity-50"
              :class="isDark ? 'bg-d4/50 text-wt-aux hover:bg-d4' : 'bg-l4/70 text-lt-aux hover:bg-l4'">
              <i class="ri-refresh-line text-[11px]" :class="loadingPackages ? 'animate-spin' : ''" /> {{ copy('actions.refresh') }}
            </button>
          </div>

          <!-- Search -->
          <div v-if="packagesCount > 0" class="relative mb-2.5" role="search">
            <i class="ri-search-line text-[12px] absolute left-2.5 top-1/2 -translate-y-1/2" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
            <input v-model="packageSearch" type="text" :aria-label="copy('packages.searchAria')" :placeholder="copy('packages.searchPlaceholder')"
              spellcheck="false"
              class="w-full h-8 pl-8 pr-8 rounded-md text-[11px] font-mono"
              :class="isDark ? 'bg-d0 text-wt-main border border-d4 focus:border-brand-400/50' : 'bg-white text-lt-main border border-bdrF focus:border-brand-400/50'" />
            <button v-if="packageSearch" type="button" @click="packageSearch = ''" :title="copy('packages.clearSearch')"
              class="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded flex items-center justify-center"
              :class="isDark ? 'text-wt-dim hover:text-wt-sub hover:bg-d4' : 'text-lt-aux hover:text-lt-sub hover:bg-l4'">
              <i class="ri-close-line text-[12px]" />
            </button>
          </div>

          <!-- Scrollable package list -->
          <div class="pkg-list-wrap rounded-md border" :class="isDark ? 'border-d4' : 'border-bdrF'">
            <div v-if="loadingPackages && !packagesCount" class="flex items-center gap-2 py-6 justify-center">
              <span class="loader-ring" :style="{ '--ring-color': isDark ? '#6C8AFF' : '#4A6CFF' }" />
              <span class="text-[11px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('packages.loading') }}</span>
            </div>
            <div v-else-if="!packagesCount" class="py-8 text-center">
              <i class="ri-inbox-line text-[28px]" :class="isDark ? 'text-wt-dim/40' : 'text-lt-aux/50'" />
              <div class="text-[11px] mt-1.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('packages.empty') }}</div>
              <div class="text-[10px] mt-0.5" :class="isDark ? 'text-wt-dim/70' : 'text-lt-aux/80'">{{ copy('packages.installPrompt') }}</div>
            </div>
            <div v-else-if="!filteredPackages.length" class="py-8 text-center">
              <i class="ri-search-eye-line text-[28px]" :class="isDark ? 'text-wt-dim/40' : 'text-lt-aux/50'" />
              <div class="text-[11px] mt-1.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('packages.noMatch', { query: packageSearch }) }}</div>
              <button @click="packageSearch = ''" class="text-[10px] mt-1 underline" :class="isDark ? 'text-brand-400' : 'text-brand-500'">{{ copy('packages.clear') }}</button>
            </div>
            <div v-else class="pkg-list-inner">
              <div v-for="pkg in filteredPackages" :key="pkg.name"
                class="flex items-center gap-2 py-1.5 px-2.5 text-[11px] border-b last:border-b-0"
                :class="isDark ? 'border-d4 hover:bg-d0/60' : 'border-bdrF hover:bg-l2/60'">
                <div class="flex-1 min-w-0">
                  <span class="font-mono font-medium" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ pkg.name }}</span>
                  <span class="ml-1.5 text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ pkg.version }}</span>
                </div>
                <button @click="showPackageInfo(pkg.name)" :disabled="loadingPackageInfo === pkg.name"
                  class="w-6 h-6 rounded flex items-center justify-center disabled:opacity-50"
                  :class="isDark ? 'text-wt-aux hover:bg-d4' : 'text-lt-aux hover:bg-l4'" :title="copy('packages.details')">
                  <span v-if="loadingPackageInfo === pkg.name" class="loader-ring" :style="{ '--ring-color': isDark ? '#6C8AFF' : '#4A6CFF' }" />
                  <i v-else class="ri-information-line text-[12px]" />
                </button>
                <button @click="uninstallPkg(pkg.name)" :disabled="uninstallingPackage === pkg.name"
                  class="w-6 h-6 rounded flex items-center justify-center disabled:opacity-50"
                  :class="isDark ? 'text-red-400/80 hover:bg-red-400/10' : 'text-red-500/80 hover:bg-red-50'" :title="copy('packages.uninstall')">
                  <span v-if="uninstallingPackage === pkg.name" class="loader-ring" :style="{ '--ring-color': isDark ? '#F87171' : '#EF4444' }" />
                  <i v-else class="ri-delete-bin-line text-[12px]" />
                </button>
              </div>
            </div>
          </div>

          <!-- Package details -->
          <div v-if="packageInfo" class="mt-2 rounded-md p-2.5 text-[10.5px] leading-relaxed"
            :class="isDark ? 'bg-d0/60 border border-d4' : 'bg-l2/60 border border-bdrF'">
            <div class="flex items-center gap-2 mb-1">
              <span class="font-mono font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ packageInfo.name }}</span>
              <button @click="packageInfo = null" class="ml-auto w-5 h-5 rounded flex items-center justify-center"
                :class="isDark ? 'text-wt-dim hover:text-wt-sub' : 'text-lt-aux hover:text-lt-sub'">
                <i class="ri-close-line text-[12px]" />
              </button>
            </div>
            <div v-if="packageInfo.version" class="font-mono" :class="isDark ? 'text-wt-aux' : 'text-lt-sub'">{{ copy('packages.version', { version: packageInfo.version }) }}</div>
            <div v-if="packageInfo.summary" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ packageInfo.summary }}</div>
            <div v-if="packageInfo['home-page'] || packageInfo.author" class="mt-0.5 font-mono" :class="isDark ? 'text-wt-dim/80' : 'text-lt-aux/90'">
              <span v-if="packageInfo.author">{{ copy('packages.author', { author: packageInfo.author }) }}</span>
              <span v-if="packageInfo['home-page']" class="ml-2">{{ copy('packages.home', { url: packageInfo['home-page'] }) }}</span>
            </div>
            <div v-if="packageInfo.requires" class="mt-0.5 font-mono" :class="isDark ? 'text-wt-dim/80' : 'text-lt-aux/90'">{{ copy('packages.requires', { requirements: packageInfo.requires }) }}</div>
          </div>

          <!-- Operation result with expandable error details -->
          <div v-if="packageActionResult" class="mt-2 text-[10.5px] leading-snug px-2.5 py-1.5 rounded"
            :class="packageActionResult.success
              ? (isDark ? 'bg-emerald-400/8 text-emerald-300/85 border border-emerald-400/15' : 'bg-emerald-50/70 text-emerald-700/85 border border-emerald-100')
              : (isDark ? 'bg-red-400/8 text-red-300/85 border border-red-400/15' : 'bg-red-50/70 text-red-600/85 border border-red-100')">
            <div class="flex items-center gap-1.5">
              <i :class="packageActionResult.success ? 'ri-checkbox-circle-line' : 'ri-error-warning-line'" class="text-[11px]" />
              <span class="flex-1">{{ packageActionResult.success ? copy('packages.operationSuccess') : (packageActionResult.error || copy('packages.operationFailed')) }}</span>
              <button v-if="!packageActionResult.success && (packageActionResult.stderr || packageActionResult.stdout || packageActionResult.command)" @click="showInstallDetail = !showInstallDetail"
                class="text-[10px] underline opacity-80 hover:opacity-100">
                {{ copy(showInstallDetail ? 'packages.collapse' : 'packages.details') }}
              </button>
              <button @click="packageActionResult = null" class="text-[10px] opacity-60 hover:opacity-100">{{ copy('packages.close') }}</button>
            </div>
            <div v-if="showInstallDetail && !packageActionResult.success" class="mt-1.5 space-y-1 font-mono">
              <div v-if="packageActionResult.command" class="text-[9.5px] opacity-70 break-all">$ {{ packageActionResult.command }}</div>
              <div v-if="packageActionResult.stderr" class="text-[9.5px] whitespace-pre-wrap break-all opacity-90 max-h-32 overflow-y-auto">{{ packageActionResult.stderr.slice(-400) }}</div>
              <div v-if="packageActionResult.stdout" class="text-[9.5px] whitespace-pre-wrap break-all opacity-70 max-h-32 overflow-y-auto">{{ packageActionResult.stdout.slice(-400) }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Tip -->
    <div class="rounded-xl p-3" :class="isDark ? 'bg-d3/50 border border-bdr' : 'bg-l3/50 border border-bdrF'">
      <div class="flex items-center gap-2">
        <i class="ri-lightbulb-line text-amber-400 text-[14px] mt-[2px]" />
        <p class="text-[12px] leading-relaxed flex-1" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
          {{ copy('tip') }}
        </p>
      </div>
    </div>

    <MsModal v-model:show="showInstallPackageModal" :width="460" :show-footer="true">
      <template #header>
        <div class="flex items-center gap-2.5">
          <div class="w-7 h-7 rounded-lg flex items-center justify-center"
            :class="isDark ? 'bg-emerald-400/10 border border-emerald-400/20' : 'bg-emerald-50 border border-emerald-100'">
            <i class="ri-add-circle-line text-[15px]" :class="isDark ? 'text-emerald-400' : 'text-emerald-600'" />
          </div>
          <div>
            <div class="text-[13px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('installPackage.title') }}</div>
            <div class="text-[10.5px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('installPackage.subtitle') }}</div>
          </div>
        </div>
      </template>

      <div class="space-y-3">
        <div>
          <label class="block text-[11px] font-medium mb-1.5" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'" for="python-package-input">{{ copy('installPackage.name') }}</label>
          <input id="python-package-input" v-model="installPackageName" type="text" spellcheck="false"
            :placeholder="copy('installPackage.placeholder')" autocomplete="off"
            class="w-full h-9 px-3 rounded-md text-[12px] font-mono"
            :class="isDark ? 'bg-d0 text-wt-main border border-d4 focus:border-brand-400/50' : 'bg-white text-lt-main border border-bdrF focus:border-brand-400/50'"
            @keyup.enter="confirmInstallPackage" />
          <div class="text-[10.5px] mt-1.5" :class="parseInstallInput(installPackageName).valid || !installPackageName.trim() ? (isDark ? 'text-wt-dim' : 'text-lt-aux') : (isDark ? 'text-red-400' : 'text-red-600')">
            {{ installInputHint }}
          </div>
        </div>
      </div>

      <template #footer>
        <button type="button" class="h-8 px-3.5 rounded-md text-[11.5px] font-medium"
          :class="isDark ? 'bg-d4/60 text-wt-aux hover:bg-d4 border border-d4' : 'bg-l4/70 text-lt-aux hover:bg-l4 border border-bdrF'"
          @click="showInstallPackageModal = false">
          {{ copy('actions.cancel') }}
        </button>
        <button type="button" @click="confirmInstallPackage" :disabled="installingPackage || !parseInstallInput(installPackageName).valid"
          class="h-8 px-3.5 rounded-md text-[11.5px] font-medium flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
          :class="isDark ? 'bg-emerald-400/10 text-emerald-400 hover:bg-emerald-400/20 border border-emerald-400/20' : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-100'">
          <span v-if="installingPackage" class="loader-ring" :style="{ '--ring-color': isDark ? '#34D399' : '#059669' }" />
          <i v-else class="ri-download-2-line text-[13px]" />
          {{ installingPackage ? copy('actions.installing') : copy('actions.confirmInstall') }}
        </button>
      </template>
    </MsModal>
  </div>
</template>

<style scoped>
.ctx-pill { display: inline-flex; padding: 1px 5px; border-radius: 3px; font-weight: 600; line-height: 1.4; }
.python-env { container-type: inline-size; }

@container (max-width: 48rem) {
  .python-env.is-english .venv-status-row { flex-wrap: wrap; }
  .python-env.is-english .venv-status-info { flex: 1 1 100%; }
  .python-env.is-english .venv-status-actions { flex: 1 1 100%; flex-wrap: wrap; justify-content: flex-end; }
}

/* Loader ring (spinning) */
.loader-ring {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 1.5px solid transparent;
  border-top-color: var(--ring-color, #6C8AFF);
  border-right-color: var(--ring-color, #6C8AFF);
  animation: ring-spin 0.7s linear infinite;
  display: inline-block;
}
@keyframes ring-spin {
  to { transform: rotate(360deg); }
}

/* Fixed-height package list with scroll */
.pkg-list-wrap {
  max-height: 240px;
  overflow: hidden;
}
.pkg-list-inner {
  max-height: 240px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.pkg-list-inner::-webkit-scrollbar {
  width: 6px;
}
.pkg-list-inner::-webkit-scrollbar-thumb {
  border-radius: 3px;
  background: rgba(128, 128, 128, 0.35);
}
.pkg-list-inner::-webkit-scrollbar-track {
  background: transparent;
}
</style>
