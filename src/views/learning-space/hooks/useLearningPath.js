import { onBeforeUnmount, reactive, ref } from 'vue'
import { useMessage } from '@/components/MsMessage/useMessage'
import { usePathPreparation } from './usePathPreparation.js'

export function useLearningPath({ store, goal, nodes, selectedNodeId, returnState, pendingAction, modelRequest, hasPathModel, runAction, loadNotes }) {
  const message = useMessage()
  let disposed = false

  const pathDraft = ref([])
  const pathReview = ref(null)
  const pathDraftVisible = ref(false)
  const pathDraftSaveError = ref('')
  const pathBusy = ref(false)
  const pathProgress = ref(null)
  const pathCancelling = ref(false)
  const pathCancelled = ref(false)
  let pathRun = null
  const pathError = ref('')
  const pathNeedsReload = ref(false)

  const pathRequest = ref(returnState?.pathRequest || '')
  const pathConfirmation = ref(null)

  const preparation = reactive(usePathPreparation({ store, goal, request: pathRequest, modelRequest, generate: generatePath }))
  async function openPreparation() {
    if (pathBusy.value || pendingAction.value || pathNeedsReload.value || !hasPathModel.value) return
    preparation.open()
    if (preparation.needsOrganization) await preparation.organize(false)
  }
  async function generatePath(confirmation) {
    if (!confirmation?.id) return
    if (pathBusy.value || !goal.value || pendingAction.value || pathNeedsReload.value || !hasPathModel.value) return
    const configured = modelRequest(goal.value.default_agent_id)
    if (!configured) return
    const goalId = goal.value.id
    const session = store.sessionId
    const client = store.api
    const isCurrentGoal = () => !disposed && goal.value?.id === goalId && store.sessionId === session && store.api === client
    const run = { id: `path_${Date.now()}_${Math.random().toString(36).slice(2)}`, client, unsubscribe: null }
    pathRun = run
    pathError.value = ''
    pathBusy.value = true
    pathProgress.value = null
    pathCancelled.value = false
    try {
      run.unsubscribe = client.onPathProgress?.(progress => {
        if (pathRun === run && isCurrentGoal() && progress.requestId === run.id && progress.goalId === goalId) {
          pathProgress.value = progress
        }
      })
      const draft = await client.generatePath({ requestId: run.id, goalId, confirmation, agentId: goal.value.default_agent_id, ...configured })
      if (!isCurrentGoal()) return
      if (draft?.cancelled) {
        pathCancelled.value = true
        return
      }
      if (!Array.isArray(draft?.nodes) || !draft.nodes.length) throw new Error('模型未返回有效的知识点。')
      const aligned = await Promise.all(draft.nodes.map(async node => {
        const candidates = await client.searchConcepts(goalId, node.title, 12)
        return { ...node, conceptId: '', createNewConcept: !candidates.length, conceptResolved: !candidates.length,
          conceptQuery: node.title.trim(), conceptCandidates: candidates, dependsOnNodeIds: [] }
      }))
      if (!isCurrentGoal()) return
      pathDraft.value = aligned
      pathConfirmation.value = draft.confirmation || confirmation
      pathReview.value = draft.review || null
      pathDraftVisible.value = true
    } catch (error) {
      if (isCurrentGoal()) pathError.value = error.message?.slice(0, 600) || '未能取得学习路径草稿。'
    } finally {
      run.unsubscribe?.()
      pathRun = null
      pathBusy.value = false
      pathCancelling.value = false
      pathProgress.value = null
    }
  }

  async function cancelPath() {
    const run = pathRun
    if (!run || pathCancelling.value || !run.client.cancelPath) return
    pathCancelling.value = true
    try {
      const stopping = await run.client.cancelPath(run.id)
      if (!stopping && pathRun === run) pathCancelling.value = false
    } catch {
      if (pathRun === run) {
        pathCancelling.value = false
        message.error('暂时无法停止生成，请重试。')
      }
    }
  }

  async function refreshSavedPath(goalId) {
    try {
      await store.refresh(goalId)
    } catch {
      pathNeedsReload.value = true
      return
    }
    pathNeedsReload.value = false
    if (!selectedNodeId.value && nodes.value[0]) {
      selectedNodeId.value = nodes.value[0].id
      loadNotes()
    }
  }

  async function retryPathRefresh() {
    if (!pathNeedsReload.value || pendingAction.value) return
    await runAction('refreshPath', () => refreshSavedPath(goal.value.id), '读取学习路径失败')
  }

  async function savePathDraft() {
    if (!pathDraftVisible.value || !pathDraft.value.length || pathDraft.value.some(node => !node.title?.trim() || node.conceptResolved === false)) return
    const goalId = goal.value.id
    await runAction('savePath', async () => {
      pathDraftSaveError.value = ''
      try {
        await store.savePathDraft(goalId, pathDraft.value, pathConfirmation.value)
      } catch (error) {
        pathDraftSaveError.value = error.message?.slice(0, 240) || '请重试保存。'
        return
      }
      // After a successful write, only the read can be retried.
      await refreshSavedPath(goalId)
      closePathDraft(false)
      if (!pathNeedsReload.value) message.success('学习路径已加入目标')
    }, '读取已保存的学习路径失败')
  }

  function closePathDraft(visible) {
    pathDraftVisible.value = visible
    if (!visible) {
      pathDraft.value = []
      pathReview.value = null
      pathDraftSaveError.value = ''
    }
  }

  onBeforeUnmount(() => {
    disposed = true
    pathRun?.unsubscribe?.()
    pathRun?.client.cancelPath?.(pathRun.id).catch(() => {})
  })

  return {
    pathDraft, pathReview, pathDraftVisible, pathDraftSaveError, pathBusy, pathProgress,
    pathCancelling, pathCancelled, pathError, pathNeedsReload, pathRequest, preparation,
    openPreparation, cancelPath, retryPathRefresh, savePathDraft, closePathDraft,
  }
}
