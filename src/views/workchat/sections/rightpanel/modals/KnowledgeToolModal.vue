<script setup>
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
import { computed, ref, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import MsModal from '@/components/MsModal/MsModal.vue'
import { readableGenerationContexts } from '@/utils/generationContext'
import ReferenceContextList from './ReferenceContextList.vue'

const TOOL_CONFIGS = computed(() => ({
  qa: {
    id: 'qa', name: t('workchat.artifacts.types.qa'), icon: 'ri-question-answer-line',
    desc: t('workchat.generation.modal.qaIntro'),
    topicLabel: t('workchat.generation.modal.qaTopic'), placeholder: t('workchat.generation.modal.flashcardPlaceholder'),
    count: 12, min: 6, max: 24,
    accent: 'brand',
  },
  glossary: {
    id: 'glossary', name: t('workchat.artifacts.types.glossary'), icon: 'ri-book-2-line',
    desc: t('workchat.generation.modal.glossaryIntro'),
    topicLabel: t('workchat.generation.modal.glossaryTopic'), placeholder: t('workchat.generation.modal.glossaryPlaceholder'),
    count: 20, min: 8, max: 40,
    accent: 'agent',
  },
  cheatsheet: {
    id: 'cheatsheet', name: t('workchat.artifacts.types.cheatsheet'), icon: 'ri-file-list-3-line',
    desc: t('workchat.generation.modal.cheatsheetIntro'),
    topicLabel: t('workchat.generation.modal.cheatsheetTopic'), placeholder: t('workchat.generation.modal.cheatsheetPlaceholder'),
    accent: 'amber',
  },
}))

const MODE_OPTIONS = computed(() => [
  { value: 'faq', label: t('workchat.generation.modal.faq'), icon: 'ri-question-answer-line', desc: t('workchat.generation.modal.directAnswer') },
  { value: 'thinking', label: t('workchat.generation.modal.reflect'), icon: 'ri-lightbulb-flash-line', desc: t('workchat.generation.modal.thinkThenAnswer') },
])

const FOCUS_OPTIONS = computed(() => [
  { value: 'balanced', label: t('workchat.generation.modal.balanced'), icon: 'ri-layout-grid-line' },
  { value: 'formulas', label: t('workchat.generation.modal.formulaFacts'), icon: 'ri-function-line' },
  { value: 'workflow', label: t('workchat.generation.modal.stepsRules'), icon: 'ri-route-line' },
  { value: 'pitfalls', label: t('workchat.generation.modal.commonMistakes'), icon: 'ri-error-warning-line' },
])

const appStore = useAppStore()
const isDark = computed(() => appStore.isDark)
const props = defineProps({
  show: { type: Boolean, default: false },
  toolId: { type: String, required: true },
  ctxItems: { type: Array, default: () => [] },
  wikiItems: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:show', 'submit'])

const showModal = computed({
  get: () => props.show,
  set: value => emit('update:show', value),
})
const config = computed(() => TOOL_CONFIGS.value[props.toolId] || TOOL_CONFIGS.value.qa)
const topic = ref('')
const count = ref(12)
const qaMode = ref('faq')
const focus = ref('balanced')
const webEnabled = ref(false)

const usableCtxItems = computed(() => readableGenerationContexts(props.ctxItems))
const usableWikiItems = computed(() => (props.wikiItems || [])
  .filter(item => item?.id || item?.wikiId)
  .map(item => ({
    id: item.id || item.wikiId,
    name: item.name || item.id || item.wikiId,
    type: 'wiki',
    icon: 'ri-book-2-line',
  })))
const sourceItems = computed(() => [...usableCtxItems.value, ...usableWikiItems.value])
const canSubmit = computed(() => topic.value.trim().length > 0 || sourceItems.value.length > 0)
const hint = computed(() => canSubmit.value ? '' : t('workchat.extras.generation.forms.knowledgeTopic'))

const theme = computed(() => ({
  brand: {
    icon: isDark.value ? 'bg-brand-400/14 text-brand-400' : 'bg-brand-50 text-brand-500',
    text: isDark.value ? 'text-brand-400' : 'text-brand-500',
    active: isDark.value ? 'bg-brand-400/10 border-brand-400/30 text-brand-300' : 'bg-brand-50 border-brand-200 text-brand-600',
    button: 'bg-brand-500 hover:bg-brand-600 shadow-[0_4px_14px_rgba(74,108,255,0.25)]',
    focus: isDark.value ? 'focus:border-brand-400/40' : 'focus:border-brand-400',
    range: 'accent-brand-500',
  },
  agent: {
    icon: isDark.value ? 'bg-agent-400/14 text-agent-400' : 'bg-agent-50 text-agent-500',
    text: isDark.value ? 'text-agent-400' : 'text-agent-500',
    active: isDark.value ? 'bg-agent-400/10 border-agent-400/30 text-agent-300' : 'bg-agent-50 border-agent-200 text-agent-600',
    button: 'bg-agent-500 hover:bg-agent-600 shadow-[0_4px_14px_rgba(139,92,246,0.25)]',
    focus: isDark.value ? 'focus:border-agent-400/40' : 'focus:border-agent-400',
    range: 'accent-agent-500',
  },
  amber: {
    icon: isDark.value ? 'bg-amber-400/14 text-amber-400' : 'bg-amber-50 text-amber-600',
    text: isDark.value ? 'text-amber-400' : 'text-amber-600',
    active: isDark.value ? 'bg-amber-400/10 border-amber-400/30 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-700',
    button: 'bg-amber-500 hover:bg-amber-600 shadow-[0_4px_14px_rgba(245,158,11,0.25)]',
    focus: isDark.value ? 'focus:border-amber-400/40' : 'focus:border-amber-400',
    range: 'accent-amber-500',
  },
}[config.value.accent]))

function resetForm() {
  topic.value = ''
  count.value = config.value.count || 12
  qaMode.value = 'faq'
  focus.value = 'balanced'
  webEnabled.value = false
}

watch(() => props.show, show => {
  if (show) resetForm()
})

watch(() => props.toolId, () => {
  if (props.show) resetForm()
})

function handleSubmit() {
  if (!canSubmit.value) return
  const params = {
    webSearch: { enabled: webEnabled.value, provider: 'auto' },
  }
  if (config.value.id === 'qa') {
    params.count = count.value
    params.mode = qaMode.value
  } else if (config.value.id === 'glossary') {
    params.count = count.value
  } else {
    params.focus = focus.value
  }
  emit('submit', {
    toolId: config.value.id,
    mode: 'local',
    topic: topic.value.trim(),
    params,
  })
}
</script>

<template>
  <MsModal v-model:show="showModal" :width="560" :show-footer="true">
    <template #header>
      <div class="flex items-center gap-2.5">
        <div class="w-7 h-7 rounded-lg flex items-center justify-center" :class="theme.icon">
          <i :class="config.icon + ' text-[14px]'" />
        </div>
        <div>
          <div class="fs-body font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ $t('workchat.extras.messages.generatePrefix') }}{{ config.name }}</div>
          <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ config.desc }}</div>
        </div>
      </div>
    </template>

    <div class="space-y-3">
      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2">
          <i class="ri-edit-line text-[12px]" :class="theme.text" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ config.topicLabel }}</span>
          <div class="flex-1" />
          <span class="text-[9px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ topic.length }} {{ $t('workchat.input.characters') }}</span>
        </div>
        <textarea v-model="topic" :placeholder="config.placeholder" rows="3"
          class="w-full px-3 py-2 rounded-lg text-[12px] outline-none resize-none leading-relaxed transition-colors"
          :class="isDark
            ? ['bg-d0 border border-d4 text-wt-sub placeholder-wt-dim/50', theme.focus]
            : ['bg-white border border-bdrF text-lt-sub placeholder-lt-aux/40', theme.focus]" />
      </div>

      <div v-if="config.id === 'qa'" class="grid grid-cols-2 gap-3">
        <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
          <div class="flex items-center gap-2 mb-2">
            <i class="ri-hashtag text-[12px]" :class="theme.text" />
            <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.questionCount') }}</span>
            <div class="flex-1" />
            <span class="text-[13px] font-mono font-bold rounded-md px-1.5 py-0.5 min-w-[36px] text-center" :class="isDark ? 'text-brand-300 bg-d0' : 'text-brand-600 bg-white'">{{ count }}</span>
          </div>
          <input v-model.number="count" type="range" :min="config.min" :max="config.max" step="1" class="w-full" :class="theme.range" />
        </div>
        <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
          <div class="flex items-center gap-2 mb-2">
            <i class="ri-compass-3-line text-[12px]" :class="theme.text" />
            <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.questionMode') }}</span>
          </div>
          <div class="grid grid-cols-2 gap-1.5">
            <button v-for="option in MODE_OPTIONS" :key="option.value" @click="qaMode = option.value"
              class="rounded-lg py-2 px-1 text-center transition-all flex flex-col items-center gap-0.5 border"
              :class="qaMode === option.value ? theme.active : (isDark ? 'border-d4 hover:border-brand-400/20 bg-d0' : 'border-bdrF hover:border-brand-200 bg-white')">
              <i :class="[option.icon + ' text-[13px]', qaMode === option.value ? theme.text : (isDark ? 'text-wt-dim' : 'text-lt-aux')]" />
              <span class="text-[10px] font-medium" :class="qaMode === option.value ? theme.text : (isDark ? 'text-wt-sub' : 'text-lt-sub')">{{ option.label }}</span>
            </button>
          </div>
        </div>
      </div>

      <div v-else-if="config.id === 'glossary'" class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2">
          <i class="ri-hashtag text-[12px]" :class="theme.text" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.termCount') }}</span>
          <div class="flex-1" />
          <span class="text-[13px] font-mono font-bold rounded-md px-1.5 py-0.5 min-w-[36px] text-center" :class="isDark ? 'text-agent-300 bg-d0' : 'text-agent-600 bg-white'">{{ count }}</span>
        </div>
        <input v-model.number="count" type="range" :min="config.min" :max="config.max" step="1" class="w-full" :class="theme.range" />
      </div>

      <div v-else class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2">
          <i class="ri-focus-3-line text-[12px]" :class="theme.text" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.contentFocus') }}</span>
        </div>
        <div class="grid grid-cols-4 gap-1.5">
          <button v-for="option in FOCUS_OPTIONS" :key="option.value" @click="focus = option.value"
            class="rounded-lg py-2 px-1 text-center transition-all flex flex-col items-center gap-0.5 border"
            :class="focus === option.value ? theme.active : (isDark ? 'border-d4 hover:border-amber-400/20 bg-d0' : 'border-bdrF hover:border-amber-200 bg-white')">
            <i :class="[option.icon + ' text-[13px]', focus === option.value ? theme.text : (isDark ? 'text-wt-dim' : 'text-lt-aux')]" />
            <span class="text-[10px] font-medium" :class="focus === option.value ? theme.text : (isDark ? 'text-wt-sub' : 'text-lt-sub')">{{ option.label }}</span>
          </button>
        </div>
      </div>

      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-start gap-3">
          <div class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0" :class="webEnabled ? theme.icon : (isDark ? 'bg-d0 text-wt-dim' : 'bg-white text-lt-aux')">
            <i class="ri-global-line text-[14px]" />
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.form.webSupplementShort') }}</div>
                <div class="mt-0.5 text-[10px] leading-relaxed" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ $t('workchat.extras.generation.forms.knowledgeWebHint') }}</div>
              </div>
              <button @click="webEnabled = !webEnabled" class="w-8 h-[18px] rounded-full p-[2px] transition-colors shrink-0" :class="webEnabled ? (config.accent === 'amber' ? 'bg-amber-500' : config.accent === 'agent' ? 'bg-agent-500' : 'bg-brand-500') : (isDark ? 'bg-d4' : 'bg-l4')">
                <span class="block w-3.5 h-3.5 rounded-full bg-white transition-transform" :style="{ transform: webEnabled ? 'translateX(14px)' : 'translateX(0)' }" />
              </button>
            </div>
          </div>
        </div>
      </div>

  <ReferenceContextList :items="sourceItems" :is-dark="isDark" :title="$t('workchat.generation.form.sourcesOptional')"
        :empty-text="$t('workchat.extras.generation.forms.knowledgeSourcePlaceholder')" :accent-class="theme.text" />
    </div>

    <template #footer="{ close }">
      <div class="flex items-center gap-2">
        <span v-if="hint" class="text-[10px] mr-auto" :class="isDark ? 'text-amber-400' : 'text-amber-500'">
          <i class="ri-information-line" /> {{ hint }}
        </span>
        <button @click="close()" class="h-8 px-4 rounded-lg text-[11px] font-medium transition-colors" :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ $t('workchat.common.cancel') }}</button>
        <button :disabled="!canSubmit" @click="handleSubmit" class="h-8 px-5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-all text-white"
          :class="canSubmit ? theme.button : (isDark ? 'bg-d4 text-wt-dim cursor-not-allowed shadow-none' : 'bg-l4 text-lt-aux cursor-not-allowed shadow-none')"> {{ $t('workchat.generation.form.start') }} <i class="ri-arrow-right-line text-[12px]" />
        </button>
      </div>
    </template>
  </MsModal>
</template>
