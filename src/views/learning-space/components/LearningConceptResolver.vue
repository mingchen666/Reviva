<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useLearningSpaceStore } from '@/stores/learningSpace'

const props = defineProps({
  goalId: { type: String, required: true },
  title: { type: String, default: '' },
  choice: { type: Object, default: () => ({}) },
  isDark: Boolean,
})
const emit = defineEmits(['resolve', 'open-source', 'open-usage'])
const conceptId = ref('')
const createNew = ref(false)
const resolved = ref(false)
const store = useLearningSpaceStore()
const candidates = ref([])
const loading = ref(false)
const error = ref('')
const selected = computed(() => candidates.value.find(item => item.id === conceptId.value) || null)
let revision = 0
const retry = ref(0)
const updateChoice = () => emit('resolve', { conceptId: conceptId.value, createNewConcept: createNew.value, conceptResolved: resolved.value, conceptQuery: props.title.trim() })

watch(() => [props.goalId, props.title, store.sessionId, retry.value], async ([goalId, title]) => {
  const current = ++revision
  const query = String(title || '').trim()
  error.value = ''
  conceptId.value = ''
  createNew.value = false
  resolved.value = false
  candidates.value = []
  loading.value = false
  const previous = props.choice.conceptQuery === query ? { ...props.choice } : null
  updateChoice()
  if (!goalId || !query) return
  loading.value = true
  try {
    const results = await store.searchConcepts(goalId, query, 12)
    if (current !== revision) return
    candidates.value = results
    if (!results.length) {
      createNew.value = true
      resolved.value = true
    } else if (previous?.conceptResolved && (previous.createNewConcept || results.some(item => item.id === previous.conceptId))) {
      conceptId.value = previous.conceptId || ''
      createNew.value = !!previous.createNewConcept
      resolved.value = true
    }
    updateChoice()
  } catch (cause) {
    if (current !== revision) return
    error.value = cause?.message || '检索已有概念失败。'
  } finally {
    if (current === revision) loading.value = false
  }
}, { immediate: true })
onBeforeUnmount(() => { revision++ })

function reuse(concept) {
  conceptId.value = concept.id
  createNew.value = false
  resolved.value = true
  updateChoice()
}

function createDistinct() {
  conceptId.value = ''
  createNew.value = true
  resolved.value = true
  updateChoice()
}

</script>

<template>
  <section class="mt-4 rounded-xl border p-3" :class="isDark ? 'border-bdr bg-d2/50' : 'border-bdrF bg-l1/70'" aria-label="对齐已有知识概念">
    <div class="flex items-center justify-between gap-3">
      <div>
        <h4 class="text-xs font-semibold">先对齐已有概念</h4>
        <p class="mt-1 text-xs opacity-60">{{ loading ? '正在查找当前工作区的知识概念…' : '标题只用于检索；选择身份后再保存。' }}</p>
      </div>
      <i v-if="loading" class="ri-loader-4-line animate-spin opacity-55" aria-hidden="true" />
    </div>
    <p v-if="error" class="mt-2 text-xs text-rose-500" role="alert">{{ error }} <button type="button" class="underline" @click="retry++">重新检索</button></p>
    <div v-if="candidates.length" class="mt-3 grid gap-2" role="group" aria-label="相似概念候选">
      <div v-for="concept in candidates" :key="concept.id"
        class="rounded-lg border px-3 py-2 text-left transition-colors"
        :class="selected?.id === concept.id ? 'border-brand-400 bg-brand-400/10' : isDark ? 'border-bdr hover:bg-d2' : 'border-bdrF hover:bg-l2'"
        >
        <button type="button" class="w-full text-left" :aria-pressed="selected?.id === concept.id" @click="reuse(concept)">
          <span class="flex items-center justify-between gap-3">
            <strong class="truncate text-xs">{{ concept.title }}</strong>
            <span v-if="concept.currentNodeId" class="shrink-0 text-[10px] text-brand-500">当前目标已有节点</span>
            <span v-else-if="concept.usages?.length" class="shrink-0 text-[10px] opacity-55">{{ concept.usages.length }} 个目标在学</span>
          </span>
          <span v-if="concept.summary" class="mt-1 block text-xs leading-5 opacity-65">{{ concept.summary }}</span>
        </button>
        <details v-if="concept.usages?.length" class="mt-2 text-[10px] opacity-70">
          <summary class="cursor-pointer select-none">使用位置（{{ concept.usages.length }}）</summary>
          <div class="mt-1 grid max-h-24 gap-1 overflow-y-auto pl-2" role="group" aria-label="概念反向引用">
            <button v-for="usage in concept.usages" :key="`${usage.goal_id}:${usage.node_id}`" type="button"
              class="truncate text-left text-brand-500 underline underline-offset-2"
              :title="`${usage.goal_name || '学习目标'} / ${usage.node_title || '知识点'}`"
              @click.stop="emit('open-usage', { usage, concept })">
              {{ usage.goal_name || '学习目标' }} / {{ usage.node_title || '知识点' }}
            </button>
          </div>
        </details>
        <button v-for="source in concept.sources?.filter(item => item.document_id) || []" :key="source.id" type="button"
          class="mt-2 block max-w-full truncate text-[10px] text-brand-500 underline underline-offset-2"
          title="打开原文来源"
          @click.stop="emit('open-source', { source, concept })">
          <i class="ri-link-m" aria-hidden="true" /> {{ source.source_ref?.quote || source.document_path || '查看概念来源' }}{{ source.anchor?.line ? ` · 第 ${source.anchor.line} 行` : '' }}
        </button>
      </div>
      <button type="button" class="justify-self-start rounded-lg px-2 py-1.5 text-xs font-medium text-brand-500 hover:bg-brand-400/8"
        :aria-pressed="createNew && resolved" @click="createDistinct">新建独立概念（同名也可以代表不同含义）</button>
    </div>
    <p v-else-if="resolved && !error" class="mt-2 text-xs text-emerald-500">没有匹配概念，将创建一个新的知识概念。</p>
    <p v-else-if="!resolved && !loading && !error" class="mt-2 text-xs opacity-55">填写标题后检索，再选择复用或新建。</p>
    <p v-if="resolved && selected" class="mt-2 text-xs text-emerald-500">将复用「{{ selected.title }}」的概念身份；本目标已有学习记录时保留原讲义和状态。</p>
    <p v-if="resolved && createNew && candidates.length" class="mt-2 text-xs text-emerald-500">将创建独立概念，保留与同名概念的区别。</p>
  </section>
</template>
