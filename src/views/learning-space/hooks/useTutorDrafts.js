import { computed, onScopeDispose, watch } from 'vue'
import { getWorkspaceStorageKey } from '../../../utils/workspaceStorage.js'

// Ephemeral drafts live in the mode-scoped store, never SQLite or model history.
export function useTutorDrafts({ store, goal, text, agentId, teachingMode, attachments }) {
  const key = computed(() => `${store.isDemo ? `demo:${store.sessionId}` : getWorkspaceStorageKey('learning-tutor-draft')}:${goal.value?.id || ''}:${goal.value?.conversation_id || ''}`)
  const save = id => { if (id) store.setTutorDraft(id, { text: text.value, agentId: agentId.value, teachingMode: teachingMode.value, attachments: attachments?.value || [] }) }
  watch(key, (id, previous) => {
    save(previous)
    const draft = store.getTutorDraft(id)
    text.value = draft?.text || ''
    agentId.value = draft?.agentId || ''
    teachingMode.value = draft?.teachingMode || ''
    if (attachments) attachments.value = draft?.attachments || []
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => save(key.value))
  return { key }
}
