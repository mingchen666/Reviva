<script setup>
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useLearningSpaceStore } from '@/stores/learningSpace'
import LearningGoalLoading from './components/LearningGoalLoading.vue'
import './styles/learning-space.css'
import './styles/learning-goals.css'

const props = defineProps({ goalId: { type: String, required: true } })
const route = useRoute()
const app = useAppStore()
const store = useLearningSpaceStore()
const example = computed(() => route.query.example === '1')
const goal = computed(() => store.goals.find(item => item.id === props.goalId))
const state = ref('loading')
const detailLoading = ref(false)
const error = ref('')
const retry = ref(0)
const heading = ref(null)
const readerReturnState = shallowRef(null)
function rememberReader(state) { readerReturnState.value = state }

watch([() => props.goalId, example, () => store.sessionId, retry], async ([id, isExample], _, onCleanup) => {
  let cancelled = false
  onCleanup(() => { cancelled = true })
  readerReturnState.value = null
  state.value = 'loading'
  detailLoading.value = false
  error.value = ''
  if (isExample !== store.isDemo) {
    state.value = 'missing'
    error.value = isExample ? '此链接来自已经退出的示例。' : '请回到目标列表并退出示例，然后再打开此目标。'
  } else {
    if (route.name === 'LearningGoalDetail' && goal.value) {
      state.value = 'ready'
      detailLoading.value = true
    }
    try {
      await store.select(id, { remember: false })
      if (!cancelled) state.value = 'ready'
    } catch (cause) {
      if (cancelled) return
      state.value = /目标不存在/.test(cause.message) ? 'missing' : 'error'
      if (state.value === 'error') error.value = cause.message || '请重试。'
    } finally {
      if (!cancelled) detailLoading.value = false
    }
  }
  if (!cancelled && state.value !== 'ready') {
    await nextTick()
    heading.value?.focus()
  }
}, { immediate: true })
</script>

<template>
  <div class="learning-goal-route-shell" :class="app.themeClass">
    <div v-if="state === 'ready' && goal" key="ready" class="learning-goal-route-ready">
      <RouterView v-slot="{ Component }">
        <component :is="Component" :key="`${store.sessionId}:${goalId}`" :goal="goal"
          v-bind="route.name === 'LearningGoalDetail'
            ? { goalLoading: detailLoading, returnState: readerReturnState, onRememberReader: rememberReader }
            : {}" />
      </RouterView>
    </div>
    <LearningGoalLoading v-else-if="state === 'loading'" key="loading" :goal="goal" :class="app.themeClass" />
    <main v-else key="status" class="learning-space learning-goal-page learning-goal-route-status" :class="app.themeClass">
      <RouterLink class="learning-page-button learning-page-button-quiet" data-learning-all-goals :to="{ name: 'LearningSpace', query: { view: 'goals' } }">
        <i class="ri-arrow-left-line" aria-hidden="true" />所有目标
      </RouterLink>
      <section class="learning-goal-empty">
        <i class="ri-book-open-line" aria-hidden="true" />
        <h1 ref="heading" tabindex="-1">{{ state === 'error' ? '暂时无法打开学习目标' : '找不到这个学习目标' }}</h1>
        <p>{{ error || '目标可能已删除，或属于其他工作区。' }}</p>
        <button v-if="state === 'error'" class="learning-page-button learning-page-button-primary" type="button" @click="retry++">重试</button>
      </section>
    </main>
  </div>
</template>

<style scoped>
.learning-goal-route-shell { display: grid; height: 100%; min-width: 0; min-height: 0; overflow: hidden; }
.learning-goal-route-shell > * { grid-area: 1 / 1; min-width: 0; min-height: 0; }
.learning-goal-route-ready { height: 100%; animation: learning-goal-reveal 220ms cubic-bezier(.22, 1, .36, 1); }
@keyframes learning-goal-reveal { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } }
@media (prefers-reduced-motion: reduce) { .learning-goal-route-ready { animation: none; } }
</style>
