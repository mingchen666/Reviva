import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

export function useLearningTaskElapsed(active) {
  const seconds = ref(0)
  let timer, startedAt, stopWatching
  function stop() {
    clearInterval(timer)
    timer = undefined
  }
  onMounted(() => {
    stopWatching = watch(active, running => {
      stop()
      seconds.value = 0
      if (!running) return
      startedAt = Date.now()
      timer = setInterval(() => { seconds.value = Math.max(0, Math.floor((Date.now() - startedAt) / 1000)) }, 1000)
    }, { immediate: true, flush: 'sync' })
  })
  onBeforeUnmount(() => { stopWatching?.(); stop() })
  const label = computed(() => seconds.value < 60
    ? `已等待 ${seconds.value} 秒`
    : `已等待 ${Math.floor(seconds.value / 60)} 分 ${seconds.value % 60} 秒`)
  return { seconds, label, slow: computed(() => seconds.value >= 15) }
}
