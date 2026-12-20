import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useMessage } from '@/components/MsMessage/useMessage'
import { cleanErrorMessage } from '../utils/learningErrors.js'

export function useLearningReview({ store, goal, nodes, runAction, prepareTutorDraft, selectNode, contentTab }) {
  const message = useMessage()
  let disposed = false

  const reviewItems = ref([])
  const selectedReviewNodes = ref([])
  const reviewScopeText = ref('')
  const reviewItemsBusy = ref(false)
  const reviewItemsError = ref('')
  let reviewRevision = 0
  let reviewLoadedFor = null
  watch([() => store.api, () => store.sessionId, () => goal.value?.id], () => {
    ++reviewRevision
    reviewLoadedFor = null
    reviewItems.value = []
    reviewItemsError.value = ''
    reviewItemsBusy.value = false
  }, { immediate: true })
  // 复习范围从已确认的清单开始编辑，已确认的知识点也可以取消；目标刷新后清单变化才会重置选择。
  watch([() => goal.value?.id, () => JSON.stringify(goal.value?.reviewList?.nodeIds || []), () => goal.value?.reviewList?.scope_text || ''], () => {
    selectedReviewNodes.value = (goal.value?.reviewList?.nodeIds || []).filter(id => nodes.value.some(node => node.id === id))
    reviewScopeText.value = goal.value?.reviewList?.scope_text || ''
  }, { immediate: true })
  const reviewScopeDirty = computed(() => {
    const saved = goal.value?.reviewList
    if (!saved) return true
    return JSON.stringify([...selectedReviewNodes.value].sort()) !== JSON.stringify([...(saved.nodeIds || [])].sort()) || reviewScopeText.value.trim() !== String(saved.scope_text || '').trim()
  })

  async function loadReviewItems({ force = false } = {}) {
    if (!goal.value?.id || !store.api.listReviewItems) return
    const goalId = goal.value.id, client = store.api, session = store.sessionId
    if (!force && reviewLoadedFor?.client === client && reviewLoadedFor.session === session && reviewLoadedFor.goalId === goalId) return
    const revision = ++reviewRevision
    reviewItemsBusy.value = true
    reviewItemsError.value = ''
    try {
      const items = await client.listReviewItems(goalId, { status: 'pending' })
      if (!disposed && revision === reviewRevision && client === store.api && session === store.sessionId && goalId === goal.value?.id) {
        reviewItems.value = items
        reviewLoadedFor = { client, session, goalId }
      }
    } catch (error) {
      if (!disposed && revision === reviewRevision && client === store.api && session === store.sessionId && goalId === goal.value?.id) reviewItemsError.value = cleanErrorMessage(error, '加载待复习列表失败，请重试。')
    } finally { if (revision === reviewRevision) reviewItemsBusy.value = false }
  }

  async function confirmReviewScope() {
    if (!goal.value || !selectedReviewNodes.value.length || !reviewScopeDirty.value || !store.api.confirmReviewList) return
    const updating = !!goal.value.reviewList
    await runAction('review-scope', async () => {
      await store.api.confirmReviewList(goal.value.id, { scopeText: reviewScopeText.value, nodeIds: [...selectedReviewNodes.value] })
      await store.refresh(goal.value.id)
      message.success(updating ? '复习范围已更新' : '复习范围已确认')
    }, '确认复习范围失败')
  }

  async function clearReviewItem(item) {
    if (!store.api.updateReviewItem) return
    await runAction('review-item', async () => { await store.api.updateReviewItem(goal.value.id, item.id, { status: 'cleared', uncertain: false }); await loadReviewItems({ force: true }) }, '更新待复习题失败')
  }

  async function askReviewItem(item) {
    if (!item?.question?.q) return
    const nodeTitle = nodes.value.find(node => node.id === item.node_id)?.title
    const options = item.question.type === 'single' && Array.isArray(item.question.options) ? `\n选项：${item.question.options.join(' / ')}` : ''
    const prompt = `请带我复习这道薄弱题${nodeTitle ? `（知识点：${nodeTitle}）` : ''}，先引导我思考，再帮我确认理解：\n题目：${item.question.q}${options}`
    await prepareTutorDraft(prompt)
  }

  async function jumpToReviewNode(nodeId) {
    const target = nodes.value.find(node => node.id === nodeId)
    if (!target) return
    if (await selectNode(target, true)) contentTab.value = 'lecture'
  }

  onBeforeUnmount(() => {
    disposed = true
    ++reviewRevision
  })

  return {
    reviewItems, selectedReviewNodes, reviewScopeText, reviewItemsBusy, reviewItemsError, reviewScopeDirty,
    loadReviewItems, confirmReviewScope, clearReviewItem, askReviewItem, jumpToReviewNode,
  }
}
