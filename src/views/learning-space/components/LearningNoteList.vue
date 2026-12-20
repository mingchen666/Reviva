<script setup>
import { computed } from 'vue'
import { noteExcerpt } from '../utils/noteFormatting'

const props = defineProps({
  notes: { type: Array, required: true },
  folders: { type: Array, required: true },
  foldersReady: Boolean,
  query: { type: String, default: '' },
  loading: Boolean,
  busy: Boolean,
  error: { type: String, default: '' },
})
const emit = defineEmits(['update:query', 'open-note', 'create-note', 'retry'])
const rows = computed(() => {
  const folders = new Map(props.folders.map(folder => [folder.id, folder]))
  return props.notes.map(note => {
    const folder = folders.get(note.folder_id)
    const path = folder?.path || folder?.name || ''
    const segments = path.split('/')
    const name = folder?.name || segments.at(-1) || missingFolderLabel(note)
    const parents = segments.slice(0, -1).join(' / ')
    const title = note.title || '未命名笔记'
    const content = note.content || ''
    const excerpt = noteExcerpt(content)
    const searchText = [title, path, parents, name, excerpt, content].join('\n').toLocaleLowerCase()
    return { note, title, path, name, parents, excerpt, searchText }
  })
})
function missingFolderLabel(note) {
  if (note.folder_id) return props.foldersReady ? '原目录不可用' : ''
  return note.note_id && !note.link_missing ? '笔记根目录' : ''
}
const term = computed(() => props.query.trim().toLocaleLowerCase())
const results = computed(() => term.value ? rows.value.filter(row => row.searchText.includes(term.value)) : rows.value)
</script>

<template>
  <section class="learning-note-list learning-page-width" aria-labelledby="learning-note-list-heading" :aria-busy="loading">
    <header class="learning-note-list-header">
      <div class="learning-note-list-heading">
        <h2 id="learning-note-list-heading" tabindex="-1">本节笔记</h2>
        <button type="button" class="learning-submit-button learning-note-list-new" :disabled="loading || busy || !!error" @click="emit('create-note')">
          <i class="ri-add-line" aria-hidden="true" />新建笔记
        </button>
      </div>
      <label v-if="notes.length" class="learning-note-list-search">
        <i class="ri-search-line" aria-hidden="true" />
        <input id="learning-note-search" type="search" :value="query" aria-label="搜索本节笔记" placeholder="搜索标题、正文或目录" @input="emit('update:query', $event.target.value)" @keydown.esc.stop="query && emit('update:query', '')" />
        <button v-if="query" type="button" class="learning-note-list-clear" aria-label="清空搜索" title="清空搜索（Esc）" @click.prevent="emit('update:query', '')"><i class="ri-close-line" aria-hidden="true" /></button>
      </label>
    </header>
    <p v-if="loading" class="learning-note-list-empty" role="status">正在加载笔记…</p>
    <div v-else-if="error" class="learning-note-list-empty" role="alert">
      <strong>暂时无法读取笔记</strong>
      <p>{{ error }}</p>
      <button type="button" class="learning-quiet-button" @click="emit('retry')"><i class="ri-refresh-line" aria-hidden="true" />重新读取笔记</button>
    </div>
    <div v-else-if="!results.length" class="learning-note-list-empty" role="status">
      <i :class="term ? 'ri-search-line' : 'ri-booklet-line'" aria-hidden="true" />
      <strong>{{ term ? '没有匹配的笔记' : '本节还没有笔记' }}</strong>
      <p>{{ term ? '试试其他关键词。' : '记下对这个知识点的理解、例子或问题。' }}</p>
      <button v-if="term" type="button" class="learning-quiet-button learning-note-list-empty-action" @click="emit('update:query', '')"><i class="ri-close-line" aria-hidden="true" />清空搜索条件</button>
      <button v-else type="button" class="learning-submit-button learning-note-list-empty-action" :disabled="busy" @click="emit('create-note')"><i class="ri-add-line" aria-hidden="true" />新建第一条笔记</button>
    </div>
    <ul v-else class="learning-note-list-rows">
      <li v-for="row in results" :key="row.note.id">
        <button type="button" class="learning-note-list-row" :data-learning-note="row.note.id" :disabled="busy" @click="emit('open-note', row.note)">
          <i class="ri-file-text-line learning-note-list-icon" aria-hidden="true" />
          <span class="learning-note-list-copy">
            <strong class="learning-note-list-title" :title="row.title">{{ row.title }}</strong>
            <span class="learning-note-list-excerpt">{{ row.note.link_missing ? '关联的笔记或文件已不可用' : row.excerpt }}</span>
            <span v-if="row.name" class="learning-note-list-location" :title="row.path || row.name">
              <i class="ri-folder-3-line" aria-hidden="true" />
              <span v-if="row.parents" class="learning-note-list-parents">{{ row.parents }}</span>
              <i v-if="row.parents" class="ri-arrow-right-s-line" aria-hidden="true" />
              <span class="learning-note-list-folder">{{ row.name }}</span>
            </span>
          </span>
          <i class="ri-arrow-right-s-line learning-note-list-arrow" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.learning-note-list { color: var(--ui-text-main); padding-bottom: 24px; }
.learning-note-list-header { position: sticky; top: 0; z-index: 2; display: grid; gap: 12px; padding: 16px 0 12px; background: var(--learning-paper); }
.learning-note-list-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.learning-note-list-heading h2 { font-size: 24px; font-weight: 650; line-height: 1.4; }
.learning-note-list-heading h2:focus { outline: none; }
.learning-note-list-header .learning-note-list-new { min-width: 0; min-height: 36px; padding: 0 12px; border-radius: 8px; font-size: 13px; white-space: nowrap; }
.learning-note-list-search { display: flex; align-items: center; gap: 8px; min-height: 38px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--ui-border-card); color: var(--ui-text-sub); }
.learning-note-list-search:focus-within { border-color: var(--ui-focus-ring); }
.learning-note-list-search > i { font-size: 16px; }
.learning-note-list-search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--ui-text-main); font-size: 14px; }
.learning-note-list-search input::placeholder { color: var(--ui-text-sub); }
.learning-note-list-clear { display: grid; width: 24px; height: 24px; flex: none; place-items: center; border-radius: 6px; color: var(--ui-text-sub); font-size: 15px; }
.learning-note-list-clear:hover { background: var(--ui-fill-hover); color: var(--ui-text-main); }
.learning-note-list-empty-action { margin-top: 6px; min-height: 36px; padding: 0 14px; border-radius: 8px; font-size: 13px; }
.learning-note-list-rows { list-style: none; }
.learning-note-list-rows li { border-bottom: 1px solid var(--ui-border-card); }
.learning-note-list-row { display: flex; width: 100%; align-items: flex-start; gap: 12px; padding: 12px 8px; border-radius: 7px; color: var(--ui-text-main); text-align: start; }
.learning-note-list-row:hover:not(:disabled) { background: color-mix(in srgb, var(--ui-accent) 8%, var(--learning-paper)); }
.learning-note-list-row:hover:not(:disabled) :is(.learning-note-list-title, .learning-note-list-arrow) { color: var(--ui-accent-soft-text); }
.learning-note-list-icon { margin-top: 2px; color: var(--ui-text-sub); font-size: 18px; line-height: 1.4; }
.learning-note-list-copy { display: grid; flex: 1; min-width: 0; gap: 4px; }
.learning-note-list-title, .learning-note-list-excerpt { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }
.learning-note-list-title { font-size: 15px; font-weight: 650; line-height: 1.5; }
.learning-note-list-excerpt { font-size: 13px; line-height: 1.5; color: var(--ui-text-sub); }
.learning-note-list-location { display: flex; min-width: 0; align-items: center; gap: 5px; color: var(--ui-text-sub); font-size: 12px; line-height: 1.5; }
.learning-note-list-location span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.learning-note-list-parents { max-width: 55%; }
.learning-note-list-folder { font-weight: 500; }
.learning-note-list-arrow { align-self: center; color: var(--ui-text-sub); font-size: 18px; }
.learning-note-list-empty { display: grid; justify-items: center; gap: 8px; padding: 48px 12px; color: var(--ui-text-sub); font-size: 14px; text-align: center; overflow-wrap: anywhere; }
.learning-note-list-empty i { font-size: 24px; }
.learning-note-list-empty strong { color: var(--ui-text-main); }
@container learning-page (max-width: 440px) {
  .learning-note-list-header { padding-top: 12px; }
  .learning-note-list-heading h2 { font-size: 20px; }
  .learning-note-list-row { gap: 8px; }
}
</style>
