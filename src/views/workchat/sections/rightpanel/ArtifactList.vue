<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useVirtualizer } from '@tanstack/vue-virtual'
import colorMap from './colorMap'

const props = defineProps({
  isDark: Boolean,
  artifacts: { type: Array, default: () => [] },
  tasks: { type: Array, default: () => [] },
  refreshing: Boolean,
})

const emit = defineEmits([
  'view-artifact',
  'delete-artifact',
  'rename-artifact',
  'rename-task',
  'delete-task-results',
  'cancel-task',
  'dismiss-task',
  'refresh',
])
const { t: translate, locale } = useI18n()

const dropdown = ref(null)
const scrollRef = ref(null)
const searchQuery = ref('')
const deferredSearch = ref('')
let searchTimer = null

const taskTools = {
  mindmap: { nameKey: 'mindmap', icon: 'ri-mind-map', color: 'emerald' },
  graph: { nameKey: 'graph', icon: 'ri-node-tree', color: 'amber' },
  flashcard: { nameKey: 'flashcard', icon: 'ri-stack-line', color: 'pink' },
  studycard: { nameKey: 'studycard', icon: 'ri-coupon-line', color: 'amber' },
  quiz: { nameKey: 'quiz', icon: 'ri-questionnaire-line', color: 'emerald' },
  chart: { nameKey: 'chart', icon: 'ri-bar-chart-box-line', color: 'sky' },
  qa: { nameKey: 'qa', icon: 'ri-question-answer-line', color: 'brand' },
  glossary: { nameKey: 'glossary', icon: 'ri-book-2-line', color: 'agent' },
  cheatsheet: { nameKey: 'cheatsheet', icon: 'ri-file-list-3-line', color: 'amber' },
  podcast: { nameKey: 'podcast', icon: 'ri-mic-2-line', color: 'agent' },
  research: { nameKey: 'research', icon: 'ri-search-eye-line', color: 'sky' },
  ppt: { nameKey: 'ppt', icon: 'ri-slideshow-line', color: 'brand' },
  studyguide: { nameKey: 'studyguide', icon: 'ri-book-open-line', color: 'emerald' },
}
const defaultTool = { nameKey: 'task', icon: 'ri-magic-line', color: 'brand' }
const taskBarClass = {
  brand: 'bg-brand-400',
  agent: 'bg-agent-400',
  emerald: 'bg-emerald-400',
  amber: 'bg-amber-400',
  pink: 'bg-pink-400',
  sky: 'bg-sky-400',
}
const artifactTypeLabels = new Set(['summary', 'mindmap', 'flashcard', 'studycard', 'quiz', 'chart', 'qa', 'glossary', 'cheatsheet', 'ppt', 'presentation', 'podcast', 'graph', 'research', 'custom', 'studyguide'])

const visibleTaskStatuses = new Set(['pending', 'running', 'completed', 'failed', 'cancelled'])
const excludedSearchParamKeys = new Set([
  'artifactids', 'cloudtaskid', 'ctxitems', 'content', 'html', 'markdown',
  'base64', 'data', 'attachments', 'toolproviderconfigs', 'cloudcontext',
])

const artifactById = computed(() => new Map(props.artifacts.map(artifact => [artifact.id, artifact])))
const visibleTasks = computed(() =>
  props.tasks.filter((t) => {
    if (!visibleTaskStatuses.has(t.status)) return false
    if (t.status !== 'completed') return true
    const ids = taskArtifactIds(t)
    return !ids.length || taskArtifacts(t).length > 0
  }),
)

function colorClasses(color, light = false) {
  const c = colorMap[color] || colorMap.brand
  return light ? `${c.lightBg} ${c.lightText}` : `${c.bg} ${c.text}`
}

function taskMeta(task) {
  const metadata = taskTools[task?.tool_id] || defaultTool
  return { ...metadata, name: translate('workchat.artifacts.types.' + metadata.nameKey) }
}

function taskArtifactIds(t) {
  const ids = []
  if (t?.artifact_id) ids.push(t.artifact_id)
  if (Array.isArray(t?.params?.artifactIds)) ids.push(...t.params.artifactIds)
  return [...new Set(ids.filter(Boolean))]
}

const taskArtifactIdSet = computed(() => {
  const ids = new Set()
  for (const task of visibleTasks.value) {
    taskArtifactIds(task).forEach((id) => ids.add(id))
  }
  return ids
})

function taskArtifacts(t) {
  const ids = taskArtifactIds(t)
  if (!ids.length) return []
  return ids.map(id => artifactById.value.get(id)).filter(Boolean)
}

function primaryTaskArtifact(t) {
  return taskArtifacts(t)[0] || null
}

function artifactCount(t) {
  const linked = taskArtifacts(t).length
  if (linked) return linked
  if (Array.isArray(t?.params?.artifactIds)) return t.params.artifactIds.length
  return t?.artifact_id ? 1 : 0
}

const standaloneArtifacts = computed(() => props.artifacts.filter((a) => !taskArtifactIdSet.value.has(a.id)))

function appendSearchParamText(value, key, output, budget) {
  if (budget.remaining <= 0 || value === null || value === undefined) return
  const normalizedKey = String(key || '').toLowerCase()
  if (excludedSearchParamKeys.has(normalizedKey)) return
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    const text = String(value).trim()
    if (!text || /^data:[^,]+;base64,/i.test(text)) return
    const clipped = text.slice(0, Math.min(600, budget.remaining))
    output.push(clipped)
    budget.remaining -= clipped.length
    return
  }
  if (Array.isArray(value)) {
    value.slice(0, 30).forEach(item => appendSearchParamText(item, key, output, budget))
    return
  }
  if (typeof value === 'object') {
    Object.entries(value).slice(0, 40).forEach(([childKey, childValue]) => {
      appendSearchParamText(childValue, childKey, output, budget)
    })
  }
}

function taskSearchText(task) {
  const parts = [
    task?.name,
    taskMeta(task).name,
    task?.result,
    task?.error,
    task?.params?.topic,
    ...(Array.isArray(task?.params?.ctxNames) ? task.params.ctxNames : []),
  ].filter(Boolean)
  appendSearchParamText(task?.params, 'params', parts, { remaining: 4000 })
  return parts.join(' ').toLocaleLowerCase()
}

function artifactSearchText(artifact) {
  const fileName = String(artifact?.file_path || '').split(/[\\/]/).pop() || ''
  return [
    artifact?.title,
    artifactTypeLabel(artifact),
    artifact?.type,
    artifact?.agent_name,
    artifact?.skill_name,
    fileName,
  ].filter(Boolean).join(' ').toLocaleLowerCase()
}

function timestamp(row) {
  const raw = row?.updated_at || row?.created_at || row?.completed_at || ''
  const time = raw ? new Date(raw).getTime() : 0
  return Number.isFinite(time) ? time : 0
}

const resultEntries = computed(() => {
  const taskEntries = visibleTasks.value.map((task) => ({
    id: `task:${task.id}`,
    kind: 'task',
    task,
    sortTime: timestamp(task),
    searchText: taskSearchText(task),
  }))
  const artifactEntries = standaloneArtifacts.value.map((artifact) => ({
    id: `artifact:${artifact.id}`,
    kind: 'artifact',
    artifact,
    sortTime: timestamp(artifact),
    searchText: artifactSearchText(artifact),
  }))
  return [...taskEntries, ...artifactEntries].sort((a, b) => b.sortTime - a.sortTime)
})

const normalizedSearch = computed(() => deferredSearch.value.trim().toLocaleLowerCase())
const pendingSearch = computed(() => searchQuery.value.trim().toLocaleLowerCase())
const isSearching = computed(() => pendingSearch.value !== normalizedSearch.value)
const filteredResultEntries = computed(() => {
  if (!normalizedSearch.value) return resultEntries.value
  const terms = normalizedSearch.value.split(/\s+/).filter(Boolean)
  return resultEntries.value.filter(entry => terms.every(term => entry.searchText.includes(term)))
})

function estimateEntryHeight(index) {
  const entry = filteredResultEntries.value[index]
  if (!entry || entry.kind === 'artifact') return 64
  const linkedCount = taskArtifacts(entry.task).length
  const progressHeight = ['running', 'pending'].includes(entry.task.status) ? 12 : 0
  const linkedHeight = linkedCount > 1 ? 12 + linkedCount * 32 : 0
  return 64 + progressHeight + linkedHeight
}

const rowVirtualizer = useVirtualizer(computed(() => ({
  count: filteredResultEntries.value.length,
  getScrollElement: () => scrollRef.value,
  estimateSize: estimateEntryHeight,
  getItemKey: index => filteredResultEntries.value[index]?.id || index,
  overscan: 10,
  gap: 4,
})))

const visibleResultEntries = computed(() => rowVirtualizer.value.getVirtualItems().map(item => {
  const entry = filteredResultEntries.value[item.index]
  return entry ? { ...item, ...entry } : null
}).filter(Boolean))

const totalResultHeight = computed(() => rowVirtualizer.value.getTotalSize())

function measureResultRow(element) {
  if (element) rowVirtualizer.value.measureElement(element)
}

watch(searchQuery, (value) => {
  if (searchTimer) clearTimeout(searchTimer)
  if (!value.trim()) {
    deferredSearch.value = ''
    return
  }
  searchTimer = setTimeout(() => {
    deferredSearch.value = value
    searchTimer = null
  }, 150)
})

watch(normalizedSearch, () => {
  closeMenu()
  nextTick(() => {
    rowVirtualizer.value.scrollToOffset(0, { behavior: 'auto' })
  })
})

watch(() => filteredResultEntries.value.map(entry => entry.id).join('|'), () => {
  nextTick(() => {
    rowVirtualizer.value.measure()
  })
}, { flush: 'post' })

function statusText(task) {
  if (task.status === 'running') return task.result || translate('workchat.artifacts.processing')
  if (task.status === 'pending') return task.mode === 'cloud' ? translate('workchat.artifacts.cloudQueued') : translate('workchat.artifacts.preparing')
  if (task.status === 'completed') {
    const count = artifactCount(task)
    return task.result || (count ? translate('workchat.artifacts.generated', { count }) : translate('workchat.artifacts.completed'))
  }
  if (task.status === 'failed') return task.error || translate('workchat.artifacts.failed')
  if (task.status === 'cancelled') return task.error || translate('workchat.artifacts.cancelled')
  return task.status || translate('workchat.artifacts.unknown')
}

function statusBadgeText(task) {
  if (task.status === 'running') return translate('workchat.artifacts.inProgress')
  if (task.status === 'pending') return task.mode === 'cloud' ? translate('workchat.artifacts.queued') : translate('workchat.artifacts.preparing')
  if (task.status === 'failed') return translate('workchat.status.failed')
  if (task.status === 'cancelled') return translate('workchat.status.cancelled')
  return task.status && task.status !== 'completed' ? task.status : ''
}

function statusBadgeClass(t) {
  if (t.status === 'running') return props.isDark ? 'bg-brand-400/12 text-brand-300' : 'bg-brand-50 text-brand-600'
  if (t.status === 'pending') return props.isDark ? 'bg-sky-400/12 text-sky-300' : 'bg-sky-50 text-sky-600'
  if (t.status === 'failed') return props.isDark ? 'bg-red-400/12 text-red-300' : 'bg-red-50 text-red-600'
  if (t.status === 'cancelled') return props.isDark ? 'bg-white/5 text-wt-dim' : 'bg-l4 text-lt-aux'
  return props.isDark ? 'bg-d4 text-wt-dim' : 'bg-l4 text-lt-aux'
}

function statusClass(t) {
  if (t.status === 'completed') return props.isDark ? 'text-emerald-400' : 'text-emerald-600'
  if (t.status === 'failed') return 'text-red-400'
  if (t.status === 'cancelled') return props.isDark ? 'text-wt-dim' : 'text-lt-aux'
  return props.isDark ? 'text-wt-dim' : 'text-lt-aux'
}

function progressWidth(t) {
  const n = Number(t?.progress)
  return `${Math.min(100, Math.max(6, Number.isFinite(n) ? n : 8))}%`
}

function progressBarClass(t) {
  return taskBarClass[taskMeta(t).color] || taskBarClass.brand
}

function artifactTypeLabel(a) {
  if (artifactTypeLabels.has(a?.type)) return translate('workchat.artifacts.types.' + (a.type === 'presentation' ? 'ppt' : a.type))
  return a?.type || translate('workchat.artifacts.results')
}

function displayArtifactTitle(a) {
  const raw = (a?.title || artifactTypeLabel(a) || translate('workchat.artifacts.results')).trim()
  return raw.replace(/\.[^.]+$/, '') || artifactTypeLabel(a)
}

function artifactFormatLabel(a) {
  const fileName =
    String(a?.file_path || '')
      .split(/[\\/]/)
      .pop() || ''
  if (!fileName.includes('.')) return ''
  const ext = fileName.split('.').pop()?.toLowerCase() || ''
  if (ext === 'html' || ext === 'htm') return 'HTML'
  if (ext === 'md' || ext === 'markdown') return 'MD'
  if (ext === 'pptx' || ext === 'ppt') return ext.toUpperCase()
  if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'].includes(ext)) return ext.toUpperCase()
  if (ext === 'txt') return 'TXT'
  if (ext === 'json') return 'JSON'
  return ''
}

function artifactMeta(a) {
  const hideType = ['mindmap', 'graph'].includes(a?.type)
  return [hideType ? '' : artifactTypeLabel(a), a?.agent_name || a?.skill_name || ''].filter(Boolean).join(' · ')
}

function openMenu(kind, item, event) {
  event.stopPropagation()
  event.preventDefault()
  closeMenu()
  const rect = event.currentTarget.getBoundingClientRect()
  dropdown.value = {
    kind,
    item,
    x: Math.max(8, rect.right - 128),
    y: rect.bottom + 4,
  }
  document.addEventListener('click', onDocumentClick)
}

function closeMenu() {
  dropdown.value = null
  document.removeEventListener('click', onDocumentClick)
}

function onDocumentClick(e) {
  const menu = document.getElementById('artifact-result-menu')
  if (menu && menu.contains(e.target)) return
  closeMenu()
}

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer)
  closeMenu()
})

function viewArtifact(a, task = null) {
  closeMenu()
  emit('view-artifact', task ? { artifact: a, task } : a)
}

function viewTask(t) {
  const artifact = primaryTaskArtifact(t)
  if (artifact) viewArtifact(artifact, t)
}

function deleteArtifact(a) {
  closeMenu()
  emit('delete-artifact', a)
}

function renameArtifact(a) {
  closeMenu()
  emit('rename-artifact', a)
}

function renameTask(t) {
  closeMenu()
  emit('rename-task', t)
}

function deleteTaskResults(t) {
  closeMenu()
  if (t.status === 'failed' || t.status === 'cancelled') emit('dismiss-task', t)
  else emit('delete-task-results', t)
}

function cancelTask(t) {
  closeMenu()
  emit('cancel-task', t)
}

function handleMenuView() {
  const d = dropdown.value
  if (!d) return
  if (d.kind === 'artifact') viewArtifact(d.item)
  else viewTask(d.item)
}

function handleMenuRename() {
  const d = dropdown.value
  if (!d) return
  if (d.kind === 'artifact') renameArtifact(d.item)
  else renameTask(d.item)
}

function handleMenuDelete() {
  const d = dropdown.value
  if (!d) return
  if (d.kind === 'artifact') deleteArtifact(d.item)
  else deleteTaskResults(d.item)
}

function menuCanView() {
  const d = dropdown.value
  if (!d) return false
  return d.kind === 'artifact' || !!primaryTaskArtifact(d.item)
}

function menuCanRename() {
  const d = dropdown.value
  if (!d) return false
  return d.kind === 'artifact' || d.item?.status === 'completed'
}
</script>

<template>
  <div class="artifact-list flex-1 min-h-0 flex flex-col px-3 pt-.5" :class="[isDark ? 'border-b border-d4' : 'border-b border-bdrL', { 'artifact-list--en': locale === 'en' }]">
    <div class="flex items-center justify-between mb-2 shrink-0">
  <div class="flex items-center gap-2">
    <i class="ri-sparkling-2-fill text-[14px] shrink-0"
      :class="isDark ? 'text-agent-400' : 'text-agent-500'" />
    <span class="text-[12.5px] font-bold uppercase tracking-wider"
      :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
      {{ $t('workchat.artifacts.results') }}
    </span>
  </div>
      <div class="flex items-center gap-1.5">
        <span class="text-[11px] flex items-center gap-1" :class="isSearching ? 'text-brand-400' : (isDark ? 'text-wt-dim' : 'text-lt-aux')"
          role="status" aria-live="polite">
          <template v-if="isSearching">
            <i class="ri-loader-4-line animate-spin text-[11px]" />
            {{ $t('workchat.artifacts.searching') }}
          </template>
          <template v-else>
            {{ filteredResultEntries.length }}<template v-if="normalizedSearch"> / {{ resultEntries.length }}</template>
          </template>
        </span>
        <button type="button" @click="emit('refresh')" :disabled="refreshing"
          class="h-6 w-6 rounded-md flex items-center justify-center transition-colors disabled:opacity-50"
          :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'"
          :title="$t('workchat.artifacts.refresh')" :aria-label="$t('workchat.artifacts.refresh')">
          <i class="ri-refresh-line text-[13px]" :class="refreshing ? 'animate-spin' : ''" />
        </button>
      </div>
    </div>

    <div class="relative mb-2 shrink-0">
<i :class="[
      isSearching ? 'ri-loader-4-line animate-spin text-brand-400' : 'ri-search-line',
      !isSearching && (isDark ? 'text-wt-dim' : 'text-lt-aux')
    ]"
   class="absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] pointer-events-none" />
      <input v-model="searchQuery" type="text" :placeholder="$t('workchat.artifacts.searchPlaceholder')"
        class="w-full h-7 rounded-lg pl-8 pr-8 text-[12px] outline-none transition-colors"
        :class="isDark
          ? 'bg-d0 border border-d4 text-wt-sub placeholder:text-wt-dim focus:border-brand-400/50'
          : 'bg-l2 border border-bdrF text-lt-sub placeholder:text-lt-aux focus:border-brand-300'" />
      <button v-if="searchQuery" type="button" @click="searchQuery = ''"
        class="absolute right-1.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded flex items-center justify-center"
        :class="isDark ? 'text-wt-dim hover:text-wt-sub hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'"
        :aria-label="$t('workchat.artifacts.clearSearch')">
        <i class="ri-close-line text-[14px]" />
      </button>
    </div>

    <div v-if="filteredResultEntries.length" ref="scrollRef"
      class="flex-1 min-h-0 overflow-y-auto thin-scroll pb-3" @scroll.passive="closeMenu">
      <div class="relative w-full" :style="{ height: totalResultHeight + 'px' }">
      <div v-for="entry in visibleResultEntries" :key="entry.key"
        :data-index="entry.index" :ref="measureResultRow"
        class="absolute left-0 right-0"
        :style="{ transform: `translateY(${entry.start}px)` }">
        <div
          v-if="entry.kind === 'task'"
          @click="viewTask(entry.task)"
          class="rounded-lg p-2 transition-colors group relative"
          :class="[
            isDark ? 'hover:bg-brand-400/8' : 'hover:bg-brand-50',
            primaryTaskArtifact(entry.task) ? 'cursor-pointer' : '',
          ]">
          <div class="flex items-start gap-2.5">
            <div
              class="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
              :class="colorClasses(taskMeta(entry.task).color, !isDark)">
              <i :class="taskMeta(entry.task).icon + ' text-[16px]'" />
            </div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-1.5 min-w-0">
                <div class="fs-body font-semibold truncate" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
                  {{ entry.task.name }}
                </div>
                <span
                  v-if="statusBadgeText(entry.task)"
                  class="text-[10px] px-1.5 py-0.5 rounded shrink-0"
                  :class="statusBadgeClass(entry.task)">
                  {{ statusBadgeText(entry.task) }}
                </span>
              </div>
              <div class="text-[12px] mt-0.5 truncate" :class="statusClass(entry.task)">
                {{ statusText(entry.task) }}
              </div>
            </div>

            <button
              v-if="entry.task.status === 'running' || entry.task.status === 'pending'"
              @click.stop="cancelTask(entry.task)"
              class="h-6 w-6 rounded flex items-center justify-center transition-colors shrink-0"
              :class="
                isDark
                  ? 'text-wt-aux hover:text-red-400 hover:bg-white/4'
                  : 'text-lt-aux hover:text-red-500 hover:bg-l4'
              "
              :title="$t('workchat.common.cancel')">
              <i class="ri-close-line text-[14px]" />
            </button>
            <button
              v-else
              @click.stop="openMenu('task', entry.task, $event)"
              class="h-6 w-6 rounded flex items-center justify-center transition-colors shrink-0"
              :class="
                isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/4' : 'text-lt-sub hover:text-lt-main hover:bg-l4'
              "
              :title="$t('workchat.artifacts.more')">
              <i class="ri-more-2-fill text-[14px]" />
            </button>
          </div>

<div
  v-if="entry.task.status === 'running' || entry.task.status === 'pending'"
  class="mt-2 h-1 rounded-full overflow-hidden"
  :class="isDark ? 'bg-d4' : 'bg-l4'">
  <div
    class="h-full rounded-full progress-indeterminate"
    :class="progressBarClass(entry.task)" />
</div>

          <div v-else-if="taskArtifacts(entry.task).length > 1" class="mt-2 ml-9 space-y-1">
            <button
              v-for="artifact in taskArtifacts(entry.task)"
              :key="artifact.id"
              @click.stop="viewArtifact(artifact, entry.task)"
              class="w-full rounded-md px-2 py-1.5 flex items-center gap-2 text-left transition-colors"
              :class="isDark ? 'bg-d0 hover:bg-d2' : 'bg-white hover:bg-l2'">
              <i :class="(artifact.icon || 'ri-file-line') + ' text-[13px] shrink-0'" />
              <span
                class="min-w-0 flex-1 truncate text-[12px] font-medium"
                :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
                {{ displayArtifactTitle(artifact) }}
              </span>
              <span
                v-if="artifactFormatLabel(artifact)"
                class="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                :class="isDark ? 'bg-d3 text-wt-dim' : 'bg-l3 text-lt-aux'">
                {{ artifactFormatLabel(artifact) }}
              </span>
            </button>
          </div>
        </div>

        <div
          v-else
          @click="viewArtifact(entry.artifact)"
          class="rounded-lg p-2.5 cursor-pointer transition-colors group relative"
          :class="isDark ? 'hover:bg-brand-400/8' : 'hover:bg-brand-50'">
          <div class="flex items-center gap-2.5">
            <div
              class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              :class="colorClasses(entry.artifact.color, !isDark)">
              <i :class="(entry.artifact.icon || 'ri-file-line') + ' text-[16px]'" />
            </div>
            <div class="flex-1 min-w-0">
              <div class="fs-body font-semibold truncate" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
                {{ displayArtifactTitle(entry.artifact) }}
              </div>
              <div
                v-if="artifactMeta(entry.artifact)"
                class="text-[12px] truncate"
                :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
                {{ artifactMeta(entry.artifact) }}
              </div>
            </div>
            <button
              @click.stop="openMenu('artifact', entry.artifact, $event)"
              class="h-6 w-6 rounded flex items-center justify-center transition-colors shrink-0"
              :class="
                isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/4' : 'text-lt-sub hover:text-lt-main hover:bg-l4'
              "
              :title="$t('workchat.artifacts.more')">
              <i class="ri-more-2-fill text-[12px]" />
            </button>
          </div>
        </div>
      </div>
      </div>
    </div>

    <div v-else class="flex-1 min-h-0 py-4 text-center" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
      <i :class="normalizedSearch ? 'ri-search-eye-line' : 'ri-inbox-line'" class="text-[20px] mb-1" />
      <p class="text-[12px]">{{ $t(normalizedSearch ? 'workchat.artifacts.emptySearch' : 'workchat.artifacts.empty') }}</p>
    </div>
  </div>

  <Teleport to="body">
    <div
      v-if="dropdown"
      id="artifact-result-menu"
      class="fixed z-[60] rounded-lg py-1 min-w-[128px]"
      :style="{ left: dropdown.x + 'px', top: dropdown.y + 'px' }"
      :class="isDark ? 'bg-d3 border border-d4 shadow-xl shadow-black/40' : 'bg-l2 border border-bdrF shadow-xl'">
      <button
        v-if="menuCanView()"
        @click="handleMenuView"
        class="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium transition-colors"
        :class="isDark ? 'text-wt-sub hover:bg-white/5' : 'text-lt-sub hover:bg-l4'">
        <i class="ri-eye-line text-[13px]" />
        <span>{{ $t('workchat.artifacts.view') }}</span>
      </button>
      <button
        v-if="menuCanRename()"
        @click="handleMenuRename"
        class="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium transition-colors"
        :class="isDark ? 'text-wt-sub hover:bg-white/5' : 'text-lt-sub hover:bg-l4'">
        <i class="ri-edit-line text-[13px]" />
        <span>{{ $t('workchat.artifacts.rename') }}</span>
      </button>
      <button
        @click="handleMenuDelete"
        class="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium transition-colors"
        :class="isDark ? 'text-red-400 hover:bg-red-400/8' : 'text-red-500 hover:bg-red-50'">
        <i class="ri-delete-bin-line text-[13px]" />
        <span>{{ $t('workchat.artifacts.delete') }}</span>
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.artifact-list--en .fs-body { line-height: 1.35; }
.progress-indeterminate {
  width: 40%;
  animation: progress-slide 1.3s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite;
}
@keyframes progress-slide {
  from { transform: translateX(-100%); }
  to   { transform: translateX(250%); }
}
</style>
