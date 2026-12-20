import { t } from '@/i18n'
import { ref, watch } from 'vue'

export function useWikiReview({ wikiStore, msg, selectedWiki, selectedAgent, readerMode, showInspectorDrawer, reviewInspectorTab, revision }) {
  const lintingWiki = ref(false)
  const auditingWiki = ref(false)
  const maintainingWiki = ref(false)
  const loadingProposals = ref(false)
  const reviewBusy = ref(false)
  const evaluatingWiki = ref(false)
  const selectedProposal = ref(null)
  const reviewActionError = ref('')
  let proposalSelectionRequest = 0

  async function openCheckedPage(pagePath) {
    const version = revision.value
    if (!wikiStore.pages.some(page => page.path === pagePath)) {
      msg.error(t('knowledge.wiki.hooks.use-wiki-review.this-page-is-no-longer-in-the-current-wiki-refresh-and'))
      return
    }
    try {
      const page = await wikiStore.readPage(pagePath)
      if (version === revision.value && page) {
        readerMode.value = 'page'
        showInspectorDrawer.value = false
      }
    } catch (err) {
      if (version === revision.value) msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-review.could-not-open-the-affected-page'))
    }
  }

  async function runWikiLint() {
    if (lintingWiki.value) return
    const version = revision.value
    lintingWiki.value = true
    try {
      const report = await wikiStore.runLint()
      if (version !== revision.value) return
      const errors = report?.summary?.error || 0
      const warnings = report?.summary?.warning || 0
      msg.success(errors || warnings ? t('knowledge.wiki.hooks.use-wiki-review.check-complete-value-errors-value-warnings', { value1: (errors), value2: (warnings) }) : t('knowledge.wiki.hooks.use-wiki-review.wiki-structure-check-passed'))
    } catch (err) {
      if (version !== revision.value) return
      msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-review.wiki-structure-check-failed'))
    } finally {
      if (version === revision.value) lintingWiki.value = false
    }
  }

  async function runSemanticAudit() {
    if (auditingWiki.value) return
    const version = revision.value
    auditingWiki.value = true
    try {
      await wikiStore.runSemanticAudit()
      if (version !== revision.value) return
      msg.success(t('knowledge.wiki.hooks.use-wiki-review.ai-semantic-review-report-generated'))
    } catch (err) {
      if (version !== revision.value) return
      msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-review.ai-semantic-review-failed'))
    } finally {
      if (version === revision.value) auditingWiki.value = false
    }
  }

  async function runWikiMaintenance() {
    if (maintainingWiki.value || selectedAgent.value?.status === 'running') return
    const version = revision.value
    maintainingWiki.value = true
    try {
      const result = await wikiStore.draftWithAgent({})
      if (version !== revision.value) return
      msg.success(t('knowledge.wiki.hooks.use-wiki-review.wikiagent-maintenance-complete-created-or-updated-valu', { value1: (result?.maintenance?.generated_page_count || 0) }))
    } catch (err) {
      if (version !== revision.value) return
      msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-review.wikiagent-maintenance-failed'))
    } finally {
      if (version === revision.value) maintainingWiki.value = false
    }
  }

  async function loadReviewQueue() {
    if (!wikiStore.currentWikiId || loadingProposals.value) return
    const version = revision.value
    loadingProposals.value = true
    reviewActionError.value = ''
    try {
      await wikiStore.listProposals('pending_review,confirmed')
      if (version !== revision.value) return
      if (selectedProposal.value && !wikiStore.proposals.some(item => item.proposal_id === selectedProposal.value.proposal_id)) {
        selectedProposal.value = null
      }
    } catch (err) {
      if (version !== revision.value) return
      reviewActionError.value = err.message || t('knowledge.wiki.hooks.use-wiki-review.could-not-load-the-proposal-review-queue')
      msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-review.could-not-load-the-proposal-review-queue'))
    } finally {
      if (version === revision.value) loadingProposals.value = false
    }
  }

  function openReviewQueue() {
    if (!selectedWiki.value) return
    showInspectorDrawer.value = true
    reviewInspectorTab.value = 'review'
    void loadReviewQueue()
  }

  function openWikiStatus() {
    reviewInspectorTab.value = 'status'
    showInspectorDrawer.value = true
  }

  async function selectProposal(proposal) {
    if (!proposal?.proposal_id) return
    const version = revision.value
    const request = ++proposalSelectionRequest
    reviewActionError.value = ''
    try {
      const detail = await wikiStore.getProposal(proposal.proposal_id)
      if (version !== revision.value || request !== proposalSelectionRequest) return
      selectedProposal.value = detail
    } catch (err) {
      if (version !== revision.value || request !== proposalSelectionRequest) return
      reviewActionError.value = err.message || t('knowledge.wiki.hooks.use-wiki-review.could-not-load-proposal-details')
      msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-review.could-not-load-proposal-details'))
    }
  }

  async function reviewProposalAction(proposal, status) {
    if (!proposal?.proposal_id || reviewBusy.value) return
    if (proposal.wiki_id && proposal.wiki_id !== wikiStore.currentWikiId) return
    const version = revision.value
    reviewBusy.value = true
    reviewActionError.value = ''
    try {
      const reviewed = await wikiStore.reviewProposal(proposal.proposal_id, status)
      if (version !== revision.value) return
      selectedProposal.value = reviewed
      if (status === 'rejected') {
        selectedProposal.value = null
        await loadReviewQueue()
      }
      if (version !== revision.value) return
      msg.success(status === 'confirmed' ? t('knowledge.wiki.hooks.use-wiki-review.proposal-confirmed-you-can-apply-it') : t('knowledge.wiki.hooks.use-wiki-review.proposal-rejected'))
    } catch (err) {
      if (version !== revision.value) return
      reviewActionError.value = err.message || t('knowledge.wiki.hooks.use-wiki-review.could-not-update-proposal-status')
      msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-review.could-not-update-proposal-status'))
    } finally {
      if (version === revision.value) reviewBusy.value = false
    }
  }

  async function applyProposalAction(proposal) {
    if (!proposal?.proposal_id || reviewBusy.value) return
    if (proposal.wiki_id && proposal.wiki_id !== wikiStore.currentWikiId) return
    const version = revision.value
    reviewBusy.value = true
    reviewActionError.value = ''
    try {
      await wikiStore.applyProposal(proposal.proposal_id)
      if (version !== revision.value) return
      selectedProposal.value = null
      await loadReviewQueue()
      if (version !== revision.value) return
      msg.success(t('knowledge.wiki.hooks.use-wiki-review.proposal-applied'))
    } catch (err) {
      if (version !== revision.value) return
      reviewActionError.value = err.message || t('knowledge.wiki.hooks.use-wiki-review.could-not-apply-proposal')
      msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-review.could-not-apply-proposal'))
    } finally {
      if (version === revision.value) reviewBusy.value = false
    }
  }

  async function runWikiEvaluation() {
    if (evaluatingWiki.value) return
    const version = revision.value
    evaluatingWiki.value = true
    try {
      await wikiStore.runEvaluation({ reason: 'manual' })
      if (version !== revision.value) return
      await wikiStore.getEvaluation()
      if (version !== revision.value) return
      msg.success(t('knowledge.wiki.hooks.use-wiki-review.wiki-retrieval-evaluation-complete'))
    } catch (err) {
      if (version !== revision.value) return
      msg.error(err.message || t('knowledge.wiki.hooks.use-wiki-review.wiki-retrieval-evaluation-failed'))
    } finally {
      if (version === revision.value) evaluatingWiki.value = false
    }
  }

  function changeInspectorTab(tab) {
    reviewInspectorTab.value = tab
    if (tab === 'review') void loadReviewQueue()
  }

  watch(() => wikiStore.currentWikiId, () => {
    proposalSelectionRequest += 1
    selectedProposal.value = null
    reviewActionError.value = ''
    loadingProposals.value = false
    reviewBusy.value = false
    maintainingWiki.value = false
    lintingWiki.value = false
    auditingWiki.value = false
    evaluatingWiki.value = false
  }, { flush: 'sync' })

  return {
    lintingWiki, auditingWiki, maintainingWiki, loadingProposals, reviewBusy, evaluatingWiki, selectedProposal, reviewActionError,
    openCheckedPage, runWikiLint, runSemanticAudit, runWikiMaintenance, loadReviewQueue, openReviewQueue, openWikiStatus,
    selectProposal, reviewProposalAction, applyProposalAction, runWikiEvaluation, changeInspectorTab,
  }
}
