<script setup>
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
import { computed, ref, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import MsModal from '@/components/MsModal/MsModal.vue'
import OptionSelector from '@/components/OptionSelector.vue'
import { HTML_STYLE_OPTIONS, PPTX_STYLE_OPTIONS } from '@/constants/pptStyleOptions'
import ReferenceContextList from './ReferenceContextList.vue'

const appStore = useAppStore()
const isDark = computed(() => appStore.isDark)

const props = defineProps({
  show: { type: Boolean, default: false },
  ctxItems: { type: Array, default: () => [] },
  wikiItems: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:show', 'start'])

const showModal = computed({
  get: () => props.show,
  set: (v) => emit('update:show', v),
})

const requirement = ref('')
const settings = ref(defaultSettings())

const scenes = computed(() => [
  { id: 'business', title: t('workchat.extras.generation.ppt.scenes.business'), icon: 'ri-briefcase-line', desc: t('workchat.extras.generation.ppt.scenes.businessDescription') },
  { id: 'tech', title: t('workchat.extras.generation.ppt.scenes.tech'), icon: 'ri-terminal-box-line', desc: t('workchat.extras.generation.ppt.scenes.techDescription') },
  { id: 'academic', title: t('workchat.extras.generation.ppt.scenes.academic'), icon: 'ri-graduation-cap-line', desc: t('workchat.extras.generation.ppt.scenes.academicDescription') },
  { id: 'creative', title: t('workchat.extras.generation.ppt.scenes.creative'), icon: 'ri-lightbulb-line', desc: t('workchat.extras.generation.ppt.scenes.creativeDescription') },
  { id: 'education', title: t('workchat.extras.generation.ppt.scenes.education'), icon: 'ri-presentation-line', desc: t('workchat.extras.generation.ppt.scenes.educationDescription') },
  { id: 'auto', title: t('workchat.generation.form.automatic'), icon: 'ri-magic-line', desc: t('workchat.extras.generation.ppt.scenes.autoDescription') },
])

const modeOptions = computed(() => [
  { value: 'local', label: t('workchat.generation.form.local'), icon: 'ri-computer-line', description: t('workchat.extras.generation.ppt.localDescription'), badge: t('workchat.generation.form.local'), accent: 'brand' },
  { value: 'cloud', label: t('workchat.generation.form.cloud'), icon: 'ri-cloud-line', description: t('workchat.extras.generation.ppt.cloudDescription'), badge: t('workchat.generation.form.cloud'), accent: 'brand' },
])

const sourceItems = computed(() => [...(props.ctxItems || []), ...(props.wikiItems || [])])
const hasContext = computed(() => sourceItems.value.length > 0)
const canSubmit = computed(() => {
  if (settings.value.mode !== 'cloud' && !hasContext.value) return false
  return requirement.value.trim().length > 0 || hasContext.value
})
const hint = computed(() => {
  if (settings.value.mode !== 'cloud' && !hasContext.value) return t('workchat.extras.generation.ppt.localSourcesRequired')
  if (!requirement.value.trim() && !hasContext.value) return t('workchat.generation.errors.pptTopicRequired')
  return ''
})
const currentFormat = computed(() => normalizeOutputFormat(settings.value.format))
const styleLocaleKeys = {
  pptx: {
    auto: 'auto', free: 'free', 'deck:中国电信': 'telecom', 'deck:中国电建_常规': 'construction',
    'deck:中国电建_现代': 'constructionModern', 'deck:中汽研_商务': 'automotiveBusiness',
    'deck:中汽研_常规': 'automotiveStandard', 'deck:中汽研_现代': 'automotiveModern',
    'deck:招商银行': 'cmb', 'deck:重庆大学': 'cqu', 'layout:academic_defense': 'academic',
    'layout:ai_ops': 'aiOps', 'layout:government_blue': 'governmentBlue',
    'layout:government_red': 'governmentRed', 'layout:medical_university': 'medical',
    'layout:pixel_retro': 'pixelRetro', 'layout:psychology_attachment': 'psychology',
    'brand:anthropic': 'anthropic', 'brand:google': 'google',
  },
  html: {
    auto: 'auto', 'guizang:editorial': 'editorial', 'guizang:swiss': 'swiss', 'guizang:cover': 'cover',
    'deck:xhs-white-editorial': 'xhsEditorial', 'deck:graphify-dark-graph': 'graphify',
    'deck:knowledge-arch-blueprint': 'blueprint', 'deck:hermes-cyber-terminal': 'hermes',
    'deck:obsidian-claude-gradient': 'obsidian', 'deck:testing-safety-alert': 'testing',
    'deck:xhs-pastel-card': 'pastel', 'deck:dir-key-nav-minimal': 'keyNav', 'deck:pitch-deck': 'pitch',
    'deck:product-launch': 'productLaunch', 'deck:tech-sharing': 'techSharing',
    'deck:weekly-report': 'weekly', 'deck:xhs-post': 'xhsPost', 'deck:course-module': 'course',
    'deck:presenter-mode-reveal': 'presenter',
  },
}
const styleOptions = computed(() => {
  const format = currentFormat.value
  const options = format === 'pptx' ? PPTX_STYLE_OPTIONS : HTML_STYLE_OPTIONS
  return options.map(option => {
    const styleKey = styleLocaleKeys[format][option.value]
    if (!styleKey) return option
    const key = 'workchat.extras.pptStyles.' + format + '.' + styleKey
    return { ...option, label: t(key + '.label'), description: t(key + '.description') }
  })
})
const selectedStyleDescription = computed(() => {
  const value = settings.value.stylePreset || 'auto'
  return styleOptions.value.find(s => s.value === value)?.description || ''
})

watch(() => props.show, (visible) => {
  if (visible) {
    requirement.value = ''
    settings.value = defaultSettings()
  }
})

function defaultSettings() {
  return {
    mode: 'local',
    scene: 'business',
    format: 'html',
    pages: 12,
    stylePreset: 'auto',
    customPrompt: '',
    enableWebSearch: false,
  }
}

function normalizeOutputFormat(format) {
  return String(format || '').includes('pptx') ? 'pptx' : 'html'
}

const formatOptions = computed(() => {
  const isCloud = settings.value.mode === 'cloud'
  return [
    {
      value: 'html',
      label: t('workchat.extras.generation.ppt.autoHtmlLabel'),
      icon: 'ri-global-line',
      description: isCloud ? t('workchat.extras.generation.ppt.cloudHtmlDescription') : t('workchat.extras.generation.ppt.localHtmlDescription'),
      badge: isCloud ? t('workchat.extras.generation.ppt.cloudPreview') : t('workchat.generation.form.local'),
      accent: 'emerald',
    },
    {
      value: 'pptx',
      label: t('workchat.extras.generation.ppt.pptxLabel'),
      icon: 'ri-file-ppt-line',
      description: isCloud ? t('workchat.extras.generation.ppt.cloudPptxDescription') : t('workchat.extras.generation.ppt.localPptxDescription'),
      badge: isCloud ? t('workchat.generation.form.cloud') : t('workchat.extras.generation.ppt.localBasic'),
      accent: 'amber',
    },
  ]
})

function setMode(mode) {
  settings.value.mode = mode === 'cloud' ? 'cloud' : 'local'
  setFormat(settings.value.format)
}

function setFormat(format) {
  settings.value.format = normalizeOutputFormat(format)
  const options = styleOptions.value
  if (!options.some(s => s.value === settings.value.stylePreset)) {
    settings.value.stylePreset = 'auto'
  }
}

function handleSubmit() {
  if (!canSubmit.value) return
  emit('start', {
    requirement: requirement.value.trim(),
    settings: { ...settings.value },
  })
}
</script>

<template>
  <MsModal v-model:show="showModal" :width="560" :show-footer="true">
    <template #header>
      <div class="flex items-center gap-2.5">
        <div class="w-7 h-7 rounded-lg flex items-center justify-center bg-brand-400/14">
          <i class="ri-slideshow-line text-[14px] text-brand-500" />
        </div>
        <div>
          <div class="fs-body font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ $t('workchat.generation.modal.pptTitle') }}</div>
          <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ $t('workchat.generation.modal.pptIntro') }}</div>
        </div>
      </div>
    </template>

    <div class="space-y-3">
      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2">
          <i class="ri-edit-line text-[12px] text-brand-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.pptRequest') }}</span>
          <div class="flex-1" />
          <span class="text-[9px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ requirement.length }} {{ $t('workchat.input.characters') }}</span>
        </div>
        <textarea
          v-model="requirement"
          :placeholder="$t('workchat.generation.modal.pptPlaceholder')"
          rows="3"
          class="w-full px-3 py-2 rounded-lg text-[12px] outline-none resize-none leading-relaxed transition-colors"
          :class="isDark
            ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim/50 focus:border-brand-400/40'
            : 'bg-white border border-bdrF text-lt-sub placeholder-lt-aux/40 focus:border-brand-400'"
        />
      </div>

      <ReferenceContextList
        :items="sourceItems"
        :is-dark="isDark"
        :title="$t('workchat.extras.generation.selectedSources')"
        :empty-text="settings.mode !== 'cloud' ? $t('workchat.extras.generation.ppt.localReferenceHint') : $t('workchat.extras.generation.ppt.topicOnly')"
        accent-class="text-brand-400"
      />

      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-3">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center"
            :class="settings.enableWebSearch ? (isDark ? 'bg-brand-400/12 text-brand-400' : 'bg-brand-50 text-brand-600') : (isDark ? 'bg-d0 text-wt-dim' : 'bg-white text-lt-aux')">
            <i class="ri-global-line text-[15px]" />
          </div>
          <div class="flex-1 min-w-0">
            <div class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.form.webSupplementHint') }}</div>
            <div class="text-[9px] mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
              {{ settings.mode === 'cloud' ? $t('workchat.extras.generation.ppt.cloudWebHint') : $t('workchat.extras.generation.ppt.localWebHint') }}
            </div>
          </div>
          <button @click="settings.enableWebSearch = !settings.enableWebSearch"
            class="w-9 h-5 rounded-full relative transition-colors shrink-0"
            :class="settings.enableWebSearch ? 'bg-brand-500' : (isDark ? 'bg-d4' : 'bg-l4')">
            <span class="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform"
              :style="{ transform: settings.enableWebSearch ? 'translateX(16px)' : 'translateX(0)' }" />
          </button>
        </div>
      </div>

      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2.5">
          <i class="ri-cloud-line text-[12px] text-brand-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.form.mode') }}</span>
        </div>
        <OptionSelector
          :model-value="settings.mode"
          :options="modeOptions"
          :is-dark="isDark"
          default-accent="brand"
          @update:model-value="setMode"
        />
      </div>

      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2.5">
          <i class="ri-stack-line text-[12px] text-brand-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.presentationScene') }}</span>
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          <button v-for="scene in scenes" :key="scene.id" @click="settings.scene = scene.id"
            class="rounded-lg p-2 text-left transition-all"
            :class="settings.scene === scene.id
              ? (isDark ? 'bg-brand-400/10 border border-brand-400/30' : 'bg-brand-50 border border-brand-200')
              : (isDark ? 'border border-d4 hover:border-brand-400/20 bg-d0' : 'border border-bdrF hover:border-brand-200 bg-white')">
            <div class="flex items-center gap-1.5 mb-0.5">
              <i :class="[scene.icon + ' text-[11px]', settings.scene === scene.id ? (isDark ? 'text-brand-400' : 'text-brand-500') : (isDark ? 'text-wt-dim' : 'text-lt-aux')]" />
              <span class="text-[11px] font-bold" :class="settings.scene === scene.id ? (isDark ? 'text-brand-400' : 'text-brand-500') : (isDark ? 'text-wt-sub' : 'text-lt-sub')">{{ scene.title }}</span>
            </div>
            <p class="text-[9px] leading-tight" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ scene.desc }}</p>
          </button>
        </div>
      </div>

      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2.5">
          <i class="ri-file-copy-line text-[12px] text-emerald-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.outputFormat') }}</span>
        </div>
        <OptionSelector
          :model-value="currentFormat"
          :options="formatOptions"
          :is-dark="isDark"
          size="comfortable"
          @update:model-value="setFormat"
        />
      </div>

      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2.5">
          <i class="ri-palette-line text-[12px] text-purple-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.form.style') }}</span>
          <span class="ctx-pill text-[8px] ml-auto" :class="isDark ? 'bg-d0 text-wt-dim border border-bdr' : 'bg-white text-lt-aux border border-bdrF'">
            {{ currentFormat.toUpperCase() }}
          </span>
        </div>
        <select
          v-model="settings.stylePreset"
          class="w-full h-9 px-2.5 rounded-lg text-[12px] outline-none transition-colors"
          :class="isDark
            ? 'bg-d0 border border-d4 text-wt-sub focus:border-brand-400/40'
            : 'bg-white border border-bdrF text-lt-sub focus:border-brand-400'"
        >
          <option v-for="style in styleOptions" :key="style.value" :value="style.value">
            {{ style.label }} · {{ style.category }}
          </option>
        </select>
        <p v-if="selectedStyleDescription" class="mt-1.5 text-[9px] leading-relaxed" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
          {{ selectedStyleDescription }}
        </p>
        <textarea
          v-model="settings.customPrompt"
          rows="2"
          :placeholder="$t('workchat.generation.modal.pptPreference')"
          class="mt-2 w-full px-3 py-2 rounded-lg text-[11px] outline-none resize-none leading-relaxed transition-colors"
          :class="isDark
            ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim/50 focus:border-brand-400/40'
            : 'bg-white border border-bdrF text-lt-sub placeholder-lt-aux/40 focus:border-brand-400'"
        />
      </div>

      <div class="rounded-xl p-3" :class="isDark ? 'bg-d2 border border-bdr/50' : 'bg-l2 border border-bdrF/50'">
        <div class="flex items-center gap-2 mb-2">
          <i class="ri-hashtag text-[12px] text-brand-400" />
          <span class="text-[11px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.generation.modal.pageCount') }}</span>
          <div class="flex-1" />
          <span class="text-[13px] font-mono font-bold rounded-md px-1.5 py-0.5 min-w-[36px] text-center"
            :class="isDark ? 'text-brand-400 bg-d0' : 'text-brand-600 bg-white'">{{ settings.pages || 12 }}</span>
        </div>
        <input v-model.number="settings.pages" type="range" min="5" max="30" step="1" class="w-full accent-brand-400" />
        <div class="flex items-center justify-between mt-1.5">
          <span class="ctx-pill" :class="isDark ? 'text-wt-dim bg-d0 border border-bdr' : 'text-lt-aux bg-white border border-bdrF'" style="font-size:9px">{{ $t('workchat.generation.modal.shortPages') }}</span>
          <span class="ctx-pill" :class="isDark ? 'text-brand-400 bg-brand-400/8 border border-brand-400/15' : 'text-brand-600 bg-brand-50 border border-brand-100'" style="font-size:9px">{{ $t('workchat.generation.modal.standardPages') }}</span>
          <span class="ctx-pill" :class="isDark ? 'text-wt-dim bg-d0 border border-bdr' : 'text-lt-aux bg-white border border-bdrF'" style="font-size:9px">{{ $t('workchat.generation.modal.detailedPages') }}</span>
        </div>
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
        <button
          :disabled="!canSubmit"
          @click="handleSubmit"
          class="h-8 px-5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition-all"
          :class="canSubmit
            ? 'text-white bg-brand-500 hover:bg-brand-600 shadow-[0_4px_14px_rgba(108,138,255,0.3)]'
            : (isDark ? 'bg-d4 text-wt-dim cursor-not-allowed' : 'bg-l4 text-lt-aux cursor-not-allowed')"> {{ $t('workchat.generation.form.start') }} <i class="ri-arrow-right-line text-[12px]" />
        </button>
      </div>
    </template>
  </MsModal>
</template>
