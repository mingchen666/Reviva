<script setup>
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
import { computed, ref, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import MsModal from '@/components/MsModal/MsModal.vue'
import OptionSelector from '@/components/OptionSelector.vue'
import ReferenceContextList from './ReferenceContextList.vue'

const appStore = useAppStore()
const isDark = computed(() => appStore.isDark)

const props = defineProps({
  show: { type: Boolean, default: false },
  ctxItems: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:show', 'submit'])

const showModal = computed({
  get: () => props.show,
  set: (v) => emit('update:show', v),
})

const DEFAULT_PODCAST_TYPES = computed(() => [
  {
    value: 'educational',
    label: t('workchat.generation.modal.podcastPresets.explain'),
    description: t('workchat.generation.modal.podcastPresets.explainHint'),
    icon: 'ri-book-open-line',
    badge: t('workchat.generation.modal.podcastPresets.explainShort'),
    accent: 'brand',
    activeClass: 'ring-1 ring-agent-400/20',
  },
  {
    value: 'debate',
    label: t('workchat.generation.modal.podcastPresets.debate'),
    description: t('workchat.generation.modal.podcastPresets.debateHint'),
    icon: 'ri-discuss-line',
    badge: t('workchat.generation.modal.podcastPresets.debateShort'),
    accent: 'amber',
  },
  {
    value: 'interview',
    label: t('workchat.generation.modal.podcastPresets.interview'),
    description: t('workchat.generation.modal.podcastPresets.interviewHint'),
    icon: 'ri-user-voice-line',
    badge: t('workchat.extras.messages.interviewShort'),
    accent: 'sky',
  },
  {
    value: 'storytelling',
    label: t('workchat.generation.modal.podcastPresets.story'),
    description: t('workchat.generation.modal.podcastPresets.storyHint'),
    icon: 'ri-movie-line',
    badge: t('workchat.generation.modal.podcastPresets.storyShort'),
    accent: 'emerald',
  },
  {
    value: 'news_analysis',
    label: t('workchat.generation.modal.podcastPresets.news'),
    description: t('workchat.generation.modal.podcastPresets.newsHint'),
    icon: 'ri-newspaper-line',
    badge: t('workchat.generation.modal.podcastPresets.newsShort'),
    accent: 'sky',
  },
])
const DEFAULT_LANG_OPTIONS = computed(() => [
  { value: 'zh-CN', label: t('workchat.extras.messages.chineseLanguage') },
  { value: 'en-US', label: t('workchat.extras.messages.englishLanguage') },
])
const DEFAULT_DURATION_OPTIONS = computed(() => [
  { value: 'brief', label: t('workchat.generation.modal.short') },
  { value: 'standard', label: t('workchat.generation.modal.standard') },
  { value: 'deep', label: t('workchat.generation.modal.deep') },
])
const DEFAULT_SPEAKER_COUNTS = [1, 2, 3, 4, 5, 6]

const form = ref({
  topic: '',
  podcast_type: 'educational',
  num_speakers: 2,
  language: 'zh-CN',
  duration_level: 'standard',
  enable_web_search: false,
})

const podcastTypes = DEFAULT_PODCAST_TYPES
const langOptions = DEFAULT_LANG_OPTIONS
const durationOptions = DEFAULT_DURATION_OPTIONS
const speakerCounts = DEFAULT_SPEAKER_COUNTS
const fixedPoints = 50

const canSubmit = computed(() => form.value.topic.trim().length > 0)
const hint = computed(() => (!form.value.topic.trim() ? t('workchat.extras.generation.podcastTopicRequired') : ''))
const costText = computed(() => t('workchat.generation.form.points', { count: fixedPoints }))
watch(() => props.show, (v) => {
  if (v) {
    resetForm()
  }
})

function resetForm() {
  form.value = {
    topic: '',
    podcast_type: 'educational',
    num_speakers: 2,
    language: 'zh-CN',
    duration_level: 'standard',
    enable_web_search: false,
  }
}

function handleSubmit() {
  if (!canSubmit.value) return
  emit('submit', {
    toolId: 'podcast',
    mode: 'cloud',
    topic: form.value.topic.trim(),
    params: {
      podcast_type: form.value.podcast_type,
      num_speakers: form.value.num_speakers,
      language: form.value.language,
      duration_level: form.value.duration_level,
      enable_web_search: form.value.enable_web_search,
      voice: {
        mode: 'auto',
        speaker_voices: {},
      },
    },
  })
}

</script>

<template>
  <MsModal v-model:show="showModal" :width="600" max-height="88vh" :show-footer="true">
    <template #header>
      <div class="flex items-center gap-2.5">
        <div class="w-7 h-7 rounded-lg flex items-center justify-center bg-agent-400/14">
          <i class="ri-mic-2-line text-[14px] text-agent-500" />
        </div>
        <div>
          <div class="fs-body font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ $t('workchat.generation.modal.podcastTitle') }}</div>
          <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ $t('workchat.generation.modal.podcastIntro') }}</div>
        </div>
      </div>
    </template>

    <div class="space-y-3">
      <div class="rounded-xl p-3 flex items-center gap-2"
        :class="isDark ? 'bg-amber-400/8 border border-amber-400/20' : 'bg-amber-50 border border-amber-200'">
        <i class="ri-cloud-line text-[14px]" :class="isDark ? 'text-amber-400' : 'text-amber-600'" />
        <div class="min-w-0">
          <div class="text-[11px] font-semibold" :class="isDark ? 'text-amber-400' : 'text-amber-700'">{{ $t('workchat.generation.modal.podcastCloudHint') }}</div>
          <div class="text-[9px] mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ $t('workchat.generation.modal.podcastArtifacts') }}</div>
        </div>
        <div class="flex-1" />
        <!-- 积分额度 -->
        <!-- <span class="ctx-pill text-[9px]"
          :class="isDark ? 'bg-amber-400/12 text-amber-400 border border-amber-400/30' : 'bg-amber-100 text-amber-600 border border-amber-200'">{{ costText }}</span> -->
      </div>

      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2">
          <i class="ri-edit-line text-[12px] text-agent-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.podcastTopic') }} <span class="text-red-400">*</span></span>
          <div class="flex-1" />
          <span class="text-[9px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ form.topic.length }} {{ $t('workchat.input.characters') }}</span>
        </div>
        <textarea v-model="form.topic"
          rows="3"
          :placeholder="$t('workchat.generation.modal.podcastPlaceholder')"
          class="w-full min-h-[74px] max-h-[140px] resize-y px-3 py-2 rounded-lg text-[12px] leading-relaxed outline-none transition-colors"
          :class="isDark
            ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim/50 focus:border-agent-400/40'
            : 'bg-white border border-bdrF text-lt-sub placeholder-lt-aux/40 focus:border-agent-400'" />
      </div>

      <ReferenceContextList
        :items="ctxItems"
        :is-dark="isDark"
        :title="$t('workchat.generation.form.selectedSources')"
        accent-class="text-emerald-400"
        :empty-text="$t('workchat.extras.generation.podcastSources')"
      />

      <!-- 播客类型 -->
      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2">
          <i class="ri-shapes-line text-[12px] text-agent-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.podcastType') }}</span>
        </div>
        <OptionSelector
          v-model="form.podcast_type"
          :options="podcastTypes"
          :is-dark="isDark"
          default-accent="brand"
          size="comfortable"
          :trigger-class="isDark ? 'border-agent-400/18' : 'border-agent-100'"
          :menu-class="isDark ? 'shadow-agent-900/20' : 'shadow-agent-500/10'"
          option-class="min-h-[46px]"
          selected-option-class="font-semibold"
          inactive-option-class="opacity-95"
        />
      </div>

      <!-- 说话人 + 语言 + 时长 -->
      <div class="grid grid-cols-3 gap-3">
        <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
          <div class="flex items-center gap-2 mb-2">
            <i class="ri-team-line text-[12px] text-agent-400" />
            <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.speakers') }}</span>
          </div>
          <select v-model.number="form.num_speakers"
            class="w-full h-8 px-2 rounded-md text-[11px] font-medium outline-none"
            :class="isDark ? 'bg-d0 border border-d4 text-wt-sub' : 'bg-white border border-bdrF text-lt-sub'">
            <option v-for="n in speakerCounts" :key="n" :value="n">{{ n }} {{ $t('workchat.generation.form.numberPeople') }}</option>
          </select>
        </div>

        <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
          <div class="flex items-center gap-2 mb-2">
            <i class="ri-translate-2 text-[12px] text-agent-400" />
            <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.form.language') }}</span>
          </div>
          <select v-model="form.language"
            class="w-full h-8 px-2 rounded-md text-[11px] font-medium outline-none"
            :class="isDark ? 'bg-d0 border border-d4 text-wt-sub' : 'bg-white border border-bdrF text-lt-sub'">
            <option v-for="l in langOptions" :key="l.value" :value="l.value">{{ l.label }}</option>
          </select>
        </div>

        <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
          <div class="flex items-center gap-2 mb-2">
            <i class="ri-timer-line text-[12px] text-agent-400" />
            <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.form.duration') }}</span>
          </div>
          <select v-model="form.duration_level"
            class="w-full h-8 px-2 rounded-md text-[11px] font-medium outline-none"
            :class="isDark ? 'bg-d0 border border-d4 text-wt-sub' : 'bg-white border border-bdrF text-lt-sub'">
            <option v-for="d in durationOptions" :key="d.value" :value="d.value">{{ d.label }}</option>
          </select>
        </div>
      </div>

      <!-- 音色 -->
      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2">
          <i class="ri-voiceprint-line text-[12px] text-agent-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.form.voiceMode') }}</span>
        </div>
        <div class="h-9 px-3 rounded-lg flex items-center gap-2"
          :class="isDark ? 'bg-agent-400/10 border border-agent-400/24 text-agent-300' : 'bg-agent-50 border border-agent-100 text-agent-600'">
          <i class="ri-magic-line text-[13px]" />
          <span class="text-[11px] font-semibold">{{ $t('workchat.generation.form.automaticMatch') }}</span>
          <span class="ctx-pill text-[8px] ml-auto"
            :class="isDark ? 'bg-agent-400/10 text-agent-300 border border-agent-400/20' : 'bg-white text-agent-600 border border-agent-100'"> {{ $t('workchat.generation.form.current') }} </span>
        </div>
      </div>

      <!-- 联网搜索 -->
      <div class="rounded-xl p-3 flex items-center justify-between"
        :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2">
          <i class="ri-global-line text-[12px] text-agent-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.form.webSupplementHint') }}</span>
        </div>
        <button @click="form.enable_web_search = !form.enable_web_search"
          class="relative w-9 h-5 rounded-full transition-colors"
          :class="form.enable_web_search ? 'bg-agent-500' : (isDark ? 'bg-d4' : 'bg-l4')">
          <div class="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform"
            :style="{ transform: form.enable_web_search ? 'translateX(16px)' : 'translateX(0)' }" />
        </button>
      </div>
    </div>

    <template #footer="{ close }">
      <div class="flex items-center gap-2">
        <span v-if="hint" class="text-[10px] mr-auto" :class="isDark ? 'text-amber-400' : 'text-amber-500'">
          <i class="ri-information-line" /> {{ hint }}
        </span>
        <button @click="close()"
          class="h-8 px-4 rounded-lg text-[11px] font-medium transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'"> {{ $t('workchat.common.cancel') }} </button>
                   <!-- <button
          :disabled="!canSubmit"
          @click="handleSubmit"
          class="h-8 px-5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-all"
          :class="canSubmit
            ? 'text-white bg-agent-500 hover:bg-agent-600 shadow-[0_4px_14px_rgba(124,58,237,0.3)]'
            : (isDark ? 'bg-d4 text-wt-dim cursor-not-allowed' : 'bg-l4 text-lt-aux cursor-not-allowed')">
          <i class="ri-mic-2-line text-[12px]" />
          创建播客
        </button> -->
        <button
          :disabled="true"
          @click="handleSubmit"
          class="h-8 px-5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-all"
          :class="canSubmit
            ? 'bg-l4 hover:bg-agent-600]'
            : (isDark ? 'bg-d4 text-wt-dim cursor-not-allowed' : 'bg-l4 text-lt-aux cursor-not-allowed')">
          <i class="ri-mic-2-line text-[12px]" /> {{ $t('workchat.generation.form.createPodcast') }} </button>
      </div>
    </template>
  </MsModal>
</template>
