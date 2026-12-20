<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import LearningSpaceDialog from './LearningSpaceDialog.vue'

const props = defineProps({
  show: Boolean,
  selected: String,
  options: { type: Array, required: true },
  loading: Boolean,
  busy: Boolean,
  error: String,
  creating: Boolean,
  name: String,
  createError: String,
})
const emit = defineEmits(['close', 'confirm', 'select', 'retry', 'start-create', 'cancel-create', 'create', 'update:name'])
const query = ref('')
const searchInput = ref(null)
const folderViewport = ref(null)
const expandedFolders = ref(new Set())
const foldersById = computed(() => new Map(props.options.map(folder => [folder.value, folder])))
const parentFolders = computed(() => new Set(props.options.map(folder => folder.parentValue).filter(Boolean)))
const current = computed(() => foldersById.value.get(props.selected))
const pathSegments = computed(() => current.value ? [...current.value.ancestors, current.value.name] : [])
const path = computed(() => pathSegments.value.join(' / '))
const available = computed(() => !props.loading && !props.error && !props.busy)
const searchTerm = computed(() => query.value.trim().toLocaleLowerCase().replace(/\s*\/\s*/g, '/'))
const visibleFolders = computed(() => {
  const term = searchTerm.value
  if (term) return props.options.filter(folder => !folder.disabled && folder.label.toLocaleLowerCase().includes(term))

  // Options are ordered with each parent before its descendants.
  const openParents = new Set([''])
  return props.options.filter(folder => {
    if (folder.disabled || !openParents.has(folder.parentValue ?? '')) return false
    if (expandedFolders.value.has(folder.value)) openParents.add(folder.value)
    return true
  })
})

function toggleFolder(id) {
  if (expandedFolders.value.has(id)) expandedFolders.value.delete(id)
  else expandedFolders.value.add(id)
}

function clearSearch() {
  query.value = ''
  searchInput.value?.focus()
}

function scrollToSelection() {
  const viewport = folderViewport.value
  if (!viewport) return
  const row = viewport.querySelector('.learning-note-folder-choice[aria-pressed="true"]')
  if (!row) return
  const top = row.offsetTop
  const bottom = top + row.offsetHeight
  if (top < viewport.scrollTop) viewport.scrollTop = top
  else if (bottom > viewport.scrollTop + viewport.clientHeight) viewport.scrollTop = bottom - viewport.clientHeight
}

function create() {
  if (available.value && props.name?.trim()) emit('create')
}

watch([() => props.show, () => props.selected, foldersById, () => props.creating], ([show, selected, folders, creating], [wasOpen, previousSelection, previousFolders, wasCreating]) => {
  if (!show) return
  if (!wasOpen) {
    query.value = ''
    expandedFolders.value.clear()
  }
  if (wasOpen && selected === previousSelection && folders === previousFolders) return

  if (wasCreating && !creating && selected !== previousSelection) query.value = ''
  for (let parent = folders.get(selected)?.parentValue; parent; parent = folders.get(parent)?.parentValue) {
    expandedFolders.value.add(parent)
  }
  if (!wasOpen || folders !== previousFolders) nextTick(scrollToSelection)
})
watch(searchTerm, term => {
  if (!folderViewport.value) return
  folderViewport.value.scrollTop = 0
  if (!term) scrollToSelection()
}, { flush: 'post' })
</script>

<template>
  <LearningSpaceDialog :show="show" title="保存到笔记目录" width="28rem" panel-class="learning-note-folder-dialog" :closable="!busy" @update:show="emit('close')">
    <div class="learning-note-folder-browser">
      <div class="learning-note-folder-search">
        <i class="ri-search-line" aria-hidden="true" />
        <input id="learning-note-folder-search" ref="searchInput" v-model="query" type="search" autofocus placeholder="搜索目录或路径" aria-label="搜索笔记目录" />
        <button v-if="query" type="button" class="learning-note-folder-clear" aria-label="清除搜索" @click="clearSearch">
          <i class="ri-close-line" aria-hidden="true" />
        </button>
      </div>
      <div ref="folderViewport" class="learning-note-folder-viewport">
        <div v-if="loading" class="learning-note-folder-message" role="status"><i class="ri-loader-4-line learning-task-spinner" aria-hidden="true" /><p>正在加载笔记目录…</p><small>加载完成后选择笔记的保存位置。</small></div>
        <div v-else-if="error" class="learning-note-folder-message" role="alert">
          <p>{{ error }}</p>
          <button type="button" class="learning-note-folder-text-button" @click="emit('retry')">重试读取目录</button>
        </div>
        <div v-else-if="!visibleFolders.length" class="learning-note-folder-message" role="status">
          <i class="ri-search-line" aria-hidden="true" />
          <p>没有匹配的目录</p>
        </div>
        <ul v-else class="learning-note-folder-list" aria-label="笔记目录">
          <li v-for="folder in visibleFolders" :key="folder.value" class="learning-note-folder-row"
            :class="{ 'is-selected': selected === folder.value, 'is-searching': searchTerm }"
            :style="{ '--folder-indent': Math.min(folder.depth, 5) * 16 + 'px' }">
            <span v-if="!searchTerm && folder.depth" class="learning-note-folder-indent" aria-hidden="true" />
            <button v-if="!searchTerm && parentFolders.has(folder.value)" type="button" class="learning-note-folder-toggle"
              :data-note-folder-toggle="folder.value" :aria-expanded="expandedFolders.has(folder.value)" :disabled="busy || creating"
              :aria-label="`${expandedFolders.has(folder.value) ? '折叠' : '展开'}${folder.name}`" @click="toggleFolder(folder.value)">
              <i :class="expandedFolders.has(folder.value) ? 'ri-arrow-down-s-fill' : 'ri-arrow-right-s-fill'" aria-hidden="true" />
            </button>
            <span v-else-if="!searchTerm" class="learning-note-folder-toggle-placeholder" aria-hidden="true" />
            <button type="button" class="learning-note-folder-choice" :data-note-folder="folder.value" :aria-pressed="selected === folder.value" :disabled="busy || creating"
              @click="emit('select', folder.value)">
              <i v-if="!folder.value" class="ri-folders-line learning-note-folder-icon" aria-hidden="true" />
              <i v-else class="learning-note-folder-icon" :class="expandedFolders.has(folder.value) && !searchTerm ? 'ri-folder-open-line' : 'ri-folder-3-line'" aria-hidden="true" />
              <span class="learning-note-folder-copy">
                <span class="learning-note-folder-name" :title="folder.label">{{ folder.name }}</span>
                <span v-if="searchTerm && folder.ancestors.length" class="learning-note-folder-parents" :title="folder.label">{{ folder.ancestors.join(' / ') }}</span>
              </span>
              <i v-if="selected === folder.value" class="ri-check-line learning-note-folder-check" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </div>
    </div>
    <div v-if="creating" class="learning-note-folder-create">
      <label for="learning-note-folder-name">在「{{ current?.name }}」下新建子目录</label>
      <form @submit.prevent="create">
        <input id="learning-note-folder-name" class="learning-field" maxlength="80" placeholder="目录名称" :value="name" :disabled="busy" :aria-invalid="!!createError" :aria-describedby="createError ? 'learning-note-folder-error' : undefined" @input="emit('update:name', $event.target.value)" @keydown.esc.stop.prevent="!busy && emit('cancel-create')" />
        <button type="submit" class="learning-submit-button" :disabled="!available || !name?.trim()" :aria-busy="busy"><i v-if="busy" class="ri-loader-4-line learning-task-spinner" aria-hidden="true" /><span>{{ busy ? '创建中…' : '创建' }}</span></button>
      </form>
      <p v-if="createError" id="learning-note-folder-error" class="learning-task-error-text" role="alert">{{ createError }}</p>
    </div>
    <div class="learning-note-folder-selected" :title="path">
      <span>保存位置</span>
      <span v-if="loading">正在加载可选目录</span>
      <span v-else-if="busy && creating" role="status">正在创建目录，请稍候。</span>
      <span class="sr-only" aria-live="polite">{{ !loading && !error ? path : '' }}</span>
      <span v-if="!loading && !error && pathSegments.length" class="learning-note-folder-trail" aria-hidden="true">
        <template v-for="(segment, index) in pathSegments" :key="index">
          <i v-if="index" class="ri-arrow-right-s-line" />
          <strong v-if="index === pathSegments.length - 1">{{ segment }}</strong>
          <span v-else>{{ segment }}</span>
        </template>
      </span>
    </div>
    <template #footer-leading>
      <button id="learning-note-folder-create-button" type="button" class="learning-note-folder-text-button learning-note-folder-new" :disabled="!available || !current || current.disabled" @click="emit(creating ? 'cancel-create' : 'start-create')">
        <i :class="creating ? 'ri-close-line' : 'ri-folder-add-line'" aria-hidden="true" />{{ creating ? '取消新建' : '新建目录' }}
      </button>
    </template>
    <template #footer>
      <button type="button" class="learning-note-folder-text-button" :disabled="busy" @click="emit('close')">取消</button>
      <button type="button" class="learning-submit-button" :disabled="!available || !current || current.disabled || creating" @click="emit('confirm')">确认位置</button>
    </template>
  </LearningSpaceDialog>
</template>

<style>
.learning-note-folder-dialog .learning-dialog-header { padding: 20px 24px 16px; }
.learning-note-folder-dialog .learning-dialog-title { font-size: 19px; line-height: 1.5; }
.learning-note-folder-dialog .learning-dialog-content { display: flex; flex-direction: column; padding: 0 24px 4px; }
.learning-note-folder-dialog .learning-dialog-footer { padding: 12px 24px; }
.learning-note-folder-dialog .learning-dialog-footer > div { flex: 0 0 auto; }
.learning-note-folder-dialog .learning-submit-button { min-width: 0; min-height: 36px; padding: 0 16px; font-size: 13px; white-space: nowrap; }

.learning-note-folder-browser {
  display: flex;
  flex: 0 1 auto;
  min-height: 8rem;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--ui-border-panel);
  border-radius: 10px;
  background: var(--ui-bg-2);
}
.learning-note-folder-search {
  display: flex;
  min-height: 42px;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  border-bottom: 1px solid var(--ui-border-card);
  padding-inline: 12px 8px;
  background: var(--ui-bg-3);
  color: var(--ui-text-sub);
}
.learning-note-folder-search:focus-within { box-shadow: inset 0 -1px var(--ui-focus-ring); }
.learning-note-folder-search input { min-width: 0; min-height: 40px; flex: 1; outline: none; background: transparent; color: var(--ui-text-main); font-size: 13px; }
.learning-note-folder-search input::placeholder { color: var(--ui-text-aux); opacity: 1; }
.learning-note-folder-search input::-webkit-search-cancel-button { appearance: none; }
.learning-note-folder-clear { display: grid; width: 28px; height: 28px; flex: none; place-items: center; border-radius: 6px; }
.learning-note-folder-clear:hover { background: var(--ui-fill-hover); color: var(--ui-text-main); }

.learning-note-folder-viewport {
  --folder-row-height: 34px;
  position: relative;
  flex: 0 1 min(calc(6 * var(--folder-row-height) + 8px), 36vh);
  min-height: 0;
  overflow: hidden auto;
  overscroll-behavior-y: contain;
  scrollbar-gutter: stable;
}
.learning-note-folder-viewport::-webkit-scrollbar { width: 8px; }
.learning-note-folder-viewport::-webkit-scrollbar-thumb { border: 2px solid transparent; border-radius: 8px; background: color-mix(in srgb, var(--ui-text-sub) 44%, transparent) padding-box; }
.learning-note-folder-viewport::-webkit-scrollbar-thumb:hover { background-color: var(--ui-text-aux); }
.learning-note-folder-viewport::-webkit-scrollbar-button { display: none; }
.learning-note-folder-list { margin: 0; padding: 4px; list-style: none; }
.learning-note-folder-row { display: flex; min-width: 0; align-items: stretch; border-radius: 6px; padding-inline: 4px 0; color: var(--ui-text-main); }
.learning-note-folder-row:not(.is-selected):has(button:hover:not(:disabled)) { background: var(--ui-fill-hover); }
.learning-note-folder-row.is-selected { background: var(--ui-accent-soft); color: var(--ui-accent-soft-text); }
.learning-note-folder-indent {
  flex: 0 0 var(--folder-indent);
  background: repeating-linear-gradient(to right, transparent 0 13px, var(--ui-border-panel) 13px 14px, transparent 14px 16px);
}
.learning-note-folder-toggle, .learning-note-folder-toggle-placeholder { flex: 0 0 28px; }
.learning-note-folder-toggle { display: grid; place-items: center; border-radius: 5px; color: var(--ui-text-sub); font-size: 20px; line-height: 1; }
.learning-note-folder-toggle[aria-expanded='true'] { color: var(--ui-text-main); }
.learning-note-folder-toggle:hover:not(:disabled) { background: var(--ui-fill-hover); color: var(--ui-text-main); }
.learning-note-folder-choice { display: flex; flex: 1; min-width: 0; min-height: var(--folder-row-height); align-items: center; gap: 8px; border-radius: 6px; padding: 4px 10px 4px 2px; text-align: start; font-size: 13px; }
.learning-note-folder-choice i { flex: none; font-size: 16px; }
.learning-note-folder-icon { color: var(--ui-text-sub); }
.learning-note-folder-choice[aria-pressed='true'] .learning-note-folder-icon { color: inherit; }
.learning-note-folder-choice[aria-pressed='true']:disabled { opacity: 1; }
.learning-note-folder-choice:focus-visible, .learning-note-folder-toggle:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: -2px; }
.learning-note-folder-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; }
.learning-note-folder-name, .learning-note-folder-parents { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.learning-note-folder-parents { color: var(--ui-text-sub); font-size: 11px; }
.learning-note-folder-choice[aria-pressed='true'] .learning-note-folder-name { font-weight: 600; }
.learning-note-folder-row.is-searching .learning-note-folder-choice { min-height: 42px; padding-inline-start: 8px; }
.learning-note-folder-message { display: grid; min-height: 100%; align-content: center; justify-items: center; gap: 6px; padding: 12px; color: var(--ui-text-sub); text-align: center; font-size: 13px; }
.learning-note-folder-message > i { font-size: 20px; }
.learning-note-folder-message p { margin: 0; line-height: 1.6; overflow-wrap: anywhere; }
.learning-note-folder-message small { font-size: 12px; line-height: 1.6; }

.learning-note-folder-selected { display: flex; min-height: 44px; flex: 0 0 auto; align-items: center; gap: 12px; padding: 6px 2px; color: var(--ui-text-sub); font-size: 12px; line-height: 16px; }
.learning-note-folder-selected > span:first-child { flex: none; }
.learning-note-folder-trail { display: -webkit-box; min-width: 0; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
.learning-note-folder-trail i { margin-inline: 2px; color: var(--ui-text-aux); }
.learning-note-folder-trail strong { color: var(--ui-text-main); font-weight: 600; }
.learning-note-folder-create { flex: 0 0 auto; margin-top: 8px; padding: 8px 10px; border-radius: 8px; background: var(--ui-bg-3); font-size: 12px; }
.learning-note-folder-create label { color: var(--ui-text-sub); overflow-wrap: anywhere; }
.learning-note-folder-create form { display: flex; gap: 8px; margin-top: 4px; }
.learning-note-folder-create input { width: 100%; min-width: 0; min-height: 36px; padding: 4px 8px; font-size: 13px; }
.learning-note-folder-create p { margin-top: 4px; }
.learning-note-folder-text-button { display: inline-flex; min-height: 36px; align-items: center; gap: 6px; padding: 0 10px; border-radius: 8px; color: var(--ui-text-main); font-size: 13px; white-space: nowrap; }
.learning-note-folder-text-button:hover:not(:disabled) { background: var(--ui-fill-hover); }
.learning-note-folder-new { border: 1px solid var(--ui-border-panel); }
.learning-note-folder-new i { font-size: 16px; }

@media (max-width: 440px) {
  .learning-note-folder-dialog .learning-dialog-header,
  .learning-note-folder-dialog .learning-dialog-content,
  .learning-note-folder-dialog .learning-dialog-footer { padding-inline: 16px; }
}
</style>
