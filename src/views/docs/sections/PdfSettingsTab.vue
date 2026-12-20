<script setup>
import { t } from '@/i18n'
import { ref, computed } from 'vue'
import { pdfEngineOptions, uploadActionOptions, largePdfOptions, fallbackOptions } from './constant'
import './settingsControls.css'

const props = defineProps({
  model: { type: Object, required: true },
  isDark: { type: Boolean, default: false },
  pdfEnvironment: { type: Object, default: null },
  pdfEnvironmentStatusText: { type: String, default: '' },
  effectiveOcrProvider: { type: Object, default: null },
  enabledOcrProviders: { type: Array, default: () => [] },
  ocrProviderStatusText: { type: String, default: '' },
  pdfLocalParserInstallResult: { type: Object, default: null },
  installingPdfLocalParser: { type: Boolean, default: false },
})

const emit = defineEmits(['install-local-parser', 'open-ocr-settings'])

const openSelectKey = ref('')
function toggleSelect(key) { openSelectKey.value = openSelectKey.value === key ? '' : key }
function selectOption(field, value) { props.model[field] = value; openSelectKey.value = '' }
function selectorButtonClasses() { return ['compact-select__button', props.isDark ? 'compact-select__button--dark' : 'compact-select__button--light'] }
function selectorMenuClasses() { return ['compact-select__menu', props.isDark ? 'compact-select__menu--dark' : 'compact-select__menu--light'] }
function selectorOptionClasses(selected) { return ['compact-select__option', props.isDark ? 'compact-select__option--dark' : 'compact-select__option--light', selected ? 'compact-select__option--selected' : ''] }
function selectedOption(options, value) { const items = Array.isArray(options) ? options : options?.value || []; return items.find(o => o.value === value) || items[0] || {} }

const hasLocalText = computed(() => !!props.pdfEnvironment?.success)
const hasOcrProvider = computed(() => !!props.effectiveOcrProvider)
const currentPdfEngine = computed(() => props.model?.pdfEngine || 'auto')
const effectiveDraftOcrProviderId = computed(() => {
  const requested = String(props.model?.defaultOcrProvider || 'auto')
  if (requested === 'auto') return 'auto'
  return props.enabledOcrProviders.some(p => p.id === requested) ? requested : 'auto'
})
const draftOcrProvider = computed(() => {
  const selected = effectiveDraftOcrProviderId.value
  if (selected !== 'auto') return props.enabledOcrProviders.find(p => p.id === selected) || props.enabledOcrProviders[0] || null
  return props.enabledOcrProviders[0] || null
})
const selectedOcrProviderType = computed(() => String(draftOcrProvider.value?.type || '').toLowerCase())
const draftOcrProviderStatusText = computed(() => {
  if (!props.enabledOcrProviders.length) return props.ocrProviderStatusText
  const requested = String(props.model?.defaultOcrProvider || 'auto')
  const selected = effectiveDraftOcrProviderId.value
  const selectedProvider = selected === 'auto' ? null : props.enabledOcrProviders.find(p => p.id === selected)
  if (selectedProvider) return t('knowledge.docs.sections.pdf-settings-tab.currently-using') + (selectedProvider.name || selectedProvider.type)
  if (requested !== 'auto' && draftOcrProvider.value) return t('knowledge.docs.sections.pdf-settings-tab.the-previous-selection-is-unavailable-using-this-inste') + (draftOcrProvider.value.name || draftOcrProvider.value.type)
  return draftOcrProvider.value ? t('knowledge.docs.sections.pdf-settings-tab.follow-current-ocr') + (draftOcrProvider.value.name || draftOcrProvider.value.type) : props.ocrProviderStatusText
})
const missingLocalParser = computed(() => ['PYMUPDF_NOT_INSTALLED', 'PYPDF_NOT_INSTALLED'].includes(props.pdfEnvironment?.code))
const canInstallLocalParser = computed(() => missingLocalParser.value)
const showOcrProviderSelect = computed(() => hasOcrProvider.value && currentPdfEngine.value !== 'local_fast')
const showOcrSetupPrompt = computed(() => !hasOcrProvider.value && (currentPdfEngine.value !== 'local_fast' || !hasLocalText.value))
const showLargePdfMode = computed(() => hasOcrProvider.value && currentPdfEngine.value !== 'local_fast')
const showMissingLocalFallback = computed(() => currentPdfEngine.value === 'auto' && !hasLocalText.value && hasOcrProvider.value)
const showFullDocumentOcrToggle = computed(() => hasOcrProvider.value && currentPdfEngine.value !== 'local_fast')
const showPaddleFallbackToggle = computed(() => showFullDocumentOcrToggle.value && selectedOcrProviderType.value === 'paddleocr')
const showOcrAdvancedToggles = computed(() => showFullDocumentOcrToggle.value || showPaddleFallbackToggle.value)
const localStatusBadge = computed(() => {
  if (hasLocalText.value) return t('knowledge.docs.sections.pdf-settings-tab.available')
  if (missingLocalParser.value) return t('knowledge.docs.sections.pdf-settings-tab.pymupdf-missing')
  if (props.pdfEnvironment?.code === 'PYTHON_NOT_FOUND') return t('knowledge.docs.sections.pdf-settings-tab.python-not-found')
  return t('knowledge.docs.sections.pdf-settings-tab.unavailable')
})
const recommendation = computed(() => {
  if (hasLocalText.value && hasOcrProvider.value) {
    return { title: t('knowledge.docs.sections.pdf-settings-tab.automatic-mode-is-recommended'), body: t('knowledge.docs.sections.pdf-settings-tab.read-the-text-layer-locally-first-use-ocr-for-scans-im'), tone: 'good', icon: 'ri-sparkling-2-line' }
  }
  if (!hasLocalText.value && hasOcrProvider.value) {
    return {
      title: t('knowledge.docs.sections.pdf-settings-tab.intelligent-document-processing-is-recommended'),
      body: missingLocalParser.value ? t('knowledge.docs.sections.pdf-settings-tab.python-was-found-but-pymupdf-is-missing-install-it-aut') : t('knowledge.docs.sections.pdf-settings-tab.local-python-is-unavailable-but-an-ocr-provider-is-con'),
      tone: 'warn', icon: 'ri-scan-2-line'
    }
  }
  if (hasLocalText.value && !hasOcrProvider.value) {
    return { title: t('knowledge.docs.sections.pdf-settings-tab.fast-local-processing-is-available'), body: (props.ocrProviderStatusText || t('knowledge.docs.sections.pdf-settings-tab.ocr-provider-is-currently-unavailable')) + t('knowledge.docs.sections.pdf-settings-tab.text-based-pdfs-can-still-be-processed-scans-image-pag'), tone: 'warn', icon: 'ri-file-text-line' }
  }
  return { title: t('knowledge.docs.sections.pdf-settings-tab.an-available-ocr-provider-is-required'), body: t('knowledge.docs.sections.pdf-settings-tab.no-local-text-layer-environment-is-available-and') + (props.ocrProviderStatusText || t('knowledge.docs.sections.pdf-settings-tab.no-ocr-provider-is-available')) + t('knowledge.docs.sections.pdf-settings-tab.mineru-or-paddleocr-is-recommended-for-most-users'), tone: 'danger', icon: 'ri-error-warning-line' }
})
const ocrProviderOptions = computed(() => [
  { value: 'auto', icon: 'ri-route-line', title: t('knowledge.docs.sections.pdf-settings-tab.select-automatically'), desc: props.enabledOcrProviders.length ? t('knowledge.docs.sections.pdf-settings-tab.follow-the-provider-currently-enabled-in-ocr-settings') : t('knowledge.docs.sections.pdf-settings-tab.no-providers-available-enable-one-in-ocr-model-setting') },
  ...props.enabledOcrProviders.map(p => ({ value: p.id, icon: String(p.type||'').toLowerCase() === 'mineru' ? 'ri-gemini-line' : 'ri-scan-2-line', title: p.name || p.type || t('knowledge.docs.sections.pdf-settings-tab.unnamed-provider'), desc: (p.type || 'OCR') + t('knowledge.docs.sections.pdf-settings-tab.enabled') }))
])
function toneClasses(tone) {
  if (tone === 'good') return props.isDark ? 'border-emerald-400/20 bg-emerald-400/8 text-emerald-300' : 'border-emerald-200 bg-emerald-50 text-emerald-700'
  if (tone === 'danger') return props.isDark ? 'border-red-400/20 bg-red-400/8 text-red-300' : 'border-red-200 bg-red-50 text-red-700'
  return props.isDark ? 'border-amber-400/20 bg-amber-400/8 text-amber-300' : 'border-amber-200 bg-amber-50 text-amber-700'
}

defineExpose({ effectiveDraftOcrProviderId })
</script>

<template>
      <div class="space-y-4">
        <div class="rounded-lg border p-3" :class="toneClasses(recommendation.tone)">
          <div class="flex items-start gap-2.5">
            <i :class="[recommendation.icon, 'text-[15px] mt-0.5 shrink-0']" />
            <div class="min-w-0">
              <div class="text-[12px] font-semibold">{{ recommendation.title }}</div>
              <div class="text-[11px] leading-relaxed mt-1 opacity-90">
                {{ recommendation.body }}
              </div>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div
            class="rounded-lg border p-3"
            :class="isDark ? 'border-bdr bg-d3' : 'border-bdrF bg-l3'"
          >
            <div class="flex items-center justify-between gap-2">
              <div
                class="text-[11px] font-semibold"
                :class="isDark ? 'text-wt-main' : 'text-lt-main'"
              >
                {{ $t('knowledge.docs.sections.pdf-settings-tab.fast-local-processing') }}
              </div>
              <span
                class="text-[9.5px] px-1.5 py-0.5 rounded"
                :class="
                  hasLocalText
                    ? isDark
                      ? 'bg-emerald-400/10 text-emerald-300'
                      : 'bg-emerald-50 text-emerald-600'
                    : isDark
                      ? 'bg-amber-400/10 text-amber-300'
                      : 'bg-amber-50 text-amber-700'
                "
              >
                {{ localStatusBadge }}
              </span>
            </div>
            <div
              class="text-[10.5px] leading-relaxed mt-1.5"
              :class="isDark ? 'text-wt-dim' : 'text-lt-aux'"
            >
              {{ pdfEnvironmentStatusText }}
            </div>
            <div v-if="canInstallLocalParser" class="mt-2 flex items-center justify-between gap-2">
              <span class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'"
                >{{ $t('knowledge.docs.sections.pdf-settings-tab.pymupdf-will-be-installed-using-the-alibaba-cloud-pypi') }}</span
              >
              <button
                type="button"
                :disabled="installingPdfLocalParser"
                class="local-install-btn"
                :class="isDark ? 'local-install-btn--dark' : 'local-install-btn--light'"
                @click="emit('install-local-parser')"
              >
                <i
                  :class="
                    installingPdfLocalParser
                      ? 'ri-loader-4-line animate-spin'
                      : 'ri-download-cloud-2-line'
                  "
                />
                {{ installingPdfLocalParser ? t('knowledge.docs.sections.pdf-settings-tab.installing') : t('knowledge.docs.sections.pdf-settings-tab.install-automatically') }}
              </button>
            </div>
            <div
              v-if="pdfLocalParserInstallResult"
              class="mt-2 text-[10px] leading-relaxed"
              :class="
                pdfLocalParserInstallResult.success
                  ? isDark
                    ? 'text-emerald-300'
                    : 'text-emerald-600'
                  : isDark
                    ? 'text-red-300'
                    : 'text-red-600'
              "
            >
              {{
                pdfLocalParserInstallResult.success
                  ? t('knowledge.docs.sections.pdf-settings-tab.installation-complete-fast-local-processing-has-been-c')
                  : pdfLocalParserInstallResult.error || t('knowledge.docs.sections.pdf-settings-tab.installation-failed-check-the-pip-output')
              }}
            </div>
          </div>
          <div
            class="rounded-lg border p-3"
            :class="isDark ? 'border-bdr bg-d3' : 'border-bdrF bg-l3'"
          >
            <div class="flex items-center justify-between gap-2">
              <div
                class="text-[11px] font-semibold"
                :class="isDark ? 'text-wt-main' : 'text-lt-main'"
              >
                {{ $t('knowledge.docs.sections.pdf-settings-tab.intelligent-document-processing') }}
              </div>
              <span
                class="text-[9.5px] px-1.5 py-0.5 rounded"
                :class="
                  hasOcrProvider
                    ? isDark
                      ? 'bg-emerald-400/10 text-emerald-300'
                      : 'bg-emerald-50 text-emerald-600'
                    : isDark
                      ? 'bg-amber-400/10 text-amber-300'
                      : 'bg-amber-50 text-amber-700'
                "
              >
                {{ hasOcrProvider ? t('knowledge.docs.sections.pdf-settings-tab.available') : t('knowledge.docs.sections.pdf-settings-tab.not-configured') }}
              </span>
            </div>
            <div
              class="text-[10.5px] leading-relaxed mt-1.5"
              :class="hasOcrProvider ? (isDark ? 'text-wt-dim' : 'text-lt-aux') : 'text-amber-500'"
            >
              {{ ocrProviderStatusText }}
            </div>
          </div>
        </div>

        <div class="settings-selector-grid">
          <div class="compact-select">
            <div class="compact-select__label" :class="isDark ? 'text-wt-main' : 'text-lt-main'">
              {{ $t('knowledge.docs.sections.pdf-settings-tab.default-processing-strategy') }}
            </div>
            <button
              type="button"
              :class="selectorButtonClasses()"
              @click="toggleSelect('pdfEngine')"
            >
              <span class="compact-select__icon"
                ><i :class="selectedOption(pdfEngineOptions, model.pdfEngine).icon"
              /></span>
              <span class="compact-select__content">
                <span class="compact-select__title">{{
                  selectedOption(pdfEngineOptions, model.pdfEngine).title
                }}</span>
                <span class="compact-select__desc">{{
                  selectedOption(pdfEngineOptions, model.pdfEngine).desc
                }}</span>
              </span>
              <i
                class="ri-arrow-down-s-line compact-select__arrow"
                :class="{ 'compact-select__arrow--open': openSelectKey === 'pdfEngine' }"
              />
            </button>
            <div v-if="openSelectKey === 'pdfEngine'" :class="selectorMenuClasses()">
              <button
                v-for="option in pdfEngineOptions"
                :key="option.value"
                type="button"
                :class="selectorOptionClasses(model.pdfEngine === option.value)"
                @click="selectOption('pdfEngine', option.value)"
              >
                <span class="compact-select__icon"><i :class="option.icon" /></span>
                <span class="compact-select__content">
                  <span class="compact-select__title">{{ option.title }}</span>
                  <span class="compact-select__desc">{{ option.desc }}</span>
                </span>
                <i
                  v-if="model.pdfEngine === option.value"
                  class="ri-check-line compact-select__check"
                />
              </button>
            </div>
          </div>

          <div class="compact-select">
            <div class="compact-select__label" :class="isDark ? 'text-wt-main' : 'text-lt-main'">
              {{ $t('knowledge.docs.sections.pdf-settings-tab.after-upload') }}
            </div>
            <button
              type="button"
              :class="selectorButtonClasses()"
              @click="toggleSelect('uploadAction')"
            >
              <span class="compact-select__icon"
                ><i :class="selectedOption(uploadActionOptions, model.uploadAction).icon"
              /></span>
              <span class="compact-select__content">
                <span class="compact-select__title">{{
                  selectedOption(uploadActionOptions, model.uploadAction).title
                }}</span>
                <span class="compact-select__desc">{{
                  selectedOption(uploadActionOptions, model.uploadAction).desc
                }}</span>
              </span>
              <i
                class="ri-arrow-down-s-line compact-select__arrow"
                :class="{ 'compact-select__arrow--open': openSelectKey === 'uploadAction' }"
              />
            </button>
            <div v-if="openSelectKey === 'uploadAction'" :class="selectorMenuClasses()">
              <button
                v-for="option in uploadActionOptions"
                :key="option.value"
                type="button"
                :class="selectorOptionClasses(model.uploadAction === option.value)"
                @click="selectOption('uploadAction', option.value)"
              >
                <span class="compact-select__icon"><i :class="option.icon" /></span>
                <span class="compact-select__content">
                  <span class="compact-select__title">{{ option.title }}</span>
                  <span class="compact-select__desc">{{ option.desc }}</span>
                </span>
                <i
                  v-if="model.uploadAction === option.value"
                  class="ri-check-line compact-select__check"
                />
              </button>
            </div>
          </div>

          <div v-if="showOcrProviderSelect" class="compact-select">
            <div class="compact-select__label" :class="isDark ? 'text-wt-main' : 'text-lt-main'">
              {{ $t('knowledge.docs.sections.pdf-settings-tab.ocr-provider') }}
            </div>
            <button
              type="button"
              :class="selectorButtonClasses()"
              @click="toggleSelect('defaultOcrProvider')"
            >
              <span class="compact-select__icon"
                 ><i :class="selectedOption(ocrProviderOptions, effectiveDraftOcrProviderId).icon"
              /></span>
              <span class="compact-select__content">
                <span class="compact-select__title">{{
                  selectedOption(ocrProviderOptions, effectiveDraftOcrProviderId).title
                }}</span>
                <span class="compact-select__desc">{{ draftOcrProviderStatusText }}</span>
              </span>
              <i
                class="ri-arrow-down-s-line compact-select__arrow"
                :class="{ 'compact-select__arrow--open': openSelectKey === 'defaultOcrProvider' }"
              />
            </button>
            <div v-if="openSelectKey === 'defaultOcrProvider'" :class="selectorMenuClasses()">
              <button
                v-for="option in ocrProviderOptions"
                :key="option.value"
                type="button"
                :class="selectorOptionClasses(effectiveDraftOcrProviderId === option.value)"
                @click="selectOption('defaultOcrProvider', option.value)"
              >
                <span class="compact-select__icon"><i :class="option.icon" /></span>
                <span class="compact-select__content">
                  <span class="compact-select__title">{{ option.title }}</span>
                  <span class="compact-select__desc">{{ option.desc }}</span>
                </span>
                <i
                  v-if="effectiveDraftOcrProviderId === option.value"
                  class="ri-check-line compact-select__check"
                />
              </button>
            </div>
            <div class="compact-select__meta">
              <span
                :class="
                  effectiveOcrProvider ? (isDark ? 'text-wt-dim' : 'text-lt-aux') : 'text-amber-400'
                "
              >
                {{ effectiveOcrProvider ? t('knowledge.docs.sections.pdf-settings-tab.intelligent-document-processing-is-enabled') : t('knowledge.docs.sections.pdf-settings-tab.configure-an-available-provider-first') }}
              </span>
              <button
                type="button"
                @click="emit('open-ocr-settings')"
                :class="
                  isDark
                    ? 'text-brand-400 hover:text-brand-300'
                    : 'text-brand-500 hover:text-brand-600'
                "
              >
                {{ $t('knowledge.docs.sections.pdf-settings-tab.configure') }}
              </button>
            </div>
          </div>
          <div
            v-else-if="showOcrSetupPrompt"
            class="settings-action-card compact-select--wide"
            :class="isDark ? 'settings-action-card--dark' : 'settings-action-card--light'"
          >
            <div class="min-w-0">
              <div class="settings-action-card__title">{{ $t('knowledge.docs.sections.pdf-settings-tab.ocr-provider-unavailable') }}</div>
              <div class="settings-action-card__desc">
                {{
                  ocrProviderStatusText ||
                  t('knowledge.docs.sections.pdf-settings-tab.enable-mineru-or-paddleocr-for-scans-image-pages-compl')
                }}
              </div>
            </div>
            <button
              type="button"
              class="settings-action-card__button"
              :class="
                isDark
                  ? 'settings-action-card__button--dark'
                  : 'settings-action-card__button--light'
              "
              @click="emit('open-ocr-settings')"
            >
              {{ $t('knowledge.docs.sections.pdf-settings-tab.configure') }}
            </button>
          </div>

          <div v-if="showLargePdfMode" class="compact-select">
            <div class="compact-select__label" :class="isDark ? 'text-wt-main' : 'text-lt-main'">
              {{ $t('knowledge.docs.sections.pdf-settings-tab.large-pdf-conversation-strategy') }}
            </div>
            <button
              type="button"
              :class="selectorButtonClasses()"
              @click="toggleSelect('largePdfMode')"
            >
              <span class="compact-select__icon"
                ><i :class="selectedOption(largePdfOptions, model.largePdfMode).icon"
              /></span>
              <span class="compact-select__content">
                <span class="compact-select__title">{{
                  selectedOption(largePdfOptions, model.largePdfMode).title
                }}</span>
                <span class="compact-select__desc">{{
                  selectedOption(largePdfOptions, model.largePdfMode).desc
                }}</span>
              </span>
              <i
                class="ri-arrow-down-s-line compact-select__arrow"
                :class="{ 'compact-select__arrow--open': openSelectKey === 'largePdfMode' }"
              />
            </button>
            <div v-if="openSelectKey === 'largePdfMode'" :class="selectorMenuClasses()">
              <button
                v-for="option in largePdfOptions"
                :key="option.value"
                type="button"
                :class="selectorOptionClasses(model.largePdfMode === option.value)"
                @click="selectOption('largePdfMode', option.value)"
              >
                <span class="compact-select__icon"><i :class="option.icon" /></span>
                <span class="compact-select__content">
                  <span class="compact-select__title">{{ option.title }}</span>
                  <span class="compact-select__desc">{{ option.desc }}</span>
                </span>
                <i
                  v-if="model.largePdfMode === option.value"
                  class="ri-check-line compact-select__check"
                />
              </button>
            </div>
          </div>

          <div v-if="showMissingLocalFallback" class="compact-select compact-select--wide">
            <div class="compact-select__label" :class="isDark ? 'text-wt-main' : 'text-lt-main'">
              {{ $t('knowledge.docs.sections.pdf-settings-tab.when-local-processing-is-unavailable') }}
            </div>
            <button
              type="button"
              :class="selectorButtonClasses()"
              @click="toggleSelect('missingPythonFallback')"
            >
              <span class="compact-select__icon"
                ><i :class="selectedOption(fallbackOptions, model.missingPythonFallback).icon"
              /></span>
              <span class="compact-select__content">
                <span class="compact-select__title">{{
                  selectedOption(fallbackOptions, model.missingPythonFallback).title
                }}</span>
                <span class="compact-select__desc">{{
                  selectedOption(fallbackOptions, model.missingPythonFallback).desc
                }}</span>
              </span>
              <i
                class="ri-arrow-down-s-line compact-select__arrow"
                :class="{
                  'compact-select__arrow--open': openSelectKey === 'missingPythonFallback'
                }"
              />
            </button>
            <div v-if="openSelectKey === 'missingPythonFallback'" :class="selectorMenuClasses()">
              <button
                v-for="option in fallbackOptions"
                :key="option.value"
                type="button"
                :class="selectorOptionClasses(model.missingPythonFallback === option.value)"
                @click="selectOption('missingPythonFallback', option.value)"
              >
                <span class="compact-select__icon"><i :class="option.icon" /></span>
                <span class="compact-select__content">
                  <span class="compact-select__title">{{ option.title }}</span>
                  <span class="compact-select__desc">{{ option.desc }}</span>
                </span>
                <i
                  v-if="model.missingPythonFallback === option.value"
                  class="ri-check-line compact-select__check"
                />
              </button>
            </div>
          </div>
        </div>

        <div v-if="showOcrAdvancedToggles" class="space-y-2">
          <label
            v-if="showFullDocumentOcrToggle"
            class="flex items-start gap-2 text-[12px]"
            :class="isDark ? 'text-wt-sub' : 'text-lt-sub'"
          >
            <input v-model="model.allowFullDocumentOcr" type="checkbox" class="mt-0.5" />
            <span>{{ $t('knowledge.docs.sections.pdf-settings-tab.allow-intelligent-processing-of-the-entire-pdf-in-the') }}</span>
          </label>
          <label
            v-if="showPaddleFallbackToggle"
            class="flex items-start gap-2 text-[12px]"
            :class="isDark ? 'text-wt-sub' : 'text-lt-sub'"
          >
            <input
              v-model="model.allowPaddleFullDocumentForPageRanges"
              type="checkbox"
              class="mt-0.5"
            />
            <span>{{ $t('knowledge.docs.sections.pdf-settings-tab.allow-paddleocr-to-process-the-full-document-and-reuse') }}</span>
          </label>
        </div>
      </div>
</template>
