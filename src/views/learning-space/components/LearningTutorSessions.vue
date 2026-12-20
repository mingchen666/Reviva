<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import LearningTooltip from './LearningTooltip.vue'

const props = defineProps({
  open: Boolean,
  goal: { type: Object, required: true },
  disabled: Boolean,
  loading: Boolean,
  error: { type: String, default: '' },
})
const emit = defineEmits(['close', 'action'])

const drawerEl = ref(null)
const backBtnEl = ref(null)
const searchInputEl = ref(null)
const renameInputEl = ref(null)
const query = ref('')
const editingId = ref('')
const editingTitle = ref('')
const showArchived = ref(false)
let editingOriginalTitle = ''
let pendingRenameId = ''
let pendingCloseOnCreate = false

const allSessions = computed(() => props.goal.sessions || [])
const term = computed(() => query.value.trim().toLocaleLowerCase())
const matchesQuery = session => !term.value || String(session.title || '').toLocaleLowerCase().includes(term.value)
const activeSessions = computed(() => allSessions.value.filter(item => !item.archived && matchesQuery(item)))
const archivedSessions = computed(() => allSessions.value.filter(item => item.archived && matchesQuery(item)))
const totalActive = computed(() => allSessions.value.filter(item => !item.archived).length)
const showSearch = computed(() => allSessions.value.length >= 4)

function formatSessionTime(raw) {
  if (!raw) return ''
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return ''
  const diffMs = Date.now() - date.getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return '刚刚'
  if (mins < 60) return `${mins} 分钟前`
  const now = new Date()
  const pad = n => String(n).padStart(2, '0')
  if (date.toDateString() === now.toDateString()) return `${pad(date.getHours())}:${pad(date.getMinutes())}`
  if (date.getFullYear() === now.getFullYear()) return `${date.getMonth() + 1}/${date.getDate()}`
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`
}

async function startRename(session) {
  if (props.disabled) return
  editingId.value = session.conversation_id
  editingOriginalTitle = String(session.title || '').trim()
  editingTitle.value = session.title || ''
  pendingRenameId = ''
  await nextTick()
  const input = Array.isArray(renameInputEl.value) ? renameInputEl.value[0] : renameInputEl.value
  input?.focus()
  input?.select()
}

function cancelRename() {
  editingId.value = ''
  editingTitle.value = ''
  editingOriginalTitle = ''
  pendingRenameId = ''
}

function submitRename(session) {
  const next = editingTitle.value.trim()
  if (props.disabled || !next) return
  if (next === String(session.title || '').trim()) {
    cancelRename()
    return
  }
  pendingRenameId = session.conversation_id
  emit('action', 'renameSession', session.conversation_id, next)
}

function selectSession(session) {
  if (props.disabled || editingId.value === session.conversation_id) return
  if (session.conversation_id === props.goal.conversation_id) {
    emit('close')
    return
  }
  emit('action', 'switchSession', session.conversation_id)
  emit('close')
}

function createNewSession() {
  if (props.disabled) return
  pendingCloseOnCreate = true
  emit('action', 'createSession')
}

function onKeydown(event) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  if (editingId.value) {
    cancelRename()
    return
  }
  emit('close')
}

// 仅当正在编辑的会话已被删掉或提交的重命名成功落库时收起编辑态；其他会话归档/恢复不影响当前重命名草稿。
watch(allSessions, nextList => {
  if (!editingId.value) return
  const current = nextList.find(item => item.conversation_id === editingId.value)
  if (!current) {
    cancelRename()
    return
  }
  if (pendingRenameId === editingId.value && String(current.title || '').trim() === editingTitle.value.trim() && String(current.title || '').trim() !== editingOriginalTitle) {
    cancelRename()
  }
}, { deep: true })

watch(() => props.goal.conversation_id, (nextId, prevId) => {
  if (pendingCloseOnCreate && nextId && nextId !== prevId) {
    pendingCloseOnCreate = false
    if (props.open) emit('close')
  }
})

watch(() => props.loading, (busy, wasBusy) => {
  if (busy) return
  if (props.error) {
    pendingCloseOnCreate = false
    pendingRenameId = ''
    return
  }
  if (wasBusy && pendingRenameId && pendingRenameId === editingId.value) {
    cancelRename()
  }
})

watch(() => props.open, async visible => {
  if (visible) {
    query.value = ''
    await nextTick()
    if (showSearch.value) searchInputEl.value?.focus()
    else backBtnEl.value?.focus()
  } else {
    cancelRename()
    pendingCloseOnCreate = false
  }
})

watch(() => props.goal.id, () => {
  cancelRename()
  query.value = ''
  showArchived.value = false
  if (props.open) emit('close')
})
</script>

<template>
  <Transition name="tutor-history-drawer">
    <section
      v-if="open"
      id="learning-tutor-history"
      ref="drawerEl"
      class="tutor-history-drawer"
      role="region"
      aria-label="导师对话历史"
      :aria-busy="loading"
      @keydown="onKeydown"
    >
      <header class="tutor-history-header">
        <button
          ref="backBtnEl"
          type="button"
          class="learning-quiet-button tutor-history-back"
          aria-label="返回当前对话"
          @click="emit('close')"
        >
          <i class="ri-arrow-left-line" aria-hidden="true" />
          <span>返回</span>
        </button>
        <div class="tutor-history-heading">
          <h3>对话历史</h3>
          <span class="tutor-history-count">{{ totalActive }}</span>
        </div>
        <LearningTooltip
          label="新建对话，当前草稿会保留"
          type="button"
          class="tutor-history-new"
          aria-label="新建对话"
          :disabled="disabled"
          @click="createNewSession"
        >
          <i class="ri-add-line" aria-hidden="true" />新建
        </LearningTooltip>
      </header>

      <div v-if="showSearch" class="tutor-history-search-wrap">
        <label class="tutor-history-search">
          <i class="ri-search-line" aria-hidden="true" />
          <input
            ref="searchInputEl"
            v-model="query"
            type="search"
            aria-label="搜索对话历史"
            placeholder="搜索会话标题…"
            :disabled="disabled"
          />
          <LearningTooltip
            v-if="query"
            label="清空搜索"
            type="button"
            class="tutor-history-search-clear"
            aria-label="清空搜索"
            @click="query = ''; searchInputEl?.focus()"
          >
            <i class="ri-close-line" aria-hidden="true" />
          </LearningTooltip>
        </label>
      </div>

      <p v-if="error" role="alert" class="tutor-history-notice is-error">
        <i class="ri-error-warning-line" aria-hidden="true" />
        <span>{{ error }}</span>
      </p>
      <p v-else-if="loading" role="status" class="tutor-history-notice">
        <i class="ri-loader-4-line animate-spin" aria-hidden="true" />
        <span>正在更新会话…</span>
      </p>

      <div class="tutor-history-body thin-scroll">
        <ul v-if="activeSessions.length" class="tutor-history-list" aria-label="活动对话">
          <li
            v-for="session in activeSessions"
            :key="session.conversation_id"
            class="tutor-history-item"
            :class="{
              'is-current': session.conversation_id === goal.conversation_id,
              'is-editing': editingId === session.conversation_id,
            }"
          >
            <form
              v-if="editingId === session.conversation_id"
              class="tutor-history-rename-form"
              @submit.prevent="submitRename(session)"
            >
              <input
                ref="renameInputEl"
                v-model="editingTitle"
                class="tutor-history-rename-input"
                aria-label="会话名称"
                maxlength="160"
                :disabled="disabled"
              />
              <LearningTooltip
                label="保存会话名称（Enter）"
                type="submit"
                class="tutor-history-icon-btn is-confirm"
                aria-label="保存会话名称"
                :disabled="disabled || !editingTitle.trim()"
              >
                <i class="ri-check-line" aria-hidden="true" />
              </LearningTooltip>
              <LearningTooltip
                label="取消（Esc）"
                type="button"
                class="tutor-history-icon-btn"
                aria-label="取消重命名"
                :disabled="disabled"
                @click="cancelRename"
              >
                <i class="ri-close-line" aria-hidden="true" />
              </LearningTooltip>
            </form>
            <template v-else>
              <button
                type="button"
                class="tutor-history-item-main"
                :aria-current="session.conversation_id === goal.conversation_id ? 'true' : undefined"
                :disabled="disabled"
                @click="selectSession(session)"
                @dblclick.stop="startRename(session)"
              >
                <span class="tutor-history-item-dot" aria-hidden="true" />
                <span class="tutor-history-item-copy">
                  <span class="tutor-history-item-title-row">
                    <span class="tutor-history-item-title" :title="session.title">{{ session.title }}</span>
                    <span v-if="session.conversation_id === goal.conversation_id" class="tutor-history-badge">当前</span>
                  </span>
                  <span v-if="formatSessionTime(session.updated_at || session.created_at)" class="tutor-history-item-time">
                    {{ formatSessionTime(session.updated_at || session.created_at) }}
                  </span>
                </span>
              </button>
              <div class="tutor-history-item-actions" role="group" :aria-label="`操作会话 ${session.title}`">
                <LearningTooltip
                  label="重命名会话"
                  type="button"
                  class="tutor-history-icon-btn tutor-history-rename-btn"
                  aria-label="重命名会话"
                  :disabled="disabled"
                  @click.stop="startRename(session)"
                >
                  <i class="ri-edit-line" aria-hidden="true" />
                </LearningTooltip>
                <LearningTooltip
                  label="归档会话（保留全部消息）"
                  type="button"
                  class="tutor-history-icon-btn tutor-history-archive-btn"
                  aria-label="归档会话"
                  :disabled="disabled"
                  @click.stop="emit('action', 'archiveSession', session.conversation_id, true)"
                >
                  <i class="ri-inbox-archive-line" aria-hidden="true" />
                </LearningTooltip>
              </div>
            </template>
          </li>
        </ul>

        <p v-else-if="term && !archivedSessions.length" class="tutor-history-empty" role="status">
          <i class="ri-search-line" aria-hidden="true" />
          <span>没有匹配的对话，试试其他关键词</span>
        </p>

        <details
          v-if="archivedSessions.length"
          class="tutor-history-archived"
          :open="showArchived || !!term"
          @toggle="showArchived = $event.target.open"
        >
          <summary class="tutor-history-archived-summary">
            <i class="ri-archive-line" aria-hidden="true" />
            <span>已归档</span>
            <span class="tutor-history-count">{{ archivedSessions.length }}</span>
            <i class="ri-arrow-down-s-line tutor-history-archived-chevron" aria-hidden="true" />
          </summary>
          <ul class="tutor-history-list tutor-history-list--archived" aria-label="已归档对话">
            <li
              v-for="session in archivedSessions"
              :key="session.conversation_id"
              class="tutor-history-item is-archived"
              :class="{ 'is-editing': editingId === session.conversation_id }"
            >
              <form
                v-if="editingId === session.conversation_id"
                class="tutor-history-rename-form"
                @submit.prevent="submitRename(session)"
              >
                <input
                  ref="renameInputEl"
                  v-model="editingTitle"
                  class="tutor-history-rename-input"
                  aria-label="会话名称"
                  maxlength="160"
                  :disabled="disabled"
                />
                  <LearningTooltip
                    label="保存会话名称（Enter）"
                    type="submit"
                  class="tutor-history-icon-btn is-confirm"
                  aria-label="保存会话名称"
                  :disabled="disabled || !editingTitle.trim()"
                >
                  <i class="ri-check-line" aria-hidden="true" />
                  </LearningTooltip>
                  <LearningTooltip
                    label="取消（Esc）"
                    type="button"
                  class="tutor-history-icon-btn"
                  aria-label="取消重命名"
                  :disabled="disabled"
                  @click="cancelRename"
                >
                  <i class="ri-close-line" aria-hidden="true" />
                  </LearningTooltip>
              </form>
              <template v-else>
                <div class="tutor-history-item-main is-static">
                  <i class="ri-chat-3-line tutor-history-archived-icon" aria-hidden="true" />
                  <span class="tutor-history-item-copy">
                    <span class="tutor-history-item-title" :title="session.title">{{ session.title }}</span>
                    <span v-if="formatSessionTime(session.updated_at || session.created_at)" class="tutor-history-item-time">
                      {{ formatSessionTime(session.updated_at || session.created_at) }}
                    </span>
                  </span>
                </div>
                <div class="tutor-history-item-actions is-visible" role="group" :aria-label="`操作已归档会话 ${session.title}`">
                  <LearningTooltip
                    label="重命名会话"
                    type="button"
                    class="tutor-history-icon-btn tutor-history-rename-btn"
                    aria-label="重命名会话"
                    :disabled="disabled"
                    @click="startRename(session)"
                  >
                    <i class="ri-edit-line" aria-hidden="true" />
                  </LearningTooltip>
                  <button
                    type="button"
                    class="tutor-history-restore-btn"
                    :disabled="disabled"
                    @click="emit('action', 'archiveSession', session.conversation_id, false)"
                  >
                    恢复
                  </button>
                </div>
              </template>
            </li>
          </ul>
        </details>
      </div>

      <footer class="tutor-history-footer">
        同一目标共享资料与路径，各会话历史独立，双击标题可重命名。
      </footer>
    </section>
  </Transition>
</template>

<style scoped>
.tutor-history-drawer {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--learning-surround);
  color: var(--ui-text-main);
}
.tutor-history-header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  margin-inline: 14px;
  padding: 12px 0 10px;
  border-bottom: 1px solid var(--ui-border-card);
}
.tutor-history-header :deep(.tutor-history-back) { min-height: 34px; padding: 0 9px 0 7px; border-radius: 8px; color: var(--ui-text-sub); font-size: 13px; }
.tutor-history-header :deep(.tutor-history-back:hover:not(:disabled)) { background: var(--ui-fill-hover); color: var(--ui-text-main); }
.tutor-history-heading { display: flex; min-width: 0; flex: 1; align-items: center; gap: 6px; }
.tutor-history-heading h3 { margin: 0; font-size: 14px; font-weight: 650; white-space: nowrap; }
.tutor-history-count {
  display: inline-flex;
  min-width: 20px;
  height: 20px;
  align-items: center;
  justify-content: center;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--ui-fill-hover);
  color: var(--ui-text-sub);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.tutor-history-header :deep(.tutor-history-new) {
  display: inline-flex;
  flex: none;
  min-height: 30px;
  align-items: center;
  gap: 4px;
  padding: 0 10px;
  border: 1px solid var(--ui-accent-soft-border);
  border-radius: 8px;
  background: var(--ui-accent-soft);
  color: var(--ui-accent-soft-text);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  transition: background-color 140ms ease;
}
.tutor-history-header :deep(.tutor-history-new:hover:not(:disabled)) { background: var(--ui-accent-soft-strong); }
.tutor-history-header :deep(.tutor-history-new:focus-visible) { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }

.tutor-history-search-wrap { flex: none; padding: 10px 14px 2px; }
.tutor-history-search {
  display: flex;
  min-height: 36px;
  align-items: center;
  gap: 7px;
  padding: 0 10px;
  border: 1px solid var(--ui-control-border);
  border-radius: 9px;
  background: var(--learning-paper);
  color: var(--ui-text-sub);
}
.tutor-history-search:focus-within { border-color: var(--ui-accent-text); box-shadow: 0 0 0 2px var(--ui-accent-soft); }
.tutor-history-search input { min-width: 0; flex: 1; border: 0; background: transparent; color: var(--ui-text-main); font-size: 13px; outline: none; }
.tutor-history-search input::placeholder { color: var(--ui-text-sub); }
.tutor-history-search :deep(.tutor-history-search-clear) { display: grid; width: 26px; height: 26px; place-items: center; border-radius: 6px; color: var(--ui-text-sub); }
.tutor-history-search :deep(.tutor-history-search-clear:hover) { background: var(--ui-fill-hover); color: var(--ui-text-main); }

.tutor-history-notice {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  margin: 10px 14px 0;
  padding: 8px 10px;
  border: 1px solid var(--ui-border-card);
  border-radius: 9px;
  background: var(--learning-paper);
  color: var(--ui-text-sub);
  font-size: 12px;
  line-height: 1.5;
}
.tutor-history-notice.is-error {
  border-color: color-mix(in srgb, var(--error) 30%, var(--ui-border-card));
  background: color-mix(in srgb, var(--error) 6%, var(--learning-paper));
  color: color-mix(in srgb, var(--error) 55%, var(--ui-text-main));
}

.tutor-history-body { min-height: 0; flex: 1; overflow-y: auto; padding: 12px 14px; }
.tutor-history-list { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.tutor-history-item {
  position: relative;
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 4px;
  border: 1px solid transparent;
  border-radius: 10px;
  transition: background-color 140ms ease, border-color 140ms ease;
}
.tutor-history-item:hover:not(.is-editing) { background: color-mix(in srgb, var(--ui-text-main) 5%, transparent); }
.tutor-history-item.is-current { border-color: var(--ui-accent-soft-border); background: var(--ui-accent-soft); }
.tutor-history-item.is-editing {
  border-color: var(--ui-accent-text);
  background: var(--learning-paper);
  box-shadow: 0 0 0 2px var(--ui-accent-soft);
}
.tutor-history-item-main {
  display: flex;
  min-width: 0;
  min-height: 44px;
  flex: 1;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: inherit;
  color: inherit;
  text-align: start;
}
.tutor-history-item-main.is-static { cursor: default; }
.tutor-history-item-dot {
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  background: var(--ui-control-border);
}
.tutor-history-item.is-current .tutor-history-item-dot { background: var(--ui-accent); }
.tutor-history-archived-icon { flex: none; color: var(--ui-text-dim); font-size: 14px; }
.tutor-history-item-copy { display: grid; min-width: 0; flex: 1; gap: 2px; }
.tutor-history-item-title-row { display: flex; min-width: 0; align-items: center; gap: 6px; }
.tutor-history-item-title {
  min-width: 0;
  overflow: hidden;
  color: var(--ui-text-main);
  font-size: 13px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tutor-history-item.is-current .tutor-history-item-title { color: var(--ui-accent-soft-text); font-weight: 650; }
.tutor-history-item.is-archived .tutor-history-item-title { color: var(--ui-text-sub); }
.tutor-history-badge {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--learning-paper);
  color: var(--ui-accent-soft-text);
  font-size: 11px;
  font-weight: 600;
}
.tutor-history-item-time { color: var(--ui-text-dim); font-size: 11px; font-variant-numeric: tabular-nums; }

.tutor-history-item-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
  padding-inline: 4px;
  opacity: .72;
  transition: opacity 140ms ease;
}
.tutor-history-item:hover .tutor-history-item-actions,
.tutor-history-item:focus-within .tutor-history-item-actions,
.tutor-history-item-actions.is-visible { opacity: 1; }
.tutor-history-item-actions :deep(.tutor-history-icon-btn) {
  display: grid;
  box-sizing: border-box;
  width: 30px;
  height: 34px;
  flex: none;
  place-items: center;
  color: var(--ui-text-sub);
  font-size: 15px;
  transition: color 120ms ease;
}
.tutor-history-item-actions :deep(.tutor-history-icon-btn:hover:not(:disabled)) { color: var(--ui-text-main); }
.tutor-history-item-actions :deep(.tutor-history-icon-btn:focus-visible) { outline: 2px solid var(--ui-focus-ring); outline-offset: 1px; }
.tutor-history-item-actions :deep(.tutor-history-icon-btn:disabled) { cursor: not-allowed; opacity: .45; }
.tutor-history-item-actions :deep(.tutor-history-icon-btn.is-confirm) { color: var(--ui-accent-text); }
.tutor-history-item-actions :deep(.tutor-history-archive-btn:hover:not(:disabled)) { color: var(--ui-text-main); }
.tutor-history-restore-btn {
  min-height: 34px;
  padding: 0 8px;
  color: var(--ui-text-sub);
  font-size: 12px;
  font-weight: 550;
  transition: color 140ms ease;
}
.tutor-history-restore-btn:hover:not(:disabled) { color: var(--ui-text-main); }

.tutor-history-rename-form {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  gap: 8px;
  padding: 5px 6px 5px 10px;
}
.tutor-history-rename-input {
  min-width: 0;
  flex: 1;
  height: 30px;
  border: 0;
  background: transparent;
  color: var(--ui-text-main);
  font-size: 13px;
  outline: none;
}
.tutor-history-rename-form :deep(.tutor-history-icon-btn) { display: grid; box-sizing: border-box; width: 34px; height: 34px; flex: none; place-items: center; color: var(--ui-text-sub); font-size: 15px; transition: color 120ms ease; }
.tutor-history-rename-form :deep(.tutor-history-icon-btn:hover:not(:disabled)) { color: var(--ui-text-main); }
.tutor-history-rename-form :deep(.tutor-history-icon-btn.is-confirm) { color: var(--ui-text-main); }
.tutor-history-rename-form :deep(.tutor-history-icon-btn:focus-visible) { outline: 2px solid var(--ui-focus-ring); outline-offset: 1px; }

.tutor-history-empty {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 36px 12px;
  color: var(--ui-text-sub);
  font-size: 13px;
  text-align: center;
}
.tutor-history-empty i { font-size: 20px; color: var(--ui-text-dim); }

.tutor-history-archived { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--ui-border-card); }
.tutor-history-archived-summary {
  display: flex;
  min-height: 34px;
  align-items: center;
  gap: 6px;
  padding: 0 8px;
  border-radius: 8px;
  color: var(--ui-text-sub);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  list-style: none;
  user-select: none;
}
.tutor-history-archived-summary:hover { background: var(--ui-fill-hover); color: var(--ui-text-main); }
.tutor-history-archived-chevron { margin-inline-start: auto; font-size: 15px; transition: transform 150ms ease; }
.tutor-history-archived[open] .tutor-history-archived-chevron { transform: rotate(180deg); }
.tutor-history-list--archived { margin-top: 6px; }

.tutor-history-footer {
  flex: none;
  margin-inline: 14px;
  padding: 10px 2px 14px;
  border-top: 1px solid var(--ui-border-card);
  color: var(--ui-text-dim);
  font-size: 11px;
  line-height: 1.5;
}

.tutor-history-drawer-enter-active { transition: transform 190ms cubic-bezier(.22, 1, .36, 1), opacity 180ms ease-out; }
.tutor-history-drawer-leave-active { transition: transform 150ms cubic-bezier(.22, 1, .36, 1), opacity 140ms ease-out; }
.tutor-history-drawer-enter-from,
.tutor-history-drawer-leave-to { transform: translateX(18px); opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .tutor-history-drawer-enter-active,
  .tutor-history-drawer-leave-active,
  .tutor-history-archived-chevron,
  .tutor-history-item-actions { transition: none; }
}
</style>
