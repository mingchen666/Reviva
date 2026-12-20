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
const count = ref(10)
const difficulty = ref('mixed')
const webEnabled = ref(false)

const usableCtxItems = computed(() => readableGenerationContexts(props.ctxItems))
const hasWikiSource = computed(() => (props.wikiItems || []).some(item => item?.id || item?.wikiId))
const canSubmit = computed(() => topic.value.trim().length > 0 || usableCtxItems.value.length > 0 || hasWikiSource.value)
const hint = computed(() => {
  if (!canSubmit.value) return t('workchat.extras.generation.forms.quizNeedTopic')
  return ''
})

const difficulties = [
  { value: 'mixed', label: t('workchat.generation.modal.mixed'), icon: 'ri-shuffle-line' },
  { value: 'easy', label: t('workchat.generation.modal.quizBasic'), icon: 'ri-seedling-line' },
  { value: 'hard', label: t('workchat.generation.modal.quizAdvanced'), icon: 'ri-fire-line' },
]

watch(() => props.show, (v) => {
  if (v) {
    topic.value = ''
    count.value = 10
    difficulty.value = 'mixed'
    webEnabled.value = false
  }
})

function handleSubmit() {
  if (!canSubmit.value) return
  emit('submit', {
    toolId: 'quiz',
    mode: 'local',
    topic: topic.value.trim(),
    params: {
      count: count.value,
      difficulty: difficulty.value,
      types: ['single', 'bool'],
      webSearch: { enabled: webEnabled.value, provider: 'auto' },
    },
  })
}
</script>

<template>
  <MsModal v-model:show="showModal" :width="540" :show-footer="true">
    <template #header>
      <div class="flex items-center gap-2.5">
        <div class="w-7 h-7 rounded-lg flex items-center justify-center bg-emerald-400/14">
          <i class="ri-questionnaire-line text-[14px] text-emerald-500" />
        </div>
        <div>
          <div class="fs-body font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ $t('workchat.generation.modal.quizTitle') }}</div>
          <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ $t('workchat.generation.modal.quizIntro') }}</div>
        </div>
      </div>
    </template>

    <div class="space-y-3">
      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2">
          <i class="ri-edit-line text-[12px] text-emerald-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.quizTopic') }}</span>
          <div class="flex-1" />
          <span class="text-[9px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ topic.length }} {{ $t('workchat.input.characters') }}</span>
        </div>
        <textarea
          v-model="topic"
          :placeholder="$t('workchat.generation.modal.quizPlaceholder')"
          rows="3"
          class="w-full px-3 py-2 rounded-lg text-[12px] outline-none resize-none leading-relaxed transition-colors"
          :class="isDark
            ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim/50 focus:border-emerald-400/40'
            : 'bg-white border border-bdrF text-lt-sub placeholder-lt-aux/40 focus:border-emerald-400'"
        />
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
          <div class="flex items-center gap-2 mb-2">
            <i class="ri-hashtag text-[12px] text-emerald-400" />
            <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.questionTotal') }}</span>
            <div class="flex-1" />
            <span class="text-[13px] font-mono font-bold rounded-md px-1.5 py-0.5 min-w-[36px] text-center"
              :class="isDark ? 'text-emerald-400 bg-d0' : 'text-emerald-600 bg-white'">{{ count }}</span>
          </div>
          <input v-model.number="count" type="range" min="5" max="20" step="1" class="w-full accent-emerald-400" />
        </div>

        <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
          <div class="flex items-center gap-2 mb-2">
            <i class="ri-speed-line text-[12px] text-emerald-400" />
            <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.form.difficulty') }}</span>
          </div>
          <div class="grid grid-cols-3 gap-1.5">
            <button v-for="item in difficulties" :key="item.value"
              @click="difficulty = item.value"
              class="rounded-lg py-2 px-1 text-center transition-all flex flex-col items-center gap-0.5"
              :class="difficulty === item.value
                ? (isDark ? 'bg-emerald-400/10 border border-emerald-400/30' : 'bg-emerald-50 border border-emerald-200')
                : (isDark ? 'border border-d4 hover:border-emerald-400/20 bg-d0' : 'border border-bdrF hover:border-emerald-200 bg-white')">
              <i :class="[item.icon + ' text-[13px]', difficulty === item.value ? (isDark ? 'text-emerald-400' : 'text-emerald-500') : (isDark ? 'text-wt-dim' : 'text-lt-aux')]" />
              <span class="text-[10px] font-medium"
                :class="difficulty === item.value ? (isDark ? 'text-emerald-400' : 'text-emerald-500') : (isDark ? 'text-wt-sub' : 'text-lt-sub')">{{ item.label }}</span>
            </button>
          </div>
        </div>
      </div>

      <GenerationSourceOptions
        :items="usableCtxItems"
        :wiki-items="wikiItems"
        :is-dark="isDark"
        accent-class="text-emerald-400"
        active-class="bg-emerald-500"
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
            ? 'text-white bg-emerald-500 hover:bg-emerald-600 shadow-[0_4px_14px_rgba(16,185,129,0.25)]'
            : (isDark ? 'bg-d4 text-wt-dim cursor-not-allowed' : 'bg-l4 text-lt-aux cursor-not-allowed')"> {{ $t('workchat.generation.form.start') }} <i class="ri-arrow-right-line text-[12px]" />
        </button>
      </div>
    </template>
  </MsModal>
</template>
