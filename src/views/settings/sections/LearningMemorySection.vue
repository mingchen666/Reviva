<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useAppStore } from '@/stores/app'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import { t, resolvedLocale } from '@/i18n'

const appStore = useAppStore()
const isDark = computed(() => appStore.isDark)
const msg = useMessage()
const mbox = useMessageBox()

const DEFAULT_SETTINGS = {
  enabled: false,
  allowConversationAnalysis: true,
}

const EMPTY_OVERVIEW = {
  settings: { ...DEFAULT_SETTINGS },
  tracks: [],
  concepts: [],
  capabilities: [],
  preferences: [],
  recentEvents: [],
}

const settings = reactive({ ...DEFAULT_SETTINGS })
const overview = ref({ ...EMPTY_OVERVIEW })
const runtime = ref({ mode: 'agent_tool', toolBound: false })
const loading = ref(true)
const saving = ref(false)
const loadError = ref('')
let refreshTimer = null
let stopUpdatedListener = null

const learningApi = () => window.electronAPI?.learningMemory

async function callApi(method, ...args) {
  const handler = learningApi()?.[method]
  if (typeof handler !== 'function') throw new Error(t('settings.learningMemory.errors.serviceUnavailable'))
  const result = await handler(...args)
  if (!result?.success) throw new Error(result?.error || t('settings.learningMemory.errors.operationFailed'))
  return result.data
}

async function loadAll({ silent = false } = {}) {
  if (!learningApi()) {
    loading.value = false
    return
  }
  if (!silent) loading.value = true
  try {
    const [savedSettings, savedOverview, savedRuntime] = await Promise.all([
      callApi('getSettings'),
      callApi('getOverview'),
      callApi('getRuntimeStatus'),
    ])
    Object.assign(settings, DEFAULT_SETTINGS, savedSettings || savedOverview?.settings || {})
    overview.value = savedOverview || { ...EMPTY_OVERVIEW }
    runtime.value = savedRuntime || { mode: 'agent_tool', toolBound: settings.enabled }
    loadError.value = ''
  } catch (error) {
    loadError.value = error?.message || t('settings.learningMemory.errors.loadFailed')
    if (!silent) msg.error(loadError.value, { title: t('settings.learningMemory.errors.loadFailed'), duration: 5000 })
  } finally {
    loading.value = false
  }
}

function queueRefresh() {
  if (refreshTimer) clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => {
    refreshTimer = null
    loadAll({ silent: true })
  }, 160)
}

/* Derived state */
const DIMENSION_KEYS = ['tracks', 'concepts', 'capabilities', 'preferences']

const totalItems = computed(() =>
  DIMENSION_KEYS.reduce((sum, key) => sum + (overview.value[key]?.length || 0), 0),
)
const pendingCount = computed(() =>
  DIMENSION_KEYS.reduce(
    (sum, key) => sum + (overview.value[key] || []).filter(item => item.status === 'hypothesis').length,
    0,
  ),
)
const hasData = computed(() => totalItems.value > 0)

const toolStatus = computed(() => {
  if (!settings.enabled) return { label: t('settings.learningMemory.status.disabled'), tone: 'muted', icon: 'ri-link-unlink-m' }
  if (!runtime.value?.toolBound) return { label: t('settings.learningMemory.status.unavailable'), tone: 'warning', icon: 'ri-link-unlink-m' }
  return { label: t('settings.learningMemory.status.available'), tone: 'success', icon: 'ri-link-m' }
})

/* Recent events */
function eventText(ev) {
  const action = t(`settings.learningMemory.events.${ev?.eventType || 'fallback'}`)
  const target = ev?.targetLabel || ev?.targetMeaning || ''
  return target ? t('settings.learningMemory.events.withTarget', { action, target }) : action
}
function eventTime(ev) {
  return formatDate(ev?.occurredAt || ev?.createdAt || '')
}
const recentEvents = computed(() => (overview.value.recentEvents || []).slice(0, 6))
const olderEventCount = computed(() =>
  Math.max(0, (overview.value.recentEvents || []).length - recentEvents.value.length),
)
const lastEventAt = computed(() => {
  const latest = (overview.value.recentEvents || [])[0]
  return latest ? eventTime(latest) : ''
})

function emptyGuide(kind) {
  const subjects = {
    tracks: t('settings.learningMemory.subjects.tracks'),
    concepts: t('settings.learningMemory.subjects.concepts'),
    capabilities: t('settings.learningMemory.subjects.capabilities'),
    preferences: t('settings.learningMemory.subjects.preferences'),
  }
  const subject = subjects[kind] || t('settings.learningMemory.subjects.fallback')
  if (!settings.enabled) {
    return { type: 'info', text: t('settings.learningMemory.guides.disabled', { subject }) }
  }
  if (!runtime.value?.toolBound) {
    return { type: 'info', text: t('settings.learningMemory.guides.unavailable', { subject }) }
  }
  if (kind === 'capabilities' && settings.allowConversationAnalysis === false) {
    return { type: 'info', text: t('settings.learningMemory.guides.capabilityAnalysisOff') }
  }

  const guides = {
    tracks: { type: 'example', text: t('settings.learningMemory.guides.goalExample') },
    concepts: { type: 'info', text: t('settings.learningMemory.guides.concepts') },
    capabilities: { type: 'info', text: t('settings.learningMemory.guides.capabilities') },
    preferences: { type: 'example', text: t('settings.learningMemory.guides.preferencesExample') },
  }
  return guides[kind]
}

/* Overview cards */
const overviewCards = computed(() => {
  const tracks = overview.value.tracks || []
  const concepts = overview.value.concepts || []
  const capabilities = overview.value.capabilities || []
  const preferences = overview.value.preferences || []
  return [
    {
      key: 'tracks', title: t('settings.learningMemory.cards.tracks.title'), icon: 'ri-route-line', color: 'brand',
      empty: t('settings.learningMemory.cards.tracks.empty'),
      guide: emptyGuide('tracks'),
      total: tracks.length,
      items: tracks.slice(0, 5).map(item => ({ ...item, label: item.title, meaning: item.goal, evidenceCount: null })),
    },
    {
      key: 'concepts', title: t('settings.learningMemory.cards.concepts.title'), icon: 'ri-book-open-line', color: 'violet',
      empty: t('settings.learningMemory.cards.concepts.empty'),
      guide: emptyGuide('concepts'),
      total: concepts.length,
      items: concepts.slice(0, 5),
    },
    {
      key: 'capabilities', title: t('settings.learningMemory.cards.capabilities.title'), icon: 'ri-tools-line', color: 'emerald',
      empty: t('settings.learningMemory.cards.capabilities.empty'),
      guide: emptyGuide('capabilities'),
      total: capabilities.length,
      items: capabilities.slice(0, 5),
    },
    {
      key: 'preferences', title: t('settings.learningMemory.cards.preferences.title'), icon: 'ri-compass-3-line', color: 'amber',
      empty: t('settings.learningMemory.cards.preferences.empty'),
      guide: emptyGuide('preferences'),
      total: preferences.length,
      items: preferences.slice(0, 5).map(item => ({
        ...item,
        label: item.strategy,
        meaning: [item.meaning, ...Object.values(item.conditions || {}).filter(Boolean)].filter(Boolean).join(' · '),
      })),
    },
  ]
})

/* Style helpers */
function toneClass(tone) {
  const map = {
    muted: isDark.value ? 'bg-d4 text-wt-dim border-d4' : 'bg-l4 text-lt-aux border-bdrF',
    brand: isDark.value ? 'bg-brand-400/10 text-brand-400 border-brand-400/20' : 'bg-brand-50 text-brand-600 border-brand-200',
    success: isDark.value ? 'bg-emerald-400/10 text-emerald-400 border-emerald-400/20' : 'bg-emerald-50 text-emerald-600 border-emerald-200',
    warning: isDark.value ? 'bg-amber-400/10 text-amber-400 border-amber-400/20' : 'bg-amber-50 text-amber-600 border-amber-200',
  }
  return `border ${map[tone] || map.muted}`
}

function statusTone(status) {
  if (status === 'hypothesis') return 'warning'
  if (['reliable', 'stable', 'active', 'completed'].includes(status)) return 'success'
  if (['rejected', 'paused'].includes(status)) return 'muted'
  return 'brand'
}

function colorClasses(color) {
  const map = {
    brand: isDark.value ? 'bg-brand-400/12 text-brand-400' : 'bg-brand-50 text-brand-600',
    violet: isDark.value ? 'bg-violet-400/12 text-violet-400' : 'bg-violet-50 text-violet-600',
    emerald: isDark.value ? 'bg-emerald-400/12 text-emerald-400' : 'bg-emerald-50 text-emerald-600',
    amber: isDark.value ? 'bg-amber-400/12 text-amber-400' : 'bg-amber-50 text-amber-600',
  }
  return map[color] || map.brand
}

function colorText(color) {
  const map = {
    brand: isDark.value ? 'text-brand-400' : 'text-brand-600',
    violet: isDark.value ? 'text-violet-400' : 'text-violet-600',
    emerald: isDark.value ? 'text-emerald-400' : 'text-emerald-600',
    amber: isDark.value ? 'text-amber-400' : 'text-amber-600',
  }
  return map[color] || map.brand
}

function statusLabel(key, status) {
  const labels = {
    tracks: ['hypothesis', 'active', 'paused', 'completed'],
    concepts: ['hypothesis', 'exposed', 'learning', 'usable', 'stable'],
    capabilities: ['hypothesis', 'observed', 'developing', 'reliable'],
    preferences: ['hypothesis', 'active', 'rejected'],
  }
  return labels[key]?.includes(status)
    ? t(`settings.learningMemory.statuses.${key}.${status}`)
    : status || t('settings.learningMemory.status.unclassified')
}

function formatDate(value) {
  if (!value) return ''
  const raw = String(value)
  const text = raw.slice(0, 16).replace('T', ' ')
  if (resolvedLocale.value === 'zh-CN') return text.length > 16 ? text.slice(0, 16) : text
  const date = new Date(`${raw.slice(0, 10)}T${raw.slice(11, 16) || '00:00'}:00Z`)
  if (Number.isNaN(date.getTime())) return text.length > 16 ? text.slice(0, 16) : text
  return new Intl.DateTimeFormat(resolvedLocale.value, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
  }).format(date)
}

/* Actions */
async function savePatch(patch, successKey = '') {
  if (saving.value) return false
  saving.value = true
  try {
    const next = await callApi('updateSettings', patch)
    if (next) Object.assign(settings, next)
    if (successKey) msg.success(t(successKey), { duration: 2600 })
    await loadAll({ silent: true })
    return true
  } catch (error) {
    msg.error(error?.message || t('settings.learningMemory.errors.saveFailed'), { title: t('settings.learningMemory.errors.saveFailed'), duration: 5000 })
    await loadAll({ silent: true })
    return false
  } finally {
    saving.value = false
  }
}

async function toggleEnabled(value) {
  await savePatch(
    { enabled: value },
    value ? 'settings.learningMemory.confirmation.saved' : 'settings.learningMemory.confirmation.paused',
  )
}

async function toggleObservation(value) {
  await savePatch({ allowConversationAnalysis: value })
}

async function clearAll() {
  const confirmed = await mbox.confirm({
    title: t('settings.learningMemory.confirmation.title'),
    subtitle: t('settings.learningMemory.confirmation.subtitle'),
    message: t('settings.learningMemory.confirmation.message'),
    variant: 'danger',
    confirmText: t('settings.learningMemory.confirmation.confirm'),
    cancelText: t('common.cancel'),
  })
  if (!confirmed) return
  saving.value = true
  try {
    await callApi('clearAll')
    msg.success(
      settings.enabled ? t('settings.learningMemory.confirmation.successEnabled') : t('settings.learningMemory.confirmation.successDisabled'),
      { duration: 3200 },
    )
    await loadAll({ silent: true })
  } catch (error) {
    msg.error(error?.message || t('settings.learningMemory.confirmation.failure'), { title: t('settings.learningMemory.confirmation.failure'), duration: 5000 })
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  await loadAll()
  stopUpdatedListener = learningApi()?.onUpdated?.(() => queueRefresh()) || null
})

onBeforeUnmount(() => {
  if (refreshTimer) clearTimeout(refreshTimer)
  if (typeof stopUpdatedListener === 'function') stopUpdatedListener()
  else learningApi()?.removeUpdatedListeners?.()
})
</script>

<template>
  <div class="learning-memory-page max-w-6xl mx-auto px-4 lg:px-6 py-5 space-y-4">
    <!-- Intro -->
    <div class="rounded-xl p-4 flex items-start gap-3" :class="isDark ? 'bg-brand-400/6 border border-brand-400/15' : 'bg-brand-50 border border-brand-100'">
      <div class="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" :class="isDark ? 'bg-brand-400/15' : 'bg-brand-100'">
        <i class="ri-seedling-line text-[17px]" :class="isDark ? 'text-brand-400' : 'text-brand-600'" />
      </div>
      <div class="min-w-0 flex-1">
      <div class="text-[13px] font-semibold" :class="isDark ? 'text-brand-400' : 'text-brand-600'">{{ t('settings.learningMemory.page.introTitle') }}</div>
        <div class="text-[12px] mt-1 leading-relaxed" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
          {{ t('settings.learningMemory.page.intro') }}
        </div>
      </div>
      <div v-if="!loading && hasData" class="hidden sm:flex flex-col items-end shrink-0 text-right">
        <div class="text-[16px] font-bold leading-tight tabular-nums" :class="isDark ? 'text-brand-400' : 'text-brand-600'">{{ totalItems }}</div>
        <div class="text-[9.5px] mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t(`settings.learningMemory.page.itemSummary${totalItems === 1 ? 'Singular' : 'Plural'}`) }}{{ pendingCount ? ` · ${t('settings.learningMemory.page.pendingSummary', { count: pendingCount })}` : '' }}</div>
      </div>
    </div>

    <div v-if="loadError" class="rounded-lg px-3 py-2 text-[11px]" :class="isDark ? 'bg-red-400/10 text-red-300 border border-red-400/20' : 'bg-red-50 text-red-600 border border-red-200'">
      <i class="ri-error-warning-line mr-1" />{{ loadError }}
    </div>

    <div v-if="loading" class="rounded-xl py-14 text-center" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
      <i class="ri-loader-4-line text-[22px] animate-spin" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
      <div class="text-[12px] mt-2" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.learningMemory.page.loading') }}</div>
    </div>

    <template v-else>
      <!-- Settings -->
      <section class="rounded-xl overflow-hidden" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
<div class="px-4 py-3.5 flex items-center gap-3 border-b" :class="isDark ? 'border-bdr' : 'border-bdrF'">
  <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-d3 text-wt-sub' : 'bg-l3 text-lt-sub'"><i class="ri-leaf-line text-[16px]" /></div>
  <div class="min-w-0 flex-1">
    <div class="text-[12.5px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.learningMemory.page.sectionTitle') }}</div>
    <div class="text-[10.5px] mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.learningMemory.page.sectionHint') }}</div>
    <div class="flex items-center gap-1 mt-0.5 text-[10.5px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
      <i class="ri-coin-line text-[11px]" :class="isDark ? 'text-amber-300' : 'text-amber-500'" />
      <span>{{ t('settings.learningMemory.page.tokenNote') }}</span>
    </div>
  </div>
  <button class="toggle" :class="settings.enabled ? 'on' : (isDark ? 'off' : 'light-off')" :disabled="saving" role="switch" :aria-checked="settings.enabled" :aria-label="t('settings.learningMemory.page.enabledLabel')" @click="toggleEnabled(!settings.enabled)" />
</div>

        <div class="px-4 py-3.5 flex items-center gap-3 border-b" :class="isDark ? 'border-bdr' : 'border-bdrF'">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-d3 text-wt-sub' : 'bg-l3 text-lt-sub'"><i class="ri-links-line text-[16px]" /></div>
          <div class="min-w-0 flex-1">
      <div class="text-[12px] font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.learningMemory.page.usageTitle') }}</div>
      <div class="text-[10.5px] mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.learningMemory.page.usageHint') }}</div>
      <div v-if="settings.enabled && !runtime.toolBound" class="text-[10.5px] mt-0.5" :class="isDark ? 'text-amber-300' : 'text-amber-600'">{{ t('settings.learningMemory.page.toolUnavailable') }}</div>
          </div>
          <span class="ctx-pill text-[10px]" :class="toneClass(toolStatus.tone)"><i :class="`${toolStatus.icon} mr-1`" />{{ toolStatus.label }}</span>
        </div>

        <div class="px-4 py-3.5 flex items-center gap-3">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-d3 text-wt-sub' : 'bg-l3 text-lt-sub'"><i class="ri-chat-history-line text-[16px]" /></div>
          <div class="min-w-0 flex-1">
      <div class="text-[12px] font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.learningMemory.page.observationTitle') }}</div>
      <div class="text-[10.5px] mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.learningMemory.page.observationHint') }}</div>
          </div>
  <button class="toggle" :class="settings.allowConversationAnalysis ? 'on' : (isDark ? 'off' : 'light-off')" :disabled="saving || !settings.enabled" role="switch" :aria-checked="settings.allowConversationAnalysis" :aria-label="t('settings.learningMemory.page.observationLabel')" @click="toggleObservation(!settings.allowConversationAnalysis)" />
        </div>
      </section>

      <!-- Profile overview -->
      <section>
        <div class="flex items-center justify-between mb-2 px-1">
          <div>
        <div class="text-[13px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.learningMemory.page.overviewTitle') }}</div>
        <div class="text-[11px] mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.learningMemory.page.overviewHint') }}</div>
          </div>
          <span class="inline-flex items-center gap-1 text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
        <i class="ri-shield-check-line text-[11px]" /> {{ t('settings.learningMemory.page.localStorage') }}
          </span>
        </div>


        <!-- Paused or empty guidance -->
        <div v-if="!settings.enabled && hasData" class="mb-3 flex items-center gap-2 rounded-lg px-3 py-2 text-[11px]" :class="isDark ? 'bg-amber-400/10 text-amber-300 border border-amber-400/20' : 'bg-amber-50 text-amber-700 border border-amber-200'">
      <i class="ri-pause-circle-line text-[13px]" /> {{ t('settings.learningMemory.page.paused') }}
        </div>
        <div v-else-if="settings.enabled && !hasData" class="mb-3 flex items-center gap-2 rounded-lg px-3 py-2 text-[11px]" :class="isDark ? 'bg-brand-400/8 text-brand-400 border border-brand-400/15' : 'bg-brand-50 text-brand-600 border border-brand-100'">
      <i class="ri-seedling-line text-[13px]" /> {{ t('settings.learningMemory.page.noData') }}
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-2 gap-3">
          <div v-for="(card, idx) in overviewCards" :key="card.key" class="ov-card fade-up rounded-xl overflow-hidden" :style="`animation-delay:${idx * 60}ms`" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
            <div class="px-4 pt-3.5 pb-2.5 flex items-center gap-2">
              <div class="w-7 h-7 rounded-lg flex items-center justify-center" :class="colorClasses(card.color)"><i :class="`${card.icon} text-[14px]`" /></div>
              <span class="text-[12.5px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ card.title }}</span>
              <span class="text-[11px] ml-auto" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
          {{ t(`settings.learningMemory.cardMeta.count${card.total === 1 ? 'Singular' : 'Plural'}`, { count: card.total }) }}<template v-if="card.total > 5"> · {{ t('settings.learningMemory.cardMeta.recent') }}</template>
              </span>
            </div>

<div v-if="!card.items.length" class="px-4 pb-4">
  <div class="text-[11px] leading-relaxed" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ card.empty }}</div>
  <div v-if="card.guide" class="mt-2 flex items-start gap-1.5 rounded-lg px-2.5 py-2 text-[10.5px] leading-relaxed" :class="isDark ? 'bg-d3/60 text-wt-sub' : 'bg-l3/70 text-lt-sub'">
    <span v-if="card.guide.type === 'example'" class="min-w-0 flex-1">
      <i class="ri-double-quotes-l inline-block text-[12px] leading-none align-[-1px] mr-1 opacity-80" :class="colorText(card.color)" />
      <span>{{ card.guide.text }}</span>
      <i class="ri-double-quotes-r inline-block text-[12px] leading-none align-[-1px] ml-1 opacity-80" :class="colorText(card.color)" />
    </span>
    <template v-else>
      <span class="w-4 h-[17px] inline-flex items-center justify-center shrink-0">
        <i class="ri-information-line text-[12px] leading-none opacity-80" :class="colorText(card.color)" />
      </span>
      <span class="min-w-0 flex-1">{{ card.guide.text }}</span>
    </template>
  </div>
</div>

            <div v-else class="px-3 pb-3 space-y-1">
              <div v-for="item in card.items" :key="item.id || item.conceptId || item.capabilityId || item.label" class="rounded-lg px-2.5 py-2" :class="isDark ? 'hover:bg-d3/70' : 'hover:bg-l3/70'">
                <div class="flex items-start gap-2">
                  <div class="flex-1 min-w-0">
                    <div class="text-[11.5px] font-medium truncate" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ item.label }}</div>
                    <div v-if="item.meaning" class="text-[10px] mt-0.5 leading-relaxed line-clamp-2" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ item.meaning }}</div>
                  </div>
                  <span class="ctx-pill shrink-0 text-[9px]" :class="toneClass(statusTone(item.status))">{{ statusLabel(card.key, item.status) }}</span>
                </div>
                <div class="flex items-center gap-2.5 mt-1 text-[9px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
                  <span v-if="item.evidenceCount !== null && item.evidenceCount !== undefined"><i class="ri-links-line mr-0.5" />{{ t(`settings.learningMemory.cardMeta.evidence${item.evidenceCount === 1 ? 'Singular' : 'Plural'}`, { count: item.evidenceCount }) }}</span>
                  <span v-if="item.lastEvidenceAt"><i class="ri-time-line mr-0.5" />{{ t('settings.learningMemory.cardMeta.lastEvidence', { date: formatDate(item.lastEvidenceAt) }) }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Recent updates -->
      <section v-if="recentEvents.length" class="fade-up rounded-xl overflow-hidden" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
        <div class="px-4 py-3 flex items-center gap-2 border-b" :class="isDark ? 'border-bdr' : 'border-bdrF'">
          <div class="w-7 h-7 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-d3 text-wt-sub' : 'bg-l3 text-lt-sub'"><i class="ri-history-line text-[14px]" /></div>
      <span class="text-[12.5px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.learningMemory.page.recentTitle') }}</span>
      <span class="text-[10.5px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.learningMemory.page.recentHint') }}</span>
      <span v-if="lastEventAt" class="ml-auto text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.learningMemory.page.recent', { date: lastEventAt }) }}</span>
        </div>
        <div class="px-4 py-2.5 space-y-0.5">
          <div v-for="(ev, idx) in recentEvents" :key="ev.traceId || ev.id || idx" class="flex items-start gap-2.5 rounded-lg px-2 py-1.5" :class="isDark ? 'hover:bg-d3/70' : 'hover:bg-l3/70'">
            <span class="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0" :class="idx === 0 ? 'pulse-dot' : (isDark ? 'bg-d4' : 'bg-bdrF')" />
        <span class="text-[10px] shrink-0 mt-0.5 tabular-nums" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ eventTime(ev) || '—' }}</span>
            <span class="text-[11px] leading-relaxed" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ eventText(ev) }}</span>
          </div>
      <div v-if="olderEventCount" class="px-2 pt-1 text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t(`settings.learningMemory.page.olderEvents${olderEventCount === 1 ? 'Singular' : 'Plural'}`, { count: olderEventCount }) }}</div>
        </div>
      </section>

      <!-- Destructive actions -->
      <section class="rounded-xl p-4" :class="isDark ? 'bg-red-400/5 border border-red-400/15' : 'bg-red-50/70 border border-red-100'">
        <div class="flex items-start gap-3">
          <i class="ri-delete-bin-6-line text-[15px] mt-0.5" :class="isDark ? 'text-red-400' : 'text-red-500'" />
          <div class="flex-1 min-w-0">
      <div class="text-[12px] font-semibold" :class="isDark ? 'text-red-300' : 'text-red-600'">{{ t('settings.learningMemory.page.clearTitle') }}</div>
      <div class="text-[11px] mt-1 leading-relaxed" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.learningMemory.page.clearDescription') }}</div>
          </div>
    <button class="h-7 px-2.5 rounded-md text-[11px] font-medium shrink-0" :class="isDark ? 'bg-red-400/10 text-red-400 hover:bg-red-400/20' : 'bg-white text-red-600 border border-red-200 hover:bg-red-100'" :disabled="saving" @click="clearAll">{{ t('settings.learningMemory.page.clear') }}</button>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.toggle{width:30px;height:17px;border-radius:9px;position:relative;cursor:pointer;transition:background .2s;flex-shrink:0}
.toggle:disabled{opacity:.5;cursor:not-allowed}
.toggle::after{content:'';position:absolute;width:13px;height:13px;border-radius:50%;top:2px;left:2px;transition:transform .2s;background:#fff}
.toggle.on{background:var(--brand)}
.toggle.on::after{transform:translateX(13px)}
.toggle.off{background:#555568}
.toggle.light-off{background:#b0b0ba}
.ov-card{transition:transform .2s ease}
.ov-card:hover{transform:translateY(-1px)}
.fade-up{animation:fadeUp .45s cubic-bezier(.2,.7,.2,1) both}
@keyframes fadeUp{from{opacity:0;transform:translateY(8px)}}
.pulse-dot{background:var(--brand);animation:pulseRing 1.8s ease-out infinite}
@keyframes pulseRing{0%{box-shadow:0 0 0 0 color-mix(in srgb, var(--brand) 40%, transparent)}100%{box-shadow:0 0 0 6px transparent}}
</style>
