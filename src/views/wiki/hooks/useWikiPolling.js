import { onBeforeUnmount } from 'vue'

export function useWikiPolling({ wikiStore, selectedAgent }) {
  let pollTimer = null
  let polling = false
  let pollGraceTicks = 0
  let disposed = false

  function hasActiveOcrWork() {
    return wikiStore.ocrJobs.some(job => ['pending', 'running'].includes(job.status)) ||
      wikiStore.sources.some(source => ['ocr_queued', 'ocr_running'].includes(source.parser_status))
  }

  function hasActiveWikiWork() {
    return hasActiveOcrWork() ||
      wikiStore.jobs.some(job => ['pending', 'running'].includes(job.status)) ||
      wikiStore.sources.some(source => ['extracting', 'changed'].includes(source.status) || ['pending', 'running'].includes(source.parser_status)) ||
      selectedAgent.value?.status === 'running'
  }

  function armWikiPoller(ticks = 3) {
    pollGraceTicks = Math.max(pollGraceTicks, Math.max(Number(ticks) || 0, 0))
  }

  function startWikiPoller() {
    if (disposed || pollTimer) return
    pollTimer = setInterval(async () => {
      if (disposed || !wikiStore.currentWikiId || polling || (!hasActiveWikiWork() && pollGraceTicks <= 0)) return
      polling = true
      try {
        await wikiStore.openWiki(wikiStore.currentWikiId)
        if (hasActiveWikiWork()) pollGraceTicks = Math.max(pollGraceTicks, 2)
        else if (pollGraceTicks > 0) pollGraceTicks -= 1
      } finally {
        polling = false
      }
    }, 4500)
  }

  onBeforeUnmount(() => { disposed = true; if (pollTimer) clearInterval(pollTimer) })

  return {
    armWikiPoller, startWikiPoller,
  }
}
