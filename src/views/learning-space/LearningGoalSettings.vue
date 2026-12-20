<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, RouterLink, useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useLearningSpaceStore } from '@/stores/learningSpace'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import { sourceRef } from '@/utils/learningSourceRefs.js'
import LearningSelect from './components/LearningSelect.vue'
import LearningSourcePicker from './components/LearningSourcePicker.vue'
import { goalLocation, goalStatuses } from './utils/goalNavigation'
import { teachingModes } from './utils/teachingModes'
import { useGoalSources } from './hooks/useGoalSources'
import './styles/learning-goals.css'

const { goal } = defineProps({ goal: { type: Object, required: true } })
const app = useAppStore()
const store = useLearningSpaceStore()
const router = useRouter()
const message = useMessage()
const messageBox = useMessageBox()
const readerRoute = computed(() => goalLocation(goal.id, store.isDemo))
const sections = [
  { id: 'basics', label: '基本信息', icon: 'ri-file-list-3-line' },
  { id: 'sources', label: '关联资料', icon: 'ri-folder-3-line' },
  { id: 'tutor', label: '导师默认设置', icon: 'ri-sparkling-line' },
]
const purposeLabel = computed(() => goal.learning_mode === 'review' ? '复习模式' : '学习模式')
const webPolicies = [
  { value: 'on_demand', label: '资料优先，按需联网' },
  { value: 'sources_only', label: '仅关联资料' },
]
const section = ref('basics')
const sectionLabel = computed(() => sections.find(item => item.id === section.value).label)
const heading = ref(null)
const nameInput = ref(null)
const operation = ref('')
const error = ref('')
const nameInvalid = ref(false)
const agents = ref([])
const agentsBusy = ref(false)
const agentsError = ref('')
const { sourceOptions, sourcesBusy, sourcesError, refreshSources, loadKnowledgeBases, importingSources, canImportDocuments, importDocuments, canReadChapters, loadChapters } =
  useGoalSources(store, () => section.value === 'sources')

function goalFields(item) {
  return {
    name: item.name,
    status: item.status || 'active',
    description: item.description || '',
    prior_knowledge: item.prior_knowledge || '',
    web_search_policy: item.web_search_policy || (item.learning_mode === 'review' ? 'sources_only' : 'on_demand'),
    default_agent_id: item.default_agent_id || '',
    teaching_mode: item.teaching_mode || 'balanced',
  }
}

const draft = ref(goalFields(goal))
const selectedSources = ref((goal.sources || []).map(sourceRef))
const selectingChapters = ref(false)
const initial = ref({ ...draft.value, sources: selectedSources.value.map(sourceRef) })
const changes = computed(() => {
  const fields = { ...draft.value, name: draft.value.name.trim() }
  const patch = Object.fromEntries(Object.entries(fields).filter(([key, value]) => value !== initial.value[key]))
  const sources = selectedSources.value.map(sourceRef)
  if (JSON.stringify(sources) !== JSON.stringify(initial.value.sources)) patch.sources = sources
  return patch
})
const dirty = computed(() => Object.keys(changes.value).length > 0)
const agentOptions = computed(() => [
  ...agents.value.map(agent => ({ value: agent.id, label: agent.name, searchText: agent.description || '' })),
  ...(draft.value.default_agent_id && !agents.value.some(agent => agent.id === draft.value.default_agent_id)
    ? [{ value: draft.value.default_agent_id, label: agentsBusy.value ? '正在读取导师…' : '原导师不可用', disabled: true }] : []),
])

async function loadAgents() {
  if (agentsBusy.value) return
  agentsBusy.value = true
  agentsError.value = ''
  try {
    agents.value = await store.api.listAgents()
  } catch (cause) {
    agentsError.value = cause.message || '暂时无法读取导师列表。'
  } finally {
    agentsBusy.value = false
  }
}

function selectSection(id) {
  if (importingSources.value) return
  section.value = id
  if (id === 'tutor' && !agents.value.length && !agentsError.value) loadAgents()
}

function canLeave() {
  if (operation.value || importingSources.value) return false
  if (!dirty.value || !store.goals.some(item => item.id === goal.id)) return true
  return messageBox.confirm({
    title: '还有内容没有保存',
    message: '要放弃对这个目标设置的改动吗？',
    confirmText: '放弃改动',
    cancelText: '继续编辑',
    variant: 'warning',
  })
}

function returnToReader() {
  if (router.options.history.state?.back === router.resolve(readerRoute.value).fullPath) router.back()
  else return router.replace(readerRoute.value)
}

async function save() {
  if (operation.value || importingSources.value || selectingChapters.value) return
  if (!draft.value.name.trim()) {
    section.value = 'basics'
    nameInvalid.value = true
    await nextTick()
    nameInput.value?.focus()
    return
  }
  if (!dirty.value) return
  operation.value = 'save'
  error.value = ''
  try {
    const saved = await store.updateGoal(goal.id, changes.value)
    draft.value = goalFields(saved)
    selectedSources.value = (saved.sources || []).map(sourceRef)
    initial.value = { ...draft.value, sources: selectedSources.value.map(sourceRef) }
  } catch (cause) {
    error.value = cause.message || '保存目标设置失败，请重试。'
    return
  } finally {
    operation.value = ''
  }
  message.success('目标设置已保存')
  await returnToReader()
}

async function removeGoal() {
  if (operation.value || importingSources.value) return
  operation.value = 'delete'
  error.value = ''
  const id = goal.id
  const nodes = goal.nodes || []
  try {
    const [noteLists, attemptLists] = await Promise.all([
      Promise.all(nodes.map(node => store.api.listNotes(id, node.id))),
      Promise.all(nodes.map(node => store.api.listAttempts(id, node.id))),
    ])
    const noteCount = noteLists.reduce((sum, list) => sum + list.length, 0)
    const attemptCount = attemptLists.reduce((sum, list) => sum + list.length, 0)
    const confirmed = await messageBox.confirm({
      title: '删除「' + goal.name + '」？',
      message: '将删除 ' + nodes.length + ' 个知识点及讲义、' + noteCount + ' 条笔记关联、' + attemptCount + ' 条测验记录、' + (goal.evidence?.length || 0) + ' 条学习记录，以及此目标的导师会话。已存入笔记中心的文件会保留。目标内的旧笔记将一并删除。',
      confirmText: '删除整个目标',
      cancelText: '保留目标',
      variant: 'danger',
    })
    if (!confirmed) return
    await store.deleteGoal(id)
  } catch (cause) {
    error.value = cause.message || '删除目标失败，请重试。'
    return
  } finally {
    operation.value = ''
  }
  message.success('学习目标已删除')
  await router.replace({ name: 'LearningSpace', query: { view: 'goals' } })
}

onBeforeRouteLeave(canLeave)
onBeforeRouteUpdate((to, from) => {
  if (to.params.goalId !== from.params.goalId || to.query.example !== from.query.example) return canLeave()
})
onMounted(() => heading.value?.focus({ preventScroll: true }))
</script>

<template>
  <main class="learning-space learning-goal-page" :class="app.themeClass" :style="{ colorScheme: app.isDark ? 'dark' : 'light' }">
    <nav class="learning-page-header learning-settings-breadcrumb" aria-label="当前位置">
      <div class="learning-location">
        <RouterLink class="learning-page-button learning-page-button-quiet" data-learning-all-goals :to="{ name: 'LearningSpace', query: { view: 'goals' } }">
          <i class="ri-arrow-left-line" aria-hidden="true" />所有目标
        </RouterLink>
        <i class="ri-arrow-right-s-line learning-location-separator" aria-hidden="true" />
        <RouterLink class="learning-goal-heading learning-goal-heading-link" :to="readerRoute" :title="`返回学习：${goal.name}`">{{ goal.name }}</RouterLink>
      </div>
      <span v-if="store.isDemo" class="learning-example-label"><i class="ri-flask-line" aria-hidden="true" />示例模式</span>
    </nav>
    <div class="learning-goal-page-scroll learning-settings-scroll">
      <div class="learning-goal-page-width learning-settings-width">
        <div class="learning-settings-layout">
          <aside class="learning-settings-sidebar">
            <h1 ref="heading" class="learning-catalog-title" tabindex="-1">目标设置</h1>
            <div class="learning-settings-nav" role="group" aria-label="设置类别">
              <button v-for="item in sections" :key="item.id" type="button" class="learning-page-button learning-page-button-quiet"
                :aria-pressed="section === item.id" :disabled="!!operation || importingSources" @click="selectSection(item.id)">
                <i :class="item.icon" aria-hidden="true" />{{ item.label }}
              </button>
            </div>
          </aside>
          <form class="learning-settings-form" aria-labelledby="learning-settings-section" novalidate @submit.prevent="save">
            <fieldset class="learning-settings-body" :disabled="!!operation" :aria-busy="!!operation">
              <h2 id="learning-settings-section">{{ sectionLabel }}</h2>
              <div v-if="section === 'basics'" class="learning-settings-fields">
                <div class="learning-settings-first-row">
                  <div class="learning-settings-field">
                    <label for="learning-settings-name">目标名称</label>
                    <input id="learning-settings-name" ref="nameInput" v-model="draft.name" class="learning-field" maxlength="160" required
                      :aria-invalid="nameInvalid && !draft.name.trim()" :aria-describedby="nameInvalid && !draft.name.trim() ? 'learning-settings-name-error' : undefined">
                    <p v-if="nameInvalid && !draft.name.trim()" id="learning-settings-name-error" class="learning-settings-error" role="alert">请填写目标名称。</p>
                  </div>
                  <div class="learning-settings-field">
                    <label for="learning-goal-status">目标状态</label>
                    <LearningSelect id="learning-goal-status" v-model="draft.status" label="目标状态" :options="goalStatuses" />
                  </div>
                </div>
                <div class="learning-settings-field">
                  <label for="learning-settings-outcome">学习成果</label>
                  <textarea id="learning-settings-outcome" v-model="draft.description" class="learning-field" rows="3" maxlength="4000" placeholder="学完后，你希望能独立做到什么？" />
                </div>
                <div class="learning-settings-field">
                  <label for="learning-settings-foundation">已有基础</label>
                  <textarea id="learning-settings-foundation" v-model="draft.prior_knowledge" class="learning-field" rows="2" maxlength="4000" placeholder="写下相关经验或已经了解的概念。" />
                </div>
                <div class="learning-settings-field learning-settings-field-short">
                  <span id="learning-goal-purpose-label" class="learning-settings-field-label">目标用途</span>
                  <div id="learning-goal-purpose-edit" class="learning-settings-purpose-value" aria-labelledby="learning-goal-purpose-label">
                    <i class="ri-lock-line" aria-hidden="true" /><span>{{ purposeLabel }}</span><span class="learning-settings-purpose-fixed">创建后固定</span>
                  </div>
                  <p class="learning-settings-help">用途在创建时确定。如需切换，请新建目标。</p>
                </div>
              </div>
              <div v-else-if="section === 'sources'" class="learning-settings-fields">
                <LearningSourcePicker v-model="selectedSources" :options="sourceOptions" :busy="sourcesBusy" :error="sourcesError"
                  :disabled="!!operation || importingSources" :importing="importingSources" :import-documents="canImportDocuments ? importDocuments : null"
                  :load-knowledge-bases="loadKnowledgeBases" :load-chapters="canReadChapters ? loadChapters : null"
                  @scope-open="selectingChapters = $event" @refresh="refreshSources" />
              </div>
              <div v-else class="learning-settings-fields">
                <p class="learning-settings-help">新对话和后续提问默认使用这些设置。可以在导师栏为当前一轮调整导师和教学方式。</p>
                <div class="learning-settings-field learning-settings-field-short">
                  <label for="learning-goal-default-agent">默认导师</label>
                  <LearningSelect id="learning-goal-default-agent" v-model="draft.default_agent_id" label="默认导师" placeholder="选择导师" :options="agentOptions" :disabled="agentsBusy || !!agentsError" searchable />
                  <p v-if="agentsError" class="learning-settings-error" role="alert">
                    {{ agentsError }} <button type="button" class="learning-text-action" @click="loadAgents">重新加载</button>
                  </p>
                </div>
                <div class="learning-settings-field learning-settings-field-short">
                  <label for="learning-goal-teaching-mode">教学节奏</label>
                  <LearningSelect id="learning-goal-teaching-mode" v-model="draft.teaching_mode" label="教学节奏" :options="teachingModes" description-id="learning-teaching-mode-help" />
                  <p id="learning-teaching-mode-help" class="learning-settings-help">{{ teachingModes.find(item => item.value === draft.teaching_mode)?.description }}</p>
                </div>
                <div class="learning-settings-field learning-settings-field-short">
                  <label for="learning-goal-web-policy-edit">联网策略</label>
                  <LearningSelect id="learning-goal-web-policy-edit" v-model="draft.web_search_policy" label="联网策略" :options="webPolicies" />
                </div>
              </div>
            </fieldset>
            <p v-if="error" class="learning-settings-error learning-settings-submit-error" role="alert">{{ error }}</p>
            <footer class="learning-settings-footer">
              <button type="button" class="learning-page-button learning-page-button-quiet learning-delete-goal" :disabled="!!operation || importingSources" @click="removeGoal">
                {{ operation === 'delete' ? '正在删除…' : '删除目标' }}
              </button>
              <div class="learning-page-actions">
                <button type="button" class="learning-page-button learning-page-button-quiet" :disabled="!!operation || importingSources" @click="returnToReader">返回学习</button>
                <button type="submit" class="learning-page-button learning-page-button-primary" :disabled="!dirty || !!operation || importingSources || selectingChapters">
                  {{ operation === 'save' ? '正在保存…' : '保存并返回' }}
                </button>
              </div>
            </footer>
          </form>
        </div>
      </div>
    </div>
  </main>
</template>
