<script setup>
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
import { computed, ref, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import MsModal from '@/components/MsModal/MsModal.vue'
import { readableGenerationContexts } from '@/utils/generationContext'
import GenerationSourceOptions from './GenerationSourceOptions.vue'

const appStore = useAppStore()
const isDark = computed(() => appStore.isDark)

const props = defineProps({
  show: { type: Boolean, default: false },
  ctxItems: { type: Array, default: () => [] },
  wikiItems: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:show', 'submit'])

const showModal = computed({
  get: () => props.show,
  set: (v) => emit('update:show', v),
})

const topic = ref('')
const count = ref(3)
const focus = ref('auto')
const style = ref('auto')
const webEnabled = ref(false)

const usableCtxItems = computed(() => readableGenerationContexts(props.ctxItems))
const hasWikiSource = computed(() => (props.wikiItems || []).some(item => item?.id || item?.wikiId))
const canSubmit = computed(() => topic.value.trim().length > 0 || usableCtxItems.value.length > 0 || hasWikiSource.value)
const hint = computed(() => {
  if (!canSubmit.value) return t('workchat.extras.generation.noTopicChecked')
  return ''
})

const focusOptions = computed(() => {
  const keyByValue = { infographic: 'infographic', knowledge_card: 'knowledge', bar: 'bar', line: 'line', pie: 'pie', gauge: 'dashboard', funnel: 'funnel', scatter: 'scatter', radar: 'radar', heatmap: 'heatmap', flow: 'flowchart', comparison: 'comparison', timeline: 'timeline', structure: 'structure', matrix: 'matrix' }
  const labels = { auto: t('workchat.extras.generation.chart.autoType'), infographic: t('workchat.extras.generation.chart.types.infographic'), knowledge_card: t('workchat.artifacts.types.studycard'), bar: t('workchat.extras.generation.chart.types.bar'), line: t('workchat.extras.generation.chart.types.line'), pie: t('workchat.extras.generation.chart.types.pie'), gauge: t('workchat.extras.generation.chart.types.dashboard'), funnel: t('workchat.extras.generation.chart.types.funnel'), scatter: t('workchat.extras.generation.chart.types.scatter'), radar: t('workchat.extras.generation.chart.types.radar'), heatmap: t('workchat.extras.generation.chart.types.heatmap'), flow: t('workchat.extras.generation.chart.types.flowchart'), comparison: t('workchat.extras.generation.chart.types.comparison'), timeline: t('workchat.extras.generation.chart.types.timeline'), structure: t('workchat.extras.generation.chart.types.structure'), matrix: t('workchat.extras.generation.chart.types.matrix') }
  const iconByValue = { auto: 'ri-magic-line', infographic: 'ri-dashboard-2-line', knowledge_card: 'ri-sticky-note-line', bar: 'ri-bar-chart-2-line', line: 'ri-line-chart-line', pie: 'ri-pie-chart-2-line', gauge: 'ri-speed-up-line', funnel: 'ri-filter-3-line', scatter: 'ri-bubble-chart-line', radar: 'ri-radar-line', heatmap: 'ri-grid-line', flow: 'ri-flow-chart', comparison: 'ri-scales-3-line', timeline: 'ri-timeline-view', structure: 'ri-node-tree', matrix: 'ri-grid-line' }
  const typeByValue = { infographic: ['infographic', 'key_number'], bar: ['bar', 'stacked_bar'], line: ['line', 'area'], pie: ['pie', 'donut'], scatter: ['scatter', 'bubble'] }
  const values = ['auto', ...Object.keys(keyByValue)]
  return values.map(value => ({
    value,
    label: labels[value],
    dataLabel: ({ auto: '按资料自动选择', infographic: '信息图', knowledge_card: '知识卡片', bar: '柱状图', line: '折线图', pie: '饼/环图', gauge: '仪表盘', funnel: '漏斗图', scatter: '散点图', radar: '雷达图', heatmap: '热力图', flow: '流程图', comparison: '对比图', timeline: '时间线', structure: '结构图', matrix: '矩阵图' })[value],
    desc: value === 'auto' ? '' : t('workchat.extras.generation.chart.typeDescriptions.' + keyByValue[value]),
    icon: iconByValue[value],
    ...(typeByValue[value] ? { types: typeByValue[value] } : {}),
  }))
})

const styleOptions = computed(() => {
  const optionKeys = { auto: 'default', flat_vector: 'flat', clean: 'business', infographic: 'infographic', dashboard: 'dashboard', academic: 'academic', blueprint: 'blueprint', warm: 'warm', dark: 'dark' }
  const icons = { auto: 'ri-magic-line', flat_vector: 'ri-pencil-ruler-2-line', clean: 'ri-layout-3-line', infographic: 'ri-dashboard-2-line', dashboard: 'ri-bar-chart-grouped-line', academic: 'ri-graduation-cap-line', blueprint: 'ri-compasses-2-line', warm: 'ri-sun-line', dark: 'ri-moon-line' }
  const labels = { auto: '默认', flat_vector: '扁平描边', clean: '商务简洁', infographic: '信息图', dashboard: '数据看板', academic: '学术', blueprint: '蓝图科技', warm: '柔和暖色', dark: '深色演示' }
  return Object.entries(optionKeys).map(([value, key]) => ({
    value,
    dataLabel: labels[value],
    label: t('workchat.extras.generation.chart.styles.' + key),
    desc: t('workchat.extras.generation.chart.styles.' + key + 'Description'),
    icon: icons[value],
  }))
})

const selectedFocus = computed(() => focusOptions.value.find(item => item.value === focus.value) || focusOptions.value[0])

function setCount(next) {
  const n = Number(next)
  count.value = Math.min(6, Math.max(1, Number.isFinite(n) ? n : 3))
}

function adjustCount(delta) {
  setCount(count.value + delta)
}

watch(() => props.show, (v) => {
  if (v) {
    topic.value = ''
    count.value = 3
    focus.value = 'auto'
    style.value = 'auto'
    webEnabled.value = false
  }
})

function handleSubmit() {
  if (!canSubmit.value) return
  emit('submit', {
    toolId: 'chart',
    mode: 'local',
    topic: topic.value.trim(),
    params: {
      count: count.value,
      chartTypes: focus.value === 'auto' ? ['auto'] : (selectedFocus.value?.types || [focus.value]),
      style: style.value,
      styleLabel: styleOptions.value.find(item => item.value === style.value)?.dataLabel || '',
      focusLabel: selectedFocus.value?.dataLabel || '',
      webSearch: { enabled: webEnabled.value, provider: 'auto' },
    },
  })
}
</script>

<template>
  <MsModal v-model:show="showModal" :width="560" :show-footer="true">
    <template #header>
      <div class="flex items-center gap-2.5">
        <div class="w-7 h-7 rounded-lg flex items-center justify-center bg-sky-400/14">
          <i class="ri-bar-chart-box-line text-[14px] text-sky-500" />
        </div>
        <div>
          <div class="fs-body font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ $t('workchat.generation.modal.chartTitle') }}</div>
          <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ $t('workchat.generation.modal.chartIntro') }}</div>
        </div>
      </div>
    </template>

    <div class="space-y-3">
      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2">
          <i class="ri-edit-line text-[12px] text-sky-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.chartTopic') }}</span>
          <div class="flex-1" />
          <span class="text-[9px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ topic.length }} {{ $t('workchat.input.characters') }}</span>
        </div>
        <textarea
          v-model="topic"
          :placeholder="$t('workchat.generation.modal.chartTopicPlaceholder')"
          rows="3"
          class="w-full px-3 py-2 rounded-lg text-[12px] outline-none resize-none leading-relaxed transition-colors"
          :class="isDark
            ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim/50 focus:border-sky-400/40'
            : 'bg-white border border-bdrF text-lt-sub placeholder-lt-aux/40 focus:border-sky-400'"
        />
      </div>

      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2.5">
          <i class="ri-hashtag text-[12px] text-sky-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.chartCount') }}</span>
          <div class="flex-1" />
          <span class="text-[9px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ $t('workchat.generation.modal.chartCountHint') }}</span>
        </div>
        <div class="flex items-center gap-2">
          <div  class="h-10 rounded-xl flex items-center shrink-0 overflow-hidden"
            :class="isDark ? 'bg-d0 border border-d4' : 'bg-white border border-bdrF'">
            <button @click="adjustCount(-1)"
              class="h-10 w-10 flex items-center justify-center transition-colors disabled:opacity-40"
              :disabled="count <= 1"
              :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'">
              <i class="ri-subtract-line text-[13px]" />
            </button>
            <div class="w-12 text-center text-[16px] font-mono font-bold tabular-nums"
              :class="isDark ? 'text-sky-400' : 'text-sky-600'">{{ count }}</div>
            <button @click="adjustCount(1)"
              class="h-10 w-10 flex items-center justify-center transition-colors disabled:opacity-40"
              :disabled="count >= 6"
              :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'">
              <i class="ri-add-line text-[13px]" />
            </button>
          </div>

        </div>
      </div>

      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2.5">
          <i class="ri-palette-line text-[12px] text-sky-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.form.style') }}</span>
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          <button v-for="item in styleOptions" :key="item.value"
            @click="style = item.value"
            class="rounded-lg p-2 text-left transition-all flex items-start gap-2 min-h-[54px]"
            :class="style === item.value
              ? (isDark ? 'bg-sky-400/10 border border-sky-400/30' : 'bg-sky-50 border border-sky-200')
              : (isDark ? 'bg-d0 border border-d4 hover:border-sky-400/20' : 'bg-white border border-bdrF hover:border-sky-200')">
            <div class="w-7 h-7 rounded-md flex items-center justify-center shrink-0"
              :class="style === item.value
                ? (isDark ? 'bg-sky-400/14 text-sky-400' : 'bg-white text-sky-600')
                : (isDark ? 'bg-d2 text-wt-dim' : 'bg-l3 text-lt-aux')">
              <i :class="item.icon + ' text-[13px]'" />
            </div>
            <div class="min-w-0">
              <div class="text-[11px] font-bold truncate"
                :class="style === item.value ? (isDark ? 'text-sky-400' : 'text-sky-600') : (isDark ? 'text-wt-sub' : 'text-lt-sub')">
                {{ item.label }}
              </div>
              <div class="text-[9px] leading-snug max-h-[26px] overflow-hidden mt-0.5"
                :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
                {{ item.desc }}
              </div>
            </div>
          </button>
        </div>
      </div>

      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2">
          <i class="ri-shapes-line text-[12px] text-sky-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.chartFocus') }}</span>
          <div class="flex-1" />
          <span class="text-[9px] truncate" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ selectedFocus.desc }}</span>
        </div>
        <div class="rounded-xl p-1.5" :class="isDark ? 'bg-d0 border border-d4' : 'bg-white border border-bdrF'">
          <div class="grid grid-cols-4 gap-1">
            <button v-for="item in focusOptions" :key="item.value"
              @click="focus = item.value"
              class="h-8 rounded-lg px-2 text-[10px] font-semibold transition-all flex items-center justify-center gap-1 min-w-0"
              :title="item.desc"
              :class="focus === item.value
                ? (isDark ? 'bg-sky-400 text-d0 shadow-sm' : 'bg-sky-500 text-white shadow-sm')
                : (isDark ? 'text-wt-sub hover:bg-white/5' : 'text-lt-sub hover:bg-l4')">
              <i :class="item.icon + ' text-[12px] shrink-0'" />
              <span class="truncate">{{ item.label }}</span>
            </button>
          </div>
        </div>
      </div>

      <GenerationSourceOptions
        :items="usableCtxItems"
        :wiki-items="wikiItems"
        :is-dark="isDark"
        accent-class="text-sky-400"
        active-class="bg-sky-500"
        v-model:web-enabled="webEnabled"
      />
    </div>

    <template #footer="{ close }">
      <div class="flex items-center gap-2">
        <span v-if="hint" class="text-[10px] mr-auto" :class="isDark ? 'text-amber-400' : 'text-amber-500'">
          <i class="ri-information-line" /> {{ hint }}
        </span>
        <button @click="close()"
          class="h-8 px-4 rounded-lg text-[11px] font-medium transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'"> {{ $t('workchat.common.cancel') }} </button>
        <button
          :disabled="!canSubmit"
          @click="handleSubmit"
          class="h-8 px-5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-all"
          :class="canSubmit
            ? 'text-white bg-sky-500 hover:bg-sky-600 shadow-[0_4px_14px_rgba(56,189,248,0.25)]'
            : (isDark ? 'bg-d4 text-wt-dim cursor-not-allowed' : 'bg-l4 text-lt-aux cursor-not-allowed')"> {{ $t('workchat.generation.form.start') }} <i class="ri-arrow-right-line text-[12px]" />
        </button>
      </div>
    </template>
  </MsModal>
</template>
