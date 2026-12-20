<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { sourceKey, sourceStatusLabel } from '../../../utils/learningSourceRefs.js'
import { chapterScopeLabel } from '../../../utils/learningChapterScope.js'
import LearningChapterScope from './LearningChapterScope.vue'
const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  options: { type: Array, default: () => [] },
  busy: Boolean,
  error: { type: String, default: '' },
  disabled: Boolean,
  collapsible: Boolean,
  importing: Boolean,
  importDocuments: { type: Function, default: null },
  loadKnowledgeBases: { type: Function, default: null },
  loadChapters: { type: Function, default: null },
  scopeLimits: { type: Object, default: null },
  timeRanges: { type: Object, default: null },
  requestedScopes: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue', 'refresh', 'scope-open', 'update:time-range'])
const maxSources = 30
const query = ref('')
const type = ref('all')
const expanded = ref(false)
const searchInput = ref(null)
const importError = ref('')
const importNotice = ref('')
const scopeKey = ref('')
const timePanel = ref(null)
const timeDraft = ref({ start: 0, end: 60 })
let scopeTrigger
const libraries = ref([]), libraryBusy = ref(''), libraryError = ref(''), libraryNotice = ref('')
async function loadLibraries(source) {
  if (!props.loadKnowledgeBases || libraryBusy.value) return
  libraryBusy.value = source.id; libraryError.value = ''; libraryNotice.value = ''
  try {
    const bases = await props.loadKnowledgeBases(source.id)
    libraries.value = [...libraries.value.filter(item => item.id !== source.id), ...bases.map(base => ({ type: 'knowledge_source', id: source.id, kbId: base.id, name: `${source.name} / ${base.name}`, label: `知识库 · ${source.name} / ${base.name}`, value: `knowledge_source:${source.id}:${base.id}`, status: 'search' }))]
    if (!bases.length) libraryNotice.value = `${source.name}：没有可选知识库。可检查知识源的配置和访问权限后重试。`
  } catch (error) { libraryError.value = error.message || '无法获取知识库' }
  finally { libraryBusy.value = '' }
}
const categories = [{ value: 'all', label: '全部' }, { value: 'documents', label: '文档' }, { value: 'notes', label: '笔记' }, { value: 'media', label: '音视频' }, { value: 'wiki', label: 'Wiki 知识库' }, { value: 'knowledge', label: '知识库' }]
const allOptions = computed(() => {
  const known = new Set(props.options.map(sourceKey))
  const added = libraries.value.filter(item => !known.has(item.value) && props.options.some(parent => parent.type === 'knowledge_source' && parent.id === item.id)).map(item => ({ ...item, status: props.options.find(parent => parent.type === 'knowledge_source' && parent.id === item.id)?.status || 'missing' }))
  added.forEach(item => known.add(item.value))
  return [...props.options, ...added, ...props.modelValue.filter(item => !known.has(sourceKey(item))).map(item => ({ ...item, value: sourceKey(item), label: item.name || sourceKey(item), status: (item.type === 'knowledge_source' ? props.options.find(option => option.type === item.type && option.id === item.id)?.status : '') || (props.busy ? 'checking' : props.error ? 'unknown' : 'missing') }))]
})
const selectedKeys = computed(() => new Set(props.modelValue.map(sourceKey)))
const requestedKeys = computed(() => new Set(props.requestedScopes))
const selected = item => selectedKeys.value.has(sourceKey(item))
const selectedMaterials = computed(() => {
  const options = new Map(allOptions.value.map(item => [sourceKey(item), item]))
  const items = props.modelValue.map(item => ({ ...item, ...options.get(sourceKey(item)), learningScope: item.learningScope }))
  return items.sort((a, b) => Number(requestedKeys.value.has(sourceKey(b))) - Number(requestedKeys.value.has(sourceKey(a))))
})
const hasChapterScope = item => !!props.loadChapters && !!(item.chapterFormat || item.learningScope)
const hasTimeScope = item => props.timeRanges !== null && item.type === 'media'
const scopeSource = computed(() => selectedMaterials.value.find(item => sourceKey(item) === scopeKey.value))
const scopeOpen = computed(() => !!scopeSource.value && (hasChapterScope(scopeSource.value) || hasTimeScope(scopeSource.value)))
watch(scopeOpen, open => emit('scope-open', open))
onBeforeUnmount(() => emit('scope-open', false))
const timeValid = computed(() => {
  const { start, end } = timeDraft.value
  const startMs = Math.round(start * 1000), endMs = Math.round(end * 1000)
  return typeof start === 'number' && typeof end === 'number' && start >= 0 &&
    Number.isSafeInteger(startMs) && Number.isSafeInteger(endMs) && endMs > startMs
})
const scopeLabel = item => {
  if (hasChapterScope(item)) return item.learningScope ? chapterScopeLabel(item.learningScope) : '选择学习范围'
  const range = props.timeRanges?.[sourceKey(item)]
  return range ? `${range.startMs / 1000}–${range.endMs / 1000} 秒` : '选择时间范围'
}
const sourceIcon = item => {
  if (['pdf', 'docx'].includes(item.chapterFormat || item.learningScope?.format)) return (item.chapterFormat || item.learningScope?.format) === 'pdf' ? 'ri-file-pdf-2-line' : 'ri-file-word-2-line'
  return ({ note: 'ri-sticky-note-line', media: 'ri-play-circle-line', wiki_page: 'ri-book-open-line', space: 'ri-database-2-line', knowledge_source: 'ri-database-2-line' })[item.type] || 'ri-file-text-line'
}
const visible = computed(() => allOptions.value.filter(item => {
  const category = item.type === 'wiki_page' ? 'wiki' : item.type === 'note' ? 'notes' : ['space', 'knowledge_source'].includes(item.type) ? 'knowledge' : item.type === 'media' ? 'media' : 'documents'
  return (type.value === 'all' || type.value === category) && `${item.label} ${item.container || ''}`.toLocaleLowerCase().includes(query.value.trim().toLocaleLowerCase())
}))
function toggle(item) {
  if (selected(item)) {
    if (scopeKey.value === sourceKey(item)) scopeKey.value = ''
    emit('update:modelValue', props.modelValue.filter(ref => sourceKey(ref) !== sourceKey(item)))
  }
  else if (props.modelValue.length < maxSources) emit('update:modelValue', [...props.modelValue, item])
}

async function openScope(item, event) {
  if (sourceKey(item) === scopeKey.value) return closeScope()
  scopeTrigger = event.currentTarget
  scopeKey.value = sourceKey(item)
  if (hasTimeScope(item)) {
    const range = props.timeRanges[scopeKey.value]
    timeDraft.value = { start: (range?.startMs ?? 0) / 1000, end: (range?.endMs ?? 60000) / 1000 }
    await nextTick()
    timePanel.value?.querySelector('input')?.focus()
  }
}

function closeScope() {
  scopeKey.value = ''
  nextTick(() => scopeTrigger?.focus())
}

function applyScope(scope) {
  const key = scopeKey.value
  emit('update:modelValue', props.modelValue.map(item => {
    if (sourceKey(item) !== key) return item
    const { learningScope, ...previous } = item
    return scope ? { ...previous, learningScope: scope } : previous
  }))
  closeScope()
}

function applyTimeRange(remove = false) {
  if (props.disabled || (!remove && !timeValid.value)) return
  const { start, end } = timeDraft.value
  emit('update:time-range', { key: scopeKey.value, value: remove ? null : { startMs: Math.round(start * 1000), endMs: Math.round(end * 1000) } })
  closeScope()
}

async function toggleBrowser() {
  expanded.value = !expanded.value
  if (expanded.value) {
    await nextTick()
    searchInput.value?.focus()
  }
}

async function importLocal() {
  if (props.disabled || props.importing || props.modelValue.length >= maxSources) return
  importError.value = ''
  importNotice.value = ''
  try {
    const { documents, errors } = await props.importDocuments(maxSources - props.modelValue.length)
    const selection = new Map(props.modelValue.map(ref => [sourceKey(ref), ref]))
    documents.forEach(document => {
      const key = sourceKey(document)
      selection.set(key, { ...document, ...selection.get(key) })
    })
    if (documents.length) {
      emit('update:modelValue', [...selection.values()].slice(0, maxSources))
      importNotice.value = '已将所选文档加入学习资料。外部文件会保存到工作区的「文档 / 学习资料」。'
    }
    if (errors.length) importError.value = errors.map(error => `${error.name}：${error.message}`).join('\n')
  } catch (error) {
    importError.value = error.message || '导入失败，请重新选择文档。'
  }
}
</script>

<template>
  <section class="learning-source-picker text-xs" aria-label="关联资料选择">
    <div v-if="collapsible || importDocuments" class="learning-source-actions">
      <button v-if="collapsible" type="button" class="learning-source-action" aria-controls="learning-setup-sources"
        :aria-expanded="expanded" :disabled="disabled" @click="toggleBrowser">
        <i class="ri-folder-open-line" aria-hidden="true" />{{ expanded ? '收起可选资料' : scopeLimits ? '调整资料选择' : '选择已有资料' }}
      </button>
      <button v-if="importDocuments" type="button" class="learning-source-action"
        :disabled="disabled || importing || modelValue.length >= maxSources" :aria-busy="importing" @click="importLocal">
        <i :class="importing ? 'ri-loader-4-line learning-task-spinner' : 'ri-file-add-line'" aria-hidden="true" />{{ importing ? '正在导入…' : '从电脑导入' }}
      </button>
    </div>
    <p v-if="importError" role="alert" class="learning-source-import-error">{{ importError }}</p>
    <p v-if="importNotice" role="status" class="learning-source-note">{{ importNotice }}</p>
    <div v-if="selectedMaterials.length" class="learning-source-selected">
      <p class="learning-source-selected-label">已选资料 <span v-if="!scopeLimits">{{ modelValue.length }} 项</span></p>
      <ul class="learning-source-selection" aria-label="已选资料">
        <li v-for="item in selectedMaterials" :key="sourceKey(item)" :class="{ 'is-editing': scopeKey === sourceKey(item) }">
          <i :class="sourceIcon(item)" aria-hidden="true" />
          <span class="learning-source-name" :title="item.name || item.label">{{ item.name || item.label }}
            <small v-if="requestedKeys.has(sourceKey(item))">本组需确认</small>
            <small v-else-if="item.status === 'missing'">资料已失效</small>
          </span>
          <button v-if="hasChapterScope(item) || hasTimeScope(item)" type="button" class="learning-source-scope"
            :disabled="disabled || item.status === 'missing'" :aria-expanded="scopeKey === sourceKey(item)"
            :aria-label="`${item.name || item.label}：${scopeLabel(item)}`" :title="scopeLabel(item)" @click="openScope(item, $event)">
            <span>{{ scopeLabel(item) }}</span>
            <i class="ri-arrow-down-s-line" aria-hidden="true" />
          </button>
          <button type="button" class="learning-source-remove" :aria-label="'移除 ' + (item.name || item.label)" :disabled="disabled" @click="toggle(item)">
            <i class="ri-close-line" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </div>
    <LearningChapterScope v-if="scopeSource && hasChapterScope(scopeSource)" :key="scopeKey" :source="scopeSource" :load="loadChapters"
      :allowed-scope="scopeLimits?.[scopeKey]" :disabled="disabled" @close="closeScope" @apply="applyScope" />
    <section v-else-if="scopeSource && hasTimeScope(scopeSource)" ref="timePanel" class="learning-source-time" aria-label="音视频时间范围" @keydown.esc.stop.prevent="closeScope">
      <div class="learning-source-time-head">
        <div><strong>选择时间范围</strong><p>{{ scopeSource.name || scopeSource.label }}</p></div>
        <button type="button" class="learning-source-remove" aria-label="关闭时间范围" @click="closeScope"><i class="ri-close-line" aria-hidden="true" /></button>
      </div>
      <div class="materials-time-fields">
        <label>开始秒数<input v-model.number="timeDraft.start" class="learning-field" type="number" min="0" step="0.001" :disabled="disabled"></label>
        <label>结束秒数<input v-model.number="timeDraft.end" class="learning-field" type="number" min="0" step="0.001" :disabled="disabled"></label>
      </div>
      <div class="learning-source-time-footer">
        <p v-if="!timeValid" role="status">结束时间须大于开始时间，可精确到毫秒。</p>
        <button v-if="timeRanges[scopeKey]" type="button" class="learning-flow-secondary" :disabled="disabled" @click="applyTimeRange(true)">取消时间限制</button>
        <button type="button" class="learning-submit-button" :disabled="disabled || !timeValid" @click="applyTimeRange()">应用时间范围</button>
      </div>
    </section>
    <div v-if="!collapsible || expanded" id="learning-setup-sources" class="learning-source-browser">
    <div class="mb-2 flex items-center gap-2"><input ref="searchInput" v-model="query" class="learning-field min-w-0 flex-1 rounded-lg border bg-transparent px-2 py-2" placeholder="搜索文档、笔记、音视频、Wiki 或知识库" aria-label="搜索关联资料" :disabled="disabled"><button type="button" class="learning-source-refresh shrink-0 rounded-lg border px-2 py-2 disabled:opacity-50" :disabled="busy || disabled" :aria-busy="busy" @click="emit('refresh')"><i :class="busy ? 'ri-loader-4-line learning-task-spinner' : 'ri-refresh-line'" aria-hidden="true" /><span>{{ busy ? '正在刷新…' : '刷新状态' }}</span></button></div>
    <div class="mb-2 flex flex-wrap gap-1" aria-label="资料类型"><button v-for="category in categories" :key="category.value" type="button" class="learning-source-filter rounded-md px-2 py-1" :aria-pressed="type === category.value" :disabled="disabled" @click="type = category.value">{{ category.label }}</button></div>
    <p v-if="error" role="alert" class="mb-2 learning-source-import-error">{{ error }}</p>
    <p v-if="libraryError" role="alert" class="mb-2 learning-source-import-error">{{ libraryError }}</p>
    <p v-if="libraryNotice" role="status" class="mb-2 leading-5 opacity-65">{{ libraryNotice }}</p>
    <p v-if="busy" role="status" class="learning-source-loading" :class="{ 'is-empty': !visible.length }">{{ visible.length ? '正在更新资料状态，已选资料会保留。' : '正在读取资料列表，已选资料会保留。' }}</p>
    <div v-if="type === 'knowledge' && loadKnowledgeBases" class="mb-2 flex flex-wrap gap-1"><button v-for="source in options.filter(item => item.type === 'knowledge_source' && !item.kbId && item.status !== 'unavailable')" :key="source.id" type="button" class="rounded-md border px-2 py-1 text-[11px] disabled:opacity-40" :disabled="!!libraryBusy || disabled" @click="loadLibraries(source)">{{ libraryBusy === source.id ? '正在获取…' : `选择库 · ${source.name}` }}</button></div>
    <div v-if="visible.length || !busy" class="learning-source-results overflow-y-auto rounded-lg border p-1" :aria-busy="busy">
      <button v-for="item in visible" :key="sourceKey(item)" type="button" class="learning-source-option flex min-h-10 w-full items-center gap-2 rounded-md px-2 py-2 text-left" :aria-pressed="selected(item)" :disabled="disabled || (!selected(item) && (modelValue.length >= maxSources || item.status === 'missing'))" @click="toggle(item)"><span class="learning-source-check" aria-hidden="true"><i class="ri-check-line" /></span><span class="learning-source-option-copy min-w-0 flex-1" :title="item.label"><span class="block truncate">{{ item.label }}</span><span v-if="item.type === 'wiki_page' && item.container" class="learning-source-wiki-container block truncate">{{ item.container }}</span></span><span class="learning-source-status shrink-0 text-xs">{{ sourceStatusLabel(item) }}{{ item.status === 'processing' && item.progress != null ? ` ${item.progress}%` : '' }}</span></button>
      <p v-if="!visible.length && !busy" class="p-3 opacity-65">没有匹配的资料。可先在文档、笔记、媒体、Wiki 或知识库中添加，再刷新。</p>
    </div>
    <p v-if="modelValue.length >= maxSources" class="learning-source-note" role="status">已达 {{ maxSources }} 项上限。可移除已选资料后继续添加。</p>
    </div>
  </section>
</template>

<style scoped>
.border { border-color: var(--ui-border-card); }
.learning-field { background: var(--ui-control-bg); color: var(--ui-text-main); }
.learning-source-filter, .learning-source-status { color: var(--ui-text-sub); }
.learning-source-wiki-container { margin-top: 2px; color: var(--ui-text-sub); font-size: 12px; line-height: 1.5; }
:is(.learning-source-filter, .learning-source-option):hover:not(:disabled) { background: var(--ui-fill-hover); }
:is(.learning-source-filter, .learning-source-option)[aria-pressed='true'] { color: var(--ui-accent-soft-text); background: var(--ui-accent-soft); }
:is(.learning-source-filter, .learning-source-option)[aria-pressed='true']:hover:not(:disabled) { background: var(--ui-accent-soft-strong); }
.learning-source-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.learning-source-action {
  display: inline-flex;
  min-height: 38px;
  align-items: center;
  gap: 7px;
  padding: 0 10px;
  border: 1px solid var(--ui-control-border);
  border-radius: var(--ui-radius-control, 8px);
  background: var(--ui-bg-2);
  color: var(--ui-text-main);
  font-size: 13px;
  font-weight: 550;
}
.learning-source-action i { font-size: 16px; color: var(--ui-accent-text); }
.learning-source-action:is(:hover, [aria-expanded='true']):not(:disabled) { background: var(--ui-fill-hover); }
.learning-source-action:active:not(:disabled) { background: var(--ui-fill-active); }
.learning-source-browser { margin-top: 12px; }
.learning-source-refresh { display: inline-flex; min-height: 36px; align-items: center; justify-content: center; gap: 6px; }
.learning-source-refresh > i { width: 16px; height: 16px; flex: 0 0 16px; font-size: 16px; line-height: 1; }
.learning-source-loading { margin: 8px 0; color: var(--ui-text-sub); font-size: 12px; line-height: 20px; }
.learning-source-loading.is-empty { display: flex; align-items: center; min-height: 80px; padding: 16px; border: 1px solid var(--ui-border-card); border-radius: var(--ui-radius-control, 8px); }
.learning-source-note, .learning-source-import-error {
  margin: 8px 0 0;
  color: var(--ui-text-sub);
  font-size: 12px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.learning-source-import-error { color: color-mix(in srgb, var(--error) 58%, var(--ui-text-main)); white-space: pre-line; }
.learning-source-selected { min-width: 0; margin-top: 12px; }
.learning-source-selected-label { display: flex; align-items: baseline; gap: 8px; margin: 0 0 7px; color: var(--ui-text-main); font-size: 12px; font-weight: 600; }
.learning-source-selected-label span { color: var(--ui-text-sub); font-weight: 400; font-variant-numeric: tabular-nums; }
.learning-source-selection, .learning-source-results { max-height: min(13rem, 32vh); scrollbar-width: thin; }
.learning-source-selection { margin: 0; padding: 0; overflow-y: auto; list-style: none; border: 1px solid var(--ui-border-card); border-radius: var(--ui-radius-control, 8px); background: var(--ui-bg-2); }
.learning-source-selection li {
  display: grid;
  grid-template-columns: 16px minmax(0, 1fr) minmax(0, max-content) 28px;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 4px 8px 4px 10px;
  color: var(--ui-text-main);
}
.learning-source-selection li + li { border-top: 1px solid var(--ui-border-card); }
.learning-source-selection li.is-editing { background: var(--ui-accent-soft); }
.learning-source-selection li > i { color: var(--ui-text-sub); font-size: 16px; line-height: 1; }
.learning-source-name, .learning-source-scope span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.learning-source-name { min-width: 0; font-size: 13px; }
.learning-source-name small { margin-inline-start: 6px; color: var(--ui-text-sub); font-size: 11px; }
.learning-source-remove { display: grid; min-height: 28px; width: 28px; flex: none; place-items: center; border-radius: 4px; color: var(--ui-text-sub); font-size: 15px; }
.learning-source-selection .learning-source-remove { grid-column: 4; }
.learning-source-remove:hover:not(:disabled) { background: var(--ui-fill-hover); color: var(--ui-text-main); }
.learning-source-scope { display: inline-flex; align-items: center; gap: 3px; min-height: 28px; min-width: 0; max-width: 10rem; padding: 0 5px; border-radius: var(--ui-radius-control, 6px); color: color-mix(in srgb, var(--ui-accent-text) 76%, var(--ui-text-main)); }
.learning-source-scope > i { flex: none; font-size: 15px; }
.learning-source-scope[aria-expanded='true'] > i { transform: rotate(180deg); }
.learning-source-scope:is(:hover, [aria-expanded='true']):not(:disabled) { background: var(--ui-accent-soft); color: color-mix(in srgb, var(--ui-accent-soft-text) 76%, var(--ui-text-main)); }
.learning-source-scope:active:not(:disabled) { background: var(--ui-accent-soft-strong); }
.learning-source-scope:disabled { opacity: .55; }
.learning-source-check { display: grid; width: 17px; height: 17px; flex: none; place-items: center; border: 1px solid var(--ui-control-border); border-radius: 5px; background: var(--learning-paper, var(--ui-bg-1)); }
.learning-source-check > i { visibility: hidden; font-size: 13px; line-height: 1; }
.learning-source-option[aria-pressed='true'] .learning-source-check { border-color: var(--ui-accent); background: var(--ui-accent); color: var(--ui-on-accent); }
.learning-source-option[aria-pressed='true'] .learning-source-check > i { visibility: visible; }
.learning-source-option:focus-visible { outline-offset: -2px; }
.learning-source-time { display: grid; gap: 12px; margin-top: 12px; padding: 14px; border: 1px solid var(--ui-border-card); border-radius: var(--ui-radius-control, 8px); background: var(--ui-bg-1); }
.learning-source-time-head, .learning-source-time-footer { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.learning-source-time-head p, .learning-source-time-footer p { margin: 4px 0 0; color: var(--ui-text-sub); overflow-wrap: anywhere; }
.learning-source-time-head strong { font-size: 14px; }
.materials-time-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.materials-time-fields label { display: grid; gap: 6px; }
.materials-time-fields input { width: 100%; min-width: 0; padding: 8px 10px; }
.learning-source-time-footer { flex-wrap: wrap; justify-content: flex-end; align-items: center; }
.learning-source-time-footer p { margin-inline-end: auto; }
@media (forced-colors: active) {
  .learning-source-check { border-color: ButtonText; }
  .learning-source-option[aria-pressed='true'] .learning-source-check { border-color: Highlight; }
}
</style>
