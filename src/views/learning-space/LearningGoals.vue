<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, RouterLink, useRoute, useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useLearningSpaceStore } from '@/stores/learningSpace'
import { useMessage } from '@/components/MsMessage/useMessage'
import LearningGoalSetupDialog from './components/LearningGoalSetupDialog.vue'
import LearningGoalStarter from './components/LearningGoalStarter.vue'
import LearningSelect from './components/LearningSelect.vue'
import { goalLocation, goalStatuses } from './utils/goalNavigation'
import { useGoalSources } from './hooks/useGoalSources'
import './styles/learning-space.css'
import './styles/learning-goals.css'

const app = useAppStore()
const store = useLearningSpaceStore()
const router = useRouter()
const route = useRoute()
const catalogMode = computed(() => route.query.view === 'goals')
const catalogLocation = status => ({ name: 'LearningSpace', query: { view: 'goals', ...(status ? { status } : {}) } })
const message = useMessage()
const filters = computed(() => store.goalFilters)
const statuses = [{ value: 'all', label: '全部' }, { value: 'unfinished', label: '未完成' }, ...goalStatuses]
const statusLabels = Object.fromEntries(goalStatuses.map(({ value, label }) => [value, label]))
const listHeading = ref(null)
const catalogScroll = ref(null)
const setupDialog = ref(null)
const showCreate = ref(false)
const starterName = ref('')
const initialName = ref('')
const saving = ref(false)
const switching = ref(false)
const statusSavingId = ref('')
const error = ref('')
const agents = ref([])
const starterDisabled = computed(() => store.loading || !!store.error || switching.value || !!statusSavingId.value || showCreate.value)
let disposed = false
let statusRevision = 0
let goalDetailPreload = null
const { sourceOptions, sourcesBusy, sourcesError, refreshSources, loadKnowledgeBases, importingSources, canImportDocuments, importDocuments, canReadChapters, loadChapters } = useGoalSources(store, showCreate)

const goals = computed(() => store.goals.map(goal => {
  const total = goal.nodes?.length || 0
  const completed = goal.nodes?.filter(node => node.status === 'completed').length || 0
  return { ...goal, status: statusLabels[goal.status] ? goal.status : 'active', total, completed, progress: total ? completed / total * 100 : 0 }
}))
const counts = computed(() => {
  const result = { all: goals.value.length, unfinished: 0, active: 0, paused: 0, completed: 0 }
  for (const goal of goals.value) result[goal.status]++
  result.unfinished = result.active + result.paused
  return result
})
const availableGoals = computed(() => {
  const term = filters.value.search.trim().toLocaleLowerCase()
  return goals.value.filter(goal => (filters.value.status === 'all' || goal.status === filters.value.status || (filters.value.status === 'unfinished' && goal.status !== 'completed'))
    && (!term || [goal.name, goal.description].some(text => text?.toLocaleLowerCase().includes(term))))
})
const recent = computed(() => {
  const readingState = store.getViewState()
  const unfinished = goals.value.filter(item => item.status !== 'completed')
  const remembered = readingState.lastGoalId()
  const goal = unfinished.find(item => item.id === remembered)
    || unfinished.find(item => item.status === 'active') || unfinished[0]
  if (!goal) return null
  const { nodeId } = readingState.goalView(goal)
  const node = goal.nodes?.find(node => node.id === nodeId)
  return { goal, chapter: node?.title, remembered: goal.id === remembered }
})

function setStatus(status) {
  filters.value.status = status
  if (route.query.status) router.replace(catalogLocation(status))
}
function clearFilters() { filters.value.search = ''; setStatus('all') }
function preloadGoalDetail() {
  if (!goalDetailPreload) {
    goalDetailPreload = Promise.all([
      import('./LearningGoalRoute.vue'),
      import('./index.vue'),
    ]).catch(() => { goalDetailPreload = null })
  }
  return goalDetailPreload
}
watch(() => route.query.status, status => {
  if (catalogMode.value && statuses.some(item => item.value === status)) filters.value.status = status
}, { immediate: true })
watch(catalogMode, async () => { await nextTick(); listHeading.value?.focus({ preventScroll: true }) })

async function load() {
  await store.load()
  if (!disposed && !showCreate.value) await store.autoEnterDemo(import.meta.env?.DEV === true)
}

async function toggleExample() {
  if (switching.value || store.loading || showCreate.value || statusSavingId.value) return
  switching.value = true
  try {
    if (store.isDemo) {
      store.exitDemo()
      await store.load()
    } else {
      await store.enterDemo()
    }
  } finally {
    switching.value = false
    if (!disposed) { await nextTick(); listHeading.value?.focus({ preventScroll: true }) }
  }
}

async function openCreate(name = '') {
  if (showCreate.value || switching.value || statusSavingId.value) return
  const session = store.sessionId
  error.value = ''
  agents.value = []
  initialName.value = name
  showCreate.value = true
  try {
    const options = await store.api.listAgents()
    if (!disposed && session === store.sessionId) agents.value = options
  } catch {
    if (!disposed && session === store.sessionId) message.error('导师列表加载失败，请重新打开新建目标。')
  }
}

function startGoal() {
  if (starterDisabled.value || !starterName.value.trim()) return
  openCreate(starterName.value.replace(/\s*\n\s*/g, ' ').trim())
}

async function createGoal(payload) {
  if (saving.value || importingSources.value) return
  saving.value = true
  error.value = ''
  let goal
  try {
    goal = await store.createGoal(payload)
    showCreate.value = false
    starterName.value = ''
  } catch (cause) {
    error.value = cause.message || '请重试保存。'
  } finally {
    saving.value = false
  }
  if (goal) await router.push(goalLocation(goal.id, store.isDemo))
}

async function changeGoalStatus(goal, status) {
  if (statusSavingId.value || saving.value || switching.value || store.loading || status === goal.status || !statusLabels[status]) return
  const revision = ++statusRevision
  const session = store.sessionId
  const triggerId = `learning-goal-status-${goal.id}`
  const restoreFocus = document.activeElement?.id === triggerId
  statusSavingId.value = goal.id
  const isCurrent = () => !disposed && revision === statusRevision && session === store.sessionId
  try {
    await store.updateGoal(goal.id, { status })
    if (isCurrent()) message.success(`已将「${goal.name}」设为${statusLabels[status]}`)
  } catch (cause) {
    if (isCurrent()) message.error(`状态修改失败：${cause.message || '请重试。'}`)
  } finally {
    if (isCurrent()) {
      statusSavingId.value = ''
      await nextTick()
      if (isCurrent() && restoreFocus && document.activeElement === document.body) {
        const target = document.getElementById(triggerId)
          || document.querySelector('.learning-catalog-filters [aria-pressed="true"]')
          || listHeading.value
        target?.focus({ preventScroll: true })
      }
    }
  }
}
watch(() => store.sessionId, () => { ++statusRevision; statusSavingId.value = ''; starterName.value = '' })
watch(() => [filters.value.search, filters.value.status, store.sessionId], () => {
  if (catalogScroll.value) catalogScroll.value.scrollTop = 0
}, { flush: 'post' })

onMounted(() => {
  listHeading.value?.focus({ preventScroll: true })
  load()
})
onBeforeUnmount(() => { disposed = true })
function canNavigate() {
  if (saving.value || switching.value || importingSources.value || statusSavingId.value) return false
  if (showCreate.value) return setupDialog.value?.canLeave()
  return true
}
onBeforeRouteLeave(canNavigate)
onBeforeRouteUpdate(canNavigate)
</script>

<template>
  <main class="learning-space learning-goal-page" :class="app.themeClass" :style="{ colorScheme: app.isDark ? 'dark' : 'light' }">
    <div class="learning-goal-home-layout" :class="{ 'learning-goal-home-layout--home': !catalogMode }">
      <div class="learning-goal-page-width learning-goal-page-width--catalog" :class="{ 'learning-goal-page-width--home': !catalogMode }">
        <header class="learning-catalog-header" :class="{ 'learning-catalog-header--home': !catalogMode }">
          <div class="learning-catalog-heading">
            <RouterLink v-if="catalogMode" :to="{ name: 'LearningSpace' }" class="learning-page-button learning-page-button-quiet learning-home-back" data-learning-home aria-label="返回学习空间首页" title="返回学习空间首页"><i class="ri-arrow-left-line" aria-hidden="true" /></RouterLink>
            <h1 ref="listHeading" class="learning-catalog-title" tabindex="-1">{{ catalogMode ? '我的目标' : '学习空间' }}</h1>
            <span v-if="catalogMode && !store.loading && !store.error" class="learning-catalog-count">{{ goals.length }} 个目标</span>
          </div>
          <div class="learning-page-actions">
            <button v-if="!store.isDemo" type="button" class="learning-page-button learning-page-button-quiet" :disabled="store.loading || switching || !!statusSavingId" @click="toggleExample">
              <i class="ri-play-circle-line" aria-hidden="true" />查看示例
            </button>
            <RouterLink v-if="!catalogMode" :to="catalogLocation('all')" class="learning-page-button" data-learning-my-goals>
              <i class="ri-folder-3-line" aria-hidden="true" />全部学习目标<span v-if="!store.loading && !store.error" class="learning-home-goal-count">{{ goals.length }}</span>
            </RouterLink>
            <button v-else type="button" class="learning-page-button" :disabled="store.loading || switching || !!statusSavingId" @click="openCreate()">
              <i class="ri-add-line" aria-hidden="true" />新建目标
            </button>
          </div>
        </header>

        <div v-if="store.isDemo" class="learning-example-bar" aria-label="示例模式">
          <span><i class="ri-flask-line" aria-hidden="true" /><strong>示例模式</strong> · 修改仅本次有效</span>
          <button type="button" class="learning-page-button learning-page-button-quiet" :disabled="store.loading || switching || !!statusSavingId" @click="toggleExample">退出示例</button>
        </div>

        <section v-if="store.loading" class="learning-goal-empty" role="status">
          <i class="ri-loader-4-line animate-spin" aria-hidden="true" /><p>正在加载学习目标…</p>
        </section>
        <section v-else-if="store.error" class="learning-goal-empty">
          <i class="ri-error-warning-line" aria-hidden="true" />
          <h2>暂时无法读取学习目标</h2>
          <p role="alert">{{ store.error }}</p>
          <button type="button" class="learning-page-button" @click="load">重新加载</button>
        </section>
        <template v-else>
          <section v-if="!catalogMode" class="learning-home-stage" aria-label="开始学习">
            <div class="learning-home-content">
              <LearningGoalStarter v-model="starterName" :disabled="starterDisabled" @submit="startGoal" />
              <section v-if="recent" class="learning-resume" aria-labelledby="learning-resume-label">
                <div class="learning-resume-head">
                  <h2 id="learning-resume-label">继续学习</h2>
                  <div class="learning-resume-links">
                    <RouterLink v-if="counts.unfinished > 1" :to="catalogLocation('unfinished')" class="learning-resume-others" data-learning-unfinished>其他未完成<span>{{ counts.unfinished - 1 }}</span></RouterLink>
                    <RouterLink :to="catalogLocation('all')" class="learning-resume-others" data-learning-all-targets>查看全部<i class="ri-arrow-right-s-line" aria-hidden="true" /></RouterLink>
                  </div>
                </div>
                <div class="learning-resume-row">
                  <div class="learning-resume-copy">
                    <p class="learning-resume-title" :title="recent.goal.name">{{ recent.goal.name }}</p>
                    <p v-if="recent.chapter" class="learning-resume-chapter">{{ recent.remembered ? '上次学到' : '从这里开始' }} <strong>{{ recent.chapter }}</strong></p>
                    <p v-else class="learning-resume-chapter">继续规划学习路径</p>
                    <div v-if="recent.goal.total" class="learning-resume-progress">
                      <progress class="learning-catalog-meter" :value="recent.goal.completed" :max="recent.goal.total" aria-label="当前学习目标的知识点完成进度" />
                      <span>{{ recent.goal.completed }} / {{ recent.goal.total }} 个知识点</span>
                    </div>
                  </div>
                  <RouterLink class="learning-page-button learning-page-button-quiet" data-resume-goal :to="goalLocation(recent.goal.id, store.isDemo)" @pointerenter="preloadGoalDetail" @focus="preloadGoalDetail">
                    {{ recent.chapter ? '继续' : '去规划' }}<i class="ri-arrow-right-line" aria-hidden="true" />
                  </RouterLink>
                </div>
              </section>
            </div>
          </section>
          <template v-else>
          <div v-if="goals.length" ref="catalogScroll" class="learning-catalog-results" role="region" aria-label="学习目标列表区域" tabindex="0">
          <div v-if="goals.length" class="learning-catalog-toolbar">
            <div class="learning-catalog-filters" role="group" aria-label="按目标状态筛选">
              <button v-for="status in statuses" :key="status.value" type="button" :aria-pressed="filters.status === status.value" @click="setStatus(status.value)">
                {{ status.label }} <span>{{ counts[status.value] }}</span>
              </button>
            </div>
            <div class="learning-catalog-search">
              <i class="ri-search-line" aria-hidden="true" />
              <input id="learning-goal-search" v-model="filters.search" type="search" aria-label="搜索目标名称或学习成果" placeholder="搜索目标">
            </div>
          </div>

          <div v-if="availableGoals.length" class="learning-catalog-table">
          <div class="learning-catalog-columns" aria-hidden="true"><span>学习目标</span><span>状态</span><span>知识点进度</span><span class="learning-catalog-actions-label">操作</span></div>
          <ul class="learning-catalog-list" aria-label="学习目标列表">
            <li v-for="goal in availableGoals" :key="goal.id" class="learning-catalog-row" :data-goal-status="goal.status">
              <RouterLink class="learning-catalog-open" :data-learning-goal="goal.id" :to="goalLocation(goal.id, store.isDemo)" :aria-label="`打开学习目标：${goal.name}`" @pointerenter="preloadGoalDetail" @focus="preloadGoalDetail">
                <span class="learning-catalog-copy">
                  <span class="learning-catalog-title-row">
                    <strong :title="goal.name">{{ goal.name }}</strong>
                    <span v-if="goal.learning_mode === 'review'" class="learning-catalog-mode-badge">复习</span>
                  </span>
                  <span v-if="goal.description" :title="goal.description">{{ goal.description }}</span>
                </span>
              </RouterLink>
              <div class="learning-catalog-status" :data-status="goal.status" :aria-busy="statusSavingId === goal.id">
                <i v-if="statusSavingId === goal.id" class="learning-catalog-status-saving ri-loader-4-line animate-spin" aria-hidden="true" />
                <LearningSelect :id="`learning-goal-status-${goal.id}`" :model-value="goal.status" :options="goalStatuses" :label="`设置「${goal.name}」的状态`" :disabled="!!statusSavingId || saving || switching || store.loading" @update:model-value="changeGoalStatus(goal, $event)" />
                <span v-if="statusSavingId === goal.id" class="sr-only" role="status">正在保存状态…</span>
              </div>
              <span class="learning-catalog-progress">
                <span class="learning-catalog-progress-copy"><span>{{ goal.total ? goal.completed + ' / ' + goal.total + ' 知识点' : '尚未规划路径' }}</span><span v-if="goal.total" class="learning-catalog-progress-value">{{ Math.round(goal.progress) }}%</span></span>
                <progress v-if="goal.total" class="learning-catalog-meter" :value="goal.completed" :max="goal.total" :aria-label="`${goal.name}的知识点完成进度`" />
              </span>
              <RouterLink class="learning-catalog-settings-link" :to="goalLocation(goal.id, store.isDemo, 'LearningGoalSettings')" :aria-label="`设置学习目标：${goal.name}`" title="目标设置">
                <i class="ri-settings-3-line" aria-hidden="true" />
              </RouterLink>
              <i class="ri-arrow-right-s-line learning-catalog-chevron" aria-hidden="true" />
            </li>
          </ul>
          </div>
          <section v-else-if="goals.length" class="learning-goal-empty learning-catalog-no-results" aria-live="polite">
            <h2>没有符合条件的目标</h2>
            <button type="button" class="learning-page-button learning-page-button-quiet" @click="clearFilters">清除筛选</button>
          </section>
          </div>
          <section v-else class="learning-goal-empty">
            <h2>还没有学习目标</h2>
            <p>从一个问题或感兴趣的方向开始。</p>
            <RouterLink :to="{ name: 'LearningSpace' }" class="learning-page-button">开始学习<i class="ri-arrow-right-line" aria-hidden="true" /></RouterLink>
          </section>
          </template>
        </template>
      </div>
    </div>
    <LearningGoalSetupDialog
      ref="setupDialog"
      :show="showCreate"
      :initial-name="initialName"
      :agents="agents"
      :sources="sourceOptions"
      :sources-busy="sourcesBusy"
      :sources-error="sourcesError"
      :load-knowledge-bases="loadKnowledgeBases"
      :load-chapters="canReadChapters ? loadChapters : null"
      :import-documents="canImportDocuments ? importDocuments : null"
      :importing-sources="importingSources"
      :busy="saving"
      :error="error"
      @refresh-sources="refreshSources"
      @update:show="showCreate = $event"
      @submit="createGoal"
    />
  </main>
</template>
