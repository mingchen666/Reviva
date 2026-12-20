<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'

const appStore = useAppStore()
const { t } = useI18n()
const isDark = computed(() => appStore.isDark)
const copy = (key, params) => t(`settings.environment.${key}`, params)

const checking = ref(false)
const checkingKeys = ref(new Set())
const lastCheckedAt = ref(null)
const results = ref({})
const installingPythonOfficeLibs = ref(false)
const pythonOfficeInstallResult = ref(null)
const installingPythonMathVizLibs = ref(false)
const pythonMathVizInstallResult = ref(null)
const pythonStatus = ref(null)

const ENV_GROUPS = [
  {
    labelKey: 'groups.runtime',
    icon: 'ri-terminal-box-line',
    color: 'brand',
    items: [
      { key: 'python', localeKey: 'items.python', usedByKeys: ['items.python.usedBy.0', 'items.python.usedBy.1', 'items.python.usedBy.2'] },
      { key: 'node', localeKey: 'items.node', url: 'https://nodejs.org/', usedByKeys: ['items.node.usedBy.0'] },
    ],
  },
  {
    labelKey: 'groups.packages',
    icon: 'ri-archive-line',
    color: 'emerald',
    items: [
      { key: 'pip', localeKey: 'items.pip', usedByKeys: ['items.pip.usedBy.0'] },
    ],
  },
  {
    labelKey: 'groups.office',
    icon: 'ri-file-text-line',
    color: 'agent',
    items: [
      { key: 'pandoc', localeKey: 'items.pandoc', url: 'https://pandoc.org/installing.html', usedByKeys: ['items.pandoc.usedBy.0'] },
      { key: 'officecli', localeKey: 'items.officecli', url: 'https://github.com/', usedByKeys: ['items.officecli.usedBy.0', 'items.officecli.usedBy.1'] },
      {
        key: 'pythonOfficeLibs',
        localeKey: 'items.pythonOfficeLibs',
        url: 'https://mirrors.aliyun.com/pypi/simple/',
        usedByKeys: ['items.pythonOfficeLibs.usedBy.0', 'items.pythonOfficeLibs.usedBy.1'],
        installAction: 'pythonOfficeLibs',
        installHint: true,
        versionPrefix: false,
      },
    ],
  },
  {
    labelKey: 'groups.media',
    icon: 'ri-movie-line',
    color: 'rose',
    items: [
      { key: 'ffmpeg', localeKey: 'items.ffmpeg', url: 'https://ffmpeg.org/download.html', usedByKeys: ['items.ffmpeg.usedBy.0', 'items.ffmpeg.usedBy.1'] },
      { key: 'manim', localeKey: 'items.manim', url: 'https://docs.manim.community/en/stable/installation.html', usedByKeys: ['items.manim.usedBy.0'] },
      {
        key: 'pythonMathVizLibs',
        localeKey: 'items.pythonMathVizLibs',
        url: 'https://mirrors.aliyun.com/pypi/simple/',
        usedByKeys: ['items.pythonMathVizLibs.usedBy.0', 'items.pythonMathVizLibs.usedBy.1', 'items.pythonMathVizLibs.usedBy.2'],
        installAction: 'pythonMathVizLibs',
        installHint: true,
        versionPrefix: false,
      },
      { key: 'latex', localeKey: 'items.latex', url: 'https://miktex.org/download', usedByKeys: ['items.latex.usedBy.0'] },
      { key: 'dvisvgm', localeKey: 'items.dvisvgm', url: 'https://miktex.org/download', usedByKeys: ['items.dvisvgm.usedBy.0'] },
      { key: 'miktex', localeKey: 'items.miktex', url: 'https://miktex.org/download', usedByKeys: ['items.miktex.usedBy.0', 'items.miktex.usedBy.1'] },
    ],
  },
  {
    labelKey: 'groups.versionControl',
    icon: 'ri-git-branch-line',
    color: 'amber',
    items: [
      { key: 'git', localeKey: 'items.git', url: 'https://git-scm.com/downloads', usedByKeys: ['items.git.usedBy.0'] },
    ],
  },
]

const allKeys = ENV_GROUPS.flatMap(g => g.items.map(i => i.key))

const summary = computed(() => {
  const total = allKeys.length
  const installed = allKeys.filter(k => results.value[k]?.installed).length
  return { total, installed, missing: total - installed }
})

function statusOf(key) {
  const r = results.value[key]
  if (!r) return 'unknown'
  return r.installed ? 'ok' : 'missing'
}

function versionText(item) {
  const version = results.value[item.key]?.version || '?'
  return item.versionPrefix === false ? version : `v${version}`
}

async function checkAll() {
  if (checking.value) return
  checking.value = true
  allKeys.forEach(k => checkingKeys.value.add(k))
  try {
    const res = await window.electronAPI?.checkEnv?.(allKeys)
    if (res?.success) {
      results.value = res.data || {}
      lastCheckedAt.value = new Date()
    }
  } finally {
    checking.value = false
    checkingKeys.value.clear()
  }
}

async function checkOne(key) {
  if (checkingKeys.value.has(key)) return
  checkingKeys.value.add(key)
  try {
    const res = await window.electronAPI?.checkEnv?.([key])
    if (res?.success && res.data?.[key]) {
      results.value = { ...results.value, [key]: res.data[key] }
    }
  } finally {
    checkingKeys.value.delete(key)
  }
}

function openInstall(url) {
  if (!url) return
  window.electronAPI?.openExternal?.(url)
}

async function installPythonOfficeLibs() {
  if (installingPythonOfficeLibs.value) return
  if (!pythonStatus.value?.venv?.ready) {
    pythonOfficeInstallResult.value = { success: false, error: copy('installation.requiresVenv') }
    return
  }
  installingPythonOfficeLibs.value = true
  pythonOfficeInstallResult.value = null
  checkingKeys.value.add('pythonOfficeLibs')
  try {
    const installer = window.electronAPI?.installPythonOfficeLibs
    if (!installer) {
      pythonOfficeInstallResult.value = { success: false, error: copy('installation.officeUnavailable') }
      return
    }
    const res = await installer()
    pythonOfficeInstallResult.value = res
    if (res?.check) {
      results.value = { ...results.value, pythonOfficeLibs: res.check }
    } else {
      const checkRes = await window.electronAPI?.checkEnv?.(['pythonOfficeLibs'])
      if (checkRes?.success && checkRes.data?.pythonOfficeLibs) {
        results.value = { ...results.value, pythonOfficeLibs: checkRes.data.pythonOfficeLibs }
      }
    }
  } finally {
    checkingKeys.value.delete('pythonOfficeLibs')
    installingPythonOfficeLibs.value = false
  }
}

async function installPythonMathVizLibs() {
  if (installingPythonMathVizLibs.value) return
  if (!pythonStatus.value?.venv?.ready) {
    pythonMathVizInstallResult.value = { success: false, error: copy('installation.requiresVenv') }
    return
  }
  installingPythonMathVizLibs.value = true
  pythonMathVizInstallResult.value = null
  checkingKeys.value.add('pythonMathVizLibs')
  try {
    const installer = window.electronAPI?.installPythonMathVizLibs
    if (!installer) {
      pythonMathVizInstallResult.value = { success: false, error: copy('installation.mathUnavailable') }
      return
    }
    const res = await installer()
    pythonMathVizInstallResult.value = res
    if (res?.check) {
      results.value = { ...results.value, pythonMathVizLibs: res.check }
    } else {
      const checkRes = await window.electronAPI?.checkEnv?.(['pythonMathVizLibs'])
      if (checkRes?.success && checkRes.data?.pythonMathVizLibs) {
        results.value = { ...results.value, pythonMathVizLibs: checkRes.data.pythonMathVizLibs }
      }
    }
  } finally {
    checkingKeys.value.delete('pythonMathVizLibs')
    installingPythonMathVizLibs.value = false
  }
}

function copyCmd(text) {
  navigator.clipboard?.writeText(text)
}
async function loadPythonStatus() {
  try {
    const res = await window.electronAPI?.getPythonStatus?.()
    if (res?.success) {
      pythonStatus.value = res.data
    }
  } catch {}
}

function colorClass(color, isDark, kind = 'text') {
  const map = {
    brand: { text: isDark ? 'text-brand-400' : 'text-brand-500', bg: isDark ? 'bg-brand-400/10 border-brand-400/20' : 'bg-brand-50 border-brand-100' },
    emerald: { text: isDark ? 'text-emerald-400' : 'text-emerald-600', bg: isDark ? 'bg-emerald-400/10 border-emerald-400/20' : 'bg-emerald-50 border-emerald-100' },
    agent: { text: isDark ? 'text-agent-400' : 'text-agent-500', bg: isDark ? 'bg-agent-400/10 border-agent-400/20' : 'bg-violet-50 border-violet-100' },
    rose: { text: isDark ? 'text-rose-400' : 'text-rose-500', bg: isDark ? 'bg-rose-400/10 border-rose-400/20' : 'bg-rose-50 border-rose-100' },
    amber: { text: isDark ? 'text-amber-400' : 'text-amber-600', bg: isDark ? 'bg-amber-400/10 border-amber-400/20' : 'bg-amber-50 border-amber-100' },
  }
  return map[color]?.[kind] || ''
}

const formattedTime = computed(() => {
  if (!lastCheckedAt.value) return copy('summary.notChecked')
  const t = lastCheckedAt.value
  const Y = t.getFullYear()
  const M = String(t.getMonth() + 1).padStart(2, '0')
  const D = String(t.getDate()).padStart(2, '0')
  const h = String(t.getHours()).padStart(2, '0')
  const m = String(t.getMinutes()).padStart(2, '0')
  const s = String(t.getSeconds()).padStart(2, '0')
  return `${Y}-${M}-${D} ${h}:${m}:${s}`
})

onMounted(() => { checkAll() })
onMounted(() => { loadPythonStatus() })
</script>

<template>
  <div class="environment max-w-6xl mx-auto px-6 lg:px-8 py-6 space-y-5">
    <!-- Info Banner + Summary -->
    <div class="rounded-xl p-3" :class="isDark ? 'bg-emerald-400/6 border border-emerald-400/20' : 'bg-emerald-50/60 border border-emerald-100'">
      <div class="flex items-start gap-2">
        <i class="ri-tools-line text-emerald-400 text-[14px] mt-[1px]" />
        <div class="flex-1 min-w-0">
          <div class="text-[12px] font-semibold mb-0.5" :class="isDark ? 'text-emerald-400' : 'text-emerald-600'">{{ copy('banner.title') }}</div>
          <p class="text-[11px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
            {{ copy('banner.description') }}
          </p>
        </div>
      </div>
    </div>

    <!-- Summary Bar -->
    <div class="rounded-xl p-4 flex items-center gap-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-3 flex-1">
        <div class="flex items-center gap-1.5">
          <div class="w-2 h-2 rounded-full bg-emerald-400" />
          <span class="text-[12px] font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('summary.installed') }}</span>
          <span class="fs-title font-bold" :class="isDark ? 'text-emerald-400' : 'text-emerald-600'">{{ summary.installed }}</span>
        </div>
        <div class="w-px h-4" :class="isDark ? 'bg-d4' : 'bg-bdrF'" />
        <div class="flex items-center gap-1.5">
          <div class="w-2 h-2 rounded-full bg-red-400" />
          <span class="text-[12px] font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('summary.missing') }}</span>
          <span class="fs-title font-bold" :class="isDark ? 'text-red-400' : 'text-red-500'">{{ summary.missing }}</span>
        </div>
        <div class="w-px h-4" :class="isDark ? 'bg-d4' : 'bg-bdrF'" />
        <div class="flex items-center gap-1.5">
          <span class="text-[11px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('summary.total', { count: summary.total }) }}</span>
        </div>
        <div class="w-px h-4" :class="isDark ? 'bg-d4' : 'bg-bdrF'" />
        <div class="flex items-center gap-1.5">
          <i class="ri-time-line text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <span class="text-[11px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ formattedTime }}</span>
        </div>
      </div>
      <button @click="checkAll" :disabled="checking"
        class="env-refresh-btn h-8 px-3 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-all disabled:cursor-not-allowed relative overflow-hidden"
        :class="[
          checking ? 'is-checking' : '',
          isDark ? 'bg-brand-400/10 text-brand-400 hover:bg-brand-400/20 border border-brand-400/20' : 'bg-brand-50 text-brand-500 hover:bg-brand-100 border border-brand-100'
        ]">
        <!-- Animated progress sweep while checking -->
        <span v-if="checking" class="absolute inset-0 sweep-bar pointer-events-none"
          :class="isDark ? 'bg-brand-400/15' : 'bg-brand-100/80'" />
        <span v-if="checking" class="relative flex items-center gap-1.5">
          <span class="loader-ring" :style="{ '--ring-color': isDark ? '#6C8AFF' : '#4A6CFF' }" />
          {{ copy('actions.checking') }}
        </span>
        <span v-else class="relative flex items-center gap-1.5">
          <i class="ri-refresh-line text-[12px]" />
          {{ copy('actions.recheck') }}
        </span>
      </button>
    </div>

    <div v-for="g in ENV_GROUPS" :key="g.labelKey" class="rounded-xl p-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-2 mb-4">
        <i :class="`${g.icon} text-[14px] ${colorClass(g.color, isDark)}`" />
        <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy(g.labelKey) }}</span>
      </div>
      <div class="space-y-2">
        <div v-for="item in g.items" :key="item.key"
          :data-env-item="item.key"
          class="flex items-center gap-3 py-2.5 px-3 rounded-lg"
          :class="isDark ? 'bg-d0/60 border border-d4 hover:bg-d0' : 'bg-l2/60 border border-bdrF hover:bg-l2'">
          <!-- Status Dot -->
          <div class="w-7 h-7 rounded-md flex items-center justify-center shrink-0 relative"
            :class="statusOf(item.key) === 'ok'
              ? (isDark ? 'bg-emerald-400/10 border border-emerald-400/20' : 'bg-emerald-50 border border-emerald-100')
              : statusOf(item.key) === 'missing'
                ? (isDark ? 'bg-red-400/10 border border-red-400/20' : 'bg-red-50 border border-red-100')
                : (isDark ? 'bg-d4 border border-d4' : 'bg-l4 border border-bdrF')">
            <span v-if="checkingKeys.has(item.key)" class="loader-ring" :style="{ '--ring-color': isDark ? '#6C8AFF' : '#4A6CFF' }" />
            <template v-else>
              <i v-if="statusOf(item.key) === 'ok'" class="ri-check-line text-[14px]" :class="isDark ? 'text-emerald-400' : 'text-emerald-600'" />
              <i v-else-if="statusOf(item.key) === 'missing'" class="ri-close-line text-[14px]" :class="isDark ? 'text-red-400' : 'text-red-500'" />
              <i v-else class="ri-question-line text-[14px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
            </template>
          </div>

          <!-- Name + Desc -->
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2 mb-0.5 flex-wrap">
              <span class="text-[12.5px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy(`${item.localeKey}.name`) }}</span>
              <span v-if="statusOf(item.key) === 'ok'" class="ctx-pill text-[9px]"
                :class="isDark ? 'bg-emerald-400/10 text-emerald-400 border border-emerald-400/20' : 'bg-emerald-50 text-emerald-600 border border-emerald-100'">
                {{ versionText(item) }}
              </span>
              <span v-else-if="statusOf(item.key) === 'missing'" class="ctx-pill text-[9px]"
                :class="isDark ? 'bg-red-400/10 text-red-400 border border-red-400/20' : 'bg-red-50 text-red-500 border border-red-100'">
                {{ copy('status.notInstalled') }}
              </span>
              <span v-else class="ctx-pill text-[9px]"
                :class="isDark ? 'bg-d4 text-wt-dim border border-d4' : 'bg-l4 text-lt-aux border border-bdrF'">
                {{ copy('status.checking') }}
              </span>
            </div>
            <div class="fs-caption leading-relaxed" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy(`${item.localeKey}.description`) }}</div>
            <div v-if="item.installHint" class="mt-1 text-[9.5px] leading-relaxed" :class="isDark ? 'text-wt-dim/80' : 'text-lt-aux/90'">
              {{ copy(`${item.localeKey}.installHint`) }}
            </div>
            <div v-if="statusOf(item.key) === 'missing' && results[item.key]?.raw"
              class="mt-1 text-[9.5px] font-mono leading-snug px-1.5 py-1 rounded whitespace-pre-wrap break-all"
              :class="isDark ? 'bg-red-400/8 text-red-300/80 border border-red-400/15' : 'bg-red-50/70 text-red-600/80 border border-red-100'"
              :title="results[item.key].raw">
              {{ results[item.key].raw.length > 140 ? results[item.key].raw.slice(0, 140) + '…' : results[item.key].raw }}
            </div>
            <div v-if="statusOf(item.key) === 'ok' && results[item.key]?.via"
              class="mt-0.5 text-[9px] font-mono" :class="isDark ? 'text-wt-dim/70' : 'text-lt-aux/80'">
              ✓ {{ copy('status.via') }} <span :class="isDark ? 'text-emerald-400/80' : 'text-emerald-600/80'">{{ results[item.key].via }}</span>
            </div>
            <div v-if="item.usedBy?.length" class="flex items-center gap-1 mt-1 flex-wrap">
              <span class="text-[9px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('status.usedBy') }}</span>
              <span v-for="(key, i) in item.usedByKeys" :key="i" class="text-[9px] px-1.5 py-[1px] rounded font-mono"
                :class="isDark ? 'bg-d4/80 text-wt-aux' : 'bg-l4 text-lt-aux'">{{ copy(key) }}</span>
            </div>
            <div v-if="item.key === 'pythonOfficeLibs' && pythonOfficeInstallResult"
              class="mt-1.5 text-[9.5px] leading-snug px-1.5 py-1 rounded whitespace-pre-wrap break-all"
              :class="pythonOfficeInstallResult.success
                ? (isDark ? 'bg-emerald-400/8 text-emerald-300/85 border border-emerald-400/15' : 'bg-emerald-50/70 text-emerald-700/85 border border-emerald-100')
                : (isDark ? 'bg-red-400/8 text-red-300/85 border border-red-400/15' : 'bg-red-50/70 text-red-600/85 border border-red-100')">
              {{ pythonOfficeInstallResult.success ? copy('installation.completed') : (pythonOfficeInstallResult.error || copy('installation.failed')) }}
              <span v-if="pythonOfficeInstallResult.command" class="block font-mono mt-0.5">{{ pythonOfficeInstallResult.command }}</span>
              <span v-if="!pythonOfficeInstallResult.success && (pythonOfficeInstallResult.stderr || pythonOfficeInstallResult.stdout || pythonOfficeInstallResult.detail)" class="block font-mono mt-0.5">
                {{ (pythonOfficeInstallResult.stderr || pythonOfficeInstallResult.stdout || pythonOfficeInstallResult.detail).slice(-260) }}
              </span>
            </div>
            <div v-if="item.key === 'pythonMathVizLibs' && pythonMathVizInstallResult"
              class="mt-1.5 text-[9.5px] leading-snug px-1.5 py-1 rounded whitespace-pre-wrap break-all"
              :class="pythonMathVizInstallResult.success
                ? (isDark ? 'bg-emerald-400/8 text-emerald-300/85 border border-emerald-400/15' : 'bg-emerald-50/70 text-emerald-700/85 border border-emerald-100')
                : (isDark ? 'bg-red-400/8 text-red-300/85 border border-red-400/15' : 'bg-red-50/70 text-red-600/85 border border-red-100')">
              {{ pythonMathVizInstallResult.success ? copy('installation.completed') : (pythonMathVizInstallResult.error || copy('installation.failed')) }}
              <span v-if="pythonMathVizInstallResult.command" class="block font-mono mt-0.5">{{ pythonMathVizInstallResult.command }}</span>
              <span v-if="!pythonMathVizInstallResult.success && (pythonMathVizInstallResult.stderr || pythonMathVizInstallResult.stdout || pythonMathVizInstallResult.detail)" class="block font-mono mt-0.5">
                {{ (pythonMathVizInstallResult.stderr || pythonMathVizInstallResult.stdout || pythonMathVizInstallResult.detail).slice(-260) }}
              </span>
            </div>
          </div>

          <!-- Actions -->
          <div class="flex items-center gap-1.5 shrink-0">
            <button @click="checkOne(item.key)" :disabled="checkingKeys.has(item.key)" :title="copy('actions.recheck')"
              class="w-7 h-7 rounded-md flex items-center justify-center transition-colors disabled:opacity-50"
              :class="isDark ? 'bg-d4/50 text-wt-aux hover:bg-d4 hover:text-wt-sub' : 'bg-l4/70 text-lt-aux hover:bg-l4 hover:text-lt-sub'">
              <i class="ri-refresh-line text-[12px]" :class="checkingKeys.has(item.key) ? 'animate-spin' : ''" />
            </button>
            <button v-if="item.installAction === 'pythonOfficeLibs' && statusOf(item.key) !== 'ok'"
              @click="installPythonOfficeLibs"
              :disabled="installingPythonOfficeLibs"
              :title="copy('installation.aliyunTitle')"
              class="h-7 px-2.5 rounded-md text-[10px] font-medium flex items-center gap-1 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              :class="isDark ? 'bg-emerald-400/10 text-emerald-400 hover:bg-emerald-400/20 border border-emerald-400/20' : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-100'">
              <span v-if="installingPythonOfficeLibs" class="loader-ring" :style="{ '--ring-color': isDark ? '#34D399' : '#059669' }" />
              <i v-else class="ri-download-cloud-line text-[11px]" />
              {{ installingPythonOfficeLibs ? copy('installation.installing') : copy('installation.oneClick') }}
            </button>
            <button v-if="item.installAction === 'pythonMathVizLibs' && statusOf(item.key) !== 'ok'"
              @click="installPythonMathVizLibs"
              :disabled="installingPythonMathVizLibs"
              :title="copy('installation.aliyunTitle')"
              class="h-7 px-2.5 rounded-md text-[10px] font-medium flex items-center gap-1 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              :class="isDark ? 'bg-emerald-400/10 text-emerald-400 hover:bg-emerald-400/20 border border-emerald-400/20' : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100 border border-emerald-100'">
              <span v-if="installingPythonMathVizLibs" class="loader-ring" :style="{ '--ring-color': isDark ? '#34D399' : '#059669' }" />
              <i v-else class="ri-download-cloud-line text-[11px]" />
              {{ installingPythonMathVizLibs ? copy('installation.installing') : copy('installation.oneClick') }}
            </button>
            <button v-if="statusOf(item.key) !== 'ok'" @click="openInstall(item.url)" :title="copy('installation.guideTitle')"
              class="h-7 px-2.5 rounded-md text-[10px] font-medium flex items-center gap-1 transition-colors"
              :class="isDark ? 'bg-brand-400/10 text-brand-400 hover:bg-brand-400/20 border border-brand-400/20' : 'bg-brand-50 text-brand-500 hover:bg-brand-100 border border-brand-100'">
              <i class="ri-download-line text-[11px]" /> {{ copy('installation.guide') }}
            </button>
            <button v-else @click="openInstall(item.url)" :title="copy('installation.officialSite')"
              class="w-7 h-7 rounded-md flex items-center justify-center transition-colors"
              :class="isDark ? 'bg-d4/50 text-wt-aux hover:bg-d4 hover:text-wt-sub' : 'bg-l4/70 text-lt-aux hover:bg-l4 hover:text-lt-sub'">
              <i class="ri-external-link-line text-[12px]" />
            </button>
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
  </div>
</template>

<style scoped>
.ctx-pill { display: inline-flex; padding: 1px 5px; border-radius: 3px; font-weight: 600; line-height: 1.4; }
.section-title { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; }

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

/* Refresh button checking state */
.env-refresh-btn.is-checking {
  animation: btn-pulse 1.4s ease-in-out infinite;
}
@keyframes btn-pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(108, 138, 255, 0.35); }
  50% { box-shadow: 0 0 0 4px rgba(108, 138, 255, 0); }
}

/* Sweeping bar across button */
.sweep-bar {
  transform: translateX(-100%);
  animation: sweep 1.2s ease-in-out infinite;
  width: 100%;
}
@keyframes sweep {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(100%); }
}
</style>
