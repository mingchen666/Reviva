<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useAppStore } from '@/stores/app'
import { useWikiStore } from '@/stores/wiki'
import { useMessage } from '@/components/MsMessage/useMessage'
import mineruIcon from '@/assets/ocr/mineru.ico'
import paddleocrIcon from '@/assets/ocr/paddleocr.ico'
import { t } from '@/i18n'
import {
  isOcrProviderConfigured, isOcrProviderEnabled, isOcrServiceUrl, isSupportedOcrProvider, isUsableOcrProvider,
  ocrApiKey, paddleEndpointType as detectPaddleEndpoint, storedOcrProvider,
} from '@/utils/ocrProviders'

const appStore = useAppStore()
const wikiStore = useWikiStore()
const msg = useMessage()
const copy = (key, params) => t(`settings.ocr.${key}`, params)

const isDark = computed(() => appStore.isDark)
const activeType = ref('mineru')
const loading = ref(false)
const saving = ref(false)
const loaded = ref(false)
const busy = computed(() => loading.value || saving.value)
const locked = computed(() => busy.value || !loaded.value)
const selectorOpen = ref(false)
const showApiKey = ref(false)
const error = ref('')
let notification

const PADDLE_DEFAULT_URL = 'https://paddleocr.aistudio-app.com/api/v2/ocr/jobs'
const PADDLE_DEFAULT_MODEL = 'PaddleOCR-VL-1.6'
const PADDLE_OPTION_KEYS = [
  { key: 'useDocOrientationClassify', translationKey: 'orientation' },
  { key: 'useDocUnwarping', translationKey: 'unwarping' },
  { key: 'useLayoutDetection', translationKey: 'layout' },
  { key: 'useChartRecognition', translationKey: 'chart' },
  { key: 'prettifyMarkdown', translationKey: 'markdown' },
  { key: 'visualize', translationKey: 'visualize' },
]
const paddleOptions = computed(() => PADDLE_OPTION_KEYS.map(option => ({
  key: option.key,
  label: copy(`options.${option.translationKey}.label`),
  desc: copy(`options.${option.translationKey}.description`),
})))

const SERVICES = [
  {
    type: 'mineru',
    name: 'MinerU',
    icon: mineruIcon,
    accent: '#6C8AFF',
    urlPlaceholder: 'https://mineru.net',
  },
  {
    type: 'paddleocr',
    name: 'PaddleOCR',
    icon: paddleocrIcon,
    accent: '#10B981',
    urlPlaceholder: PADDLE_DEFAULT_URL,
  },
]

const forms = reactive({
  mineru: createForm('mineru'),
  paddleocr: createForm('paddleocr'),
})

const activeService = computed(() => SERVICES.find(item => item.type === activeType.value) || SERVICES[0])
const activeForm = computed(() => forms[activeType.value])
const enabledService = computed(() => {
  const provider = wikiStore.ocrProviders.find(isUsableOcrProvider)
  return SERVICES.find(service => service.type === provider?.type.toLowerCase())
})
const canDisable = computed(() => wikiStore.ocrProviders.some(item => isSupportedOcrProvider(item) && isOcrProviderEnabled(item)))
const activeStatus = computed(() => providerStatus(activeType.value))
const showPaddleOptions = computed(() => activeType.value === 'paddleocr')
const paddleEndpointType = computed(() => detectPaddleEndpoint(activeForm.value?.base_url))
const paddleEndpointNote = computed(() => {
  if (paddleEndpointType.value === 'jobs') return copy('endpoint.jobs')
  if (paddleEndpointType.value === 'layout-parsing') return copy('endpoint.layoutParsing')
  return copy('endpoint.invalid')
})
const statusText = computed(() => {
  if (enabledService.value) return copy('page.activeProvider', { provider: enabledService.value.name })
  return copy('messages.remoteDisabled')
})
const saveButtonText = computed(() => saving.value ? copy('page.saving') : copy('page.save'))

function serviceText(service, field) {
  return copy(`providers.${service.type}.${field}`)
}

onMounted(loadProviders)

function defaultBaseUrl(type) {
  if (type === 'mineru') return 'https://mineru.net'
  if (type === 'paddleocr') return PADDLE_DEFAULT_URL
  return ''
}

function defaultPaddleConfig() {
  return {
    useDocOrientationClassify: false,
    useDocUnwarping: false,
    useLayoutDetection: true,
    useChartRecognition: false,
    prettifyMarkdown: true,
    visualize: false,
  }
}

function createForm(type, provider) {
  const config = provider?.config || {}
  return {
    id: provider?.id || '',
    base_url: provider?.base_url?.trim() || defaultBaseUrl(type),
    api_key_ref: ocrApiKey(provider),
    model: type === 'paddleocr'
      ? String(config.model || config.modelId || config.model_id || PADDLE_DEFAULT_MODEL).trim() || PADDLE_DEFAULT_MODEL
      : '',
    paddle: pickPaddleConfig(config),
  }
}

function clearFeedback() {
  notification?.close?.()
  notification = undefined
  error.value = ''
}

async function loadProviders() {
  if (busy.value) return
  loading.value = true
  showApiKey.value = false
  selectorOpen.value = false
  clearFeedback()
  try {
    const providers = await wikiStore.loadOcrProviders()
    for (const { type } of SERVICES) {
      forms[type] = createForm(type, storedOcrProvider(providers, type))
    }
    activeType.value = enabledService.value?.type || activeType.value
    loaded.value = true
  } catch (err) {
    error.value = err.message || copy('messages.loadFailed')
  } finally {
    loading.value = false
  }
}

function chooseProvider(type) {
  if (locked.value || !forms[type]) return
  activeType.value = type
  showApiKey.value = false
  selectorOpen.value = false
  clearFeedback()
}

function providerStatus(type) {
  const saved = storedOcrProvider(wikiStore.ocrProviders, type)
  if (JSON.stringify(forms[type]) !== JSON.stringify(createForm(type, saved))) return 'pending'
  if (enabledService.value?.type === type) return 'active'
  return isOcrProviderConfigured(saved) ? 'configured' : 'needsSetup'
}

function defaultConfig(type) {
  if (type === 'mineru') {
    if (forms.mineru.id) return {}
    return {
      model_version: 'vlm',
      language: 'ch',
      is_ocr: true,
      enable_formula: true,
      enable_table: true,
      fileUrlsEndpoint: '/api/v4/file-urls/batch',
      extractResultsEndpoint: '/api/v4/extract-results/batch',
      pollIntervalMs: 5000,
      maxPolls: 120,
    }
  }
  const paddle = forms.paddleocr?.paddle || defaultPaddleConfig()
  return {
    model: String(forms.paddleocr?.model || PADDLE_DEFAULT_MODEL).trim() || PADDLE_DEFAULT_MODEL,
    optionalPayload: {
      useDocOrientationClassify: !!paddle.useDocOrientationClassify,
      useDocUnwarping: !!paddle.useDocUnwarping,
      useLayoutDetection: !!paddle.useLayoutDetection,
      useChartRecognition: !!paddle.useChartRecognition,
      prettifyMarkdown: !!paddle.prettifyMarkdown,
      visualize: !!paddle.visualize,
    },
    ...(!forms.paddleocr.id && { pollIntervalMs: 5000, maxPolls: 120 }),
  }
}

function pickPaddleConfig(config) {
  const defaults = defaultPaddleConfig()
  const source = { ...config, ...(config.optionalPayload || config.optional_payload || {}) }
  return Object.fromEntries(
    Object.keys(defaults).map(key => [key, source[key] ?? defaults[key]])
  )
}

function buildPayload(type) {
  const form = forms[type]
  const service = activeService.value
  if (!isOcrServiceUrl(form.base_url)) throw new Error(copy('validation.serviceUrlRequired', { provider: service.name }))
  if (type === 'mineru' && !form.api_key_ref.trim()) {
    throw new Error(copy('validation.apiKeyRequired', { provider: service.name }))
  }
  if (type === 'paddleocr' && paddleEndpointType.value === 'unsupported') {
    throw new Error(copy('validation.unsupportedEndpoint'))
  }
  return {
    id: form.id || undefined,
    type,
    base_url: form.base_url.trim(),
    api_key_ref: form.api_key_ref.trim(),
    config: defaultConfig(type),
  }
}

async function applyProvider(type) {
  if (locked.value) return
  saving.value = true
  selectorOpen.value = false
  clearFeedback()
  try {
    const saved = await wikiStore.saveOcrProvider(type === null ? null : buildPayload(type))
    if (type !== null) forms[type] = createForm(type, saved)
    notification = msg.success(type === null
      ? copy('messages.remoteDisabled')
      : copy('messages.providerSet', { provider: activeService.value.name }))
    showApiKey.value = false
  } catch (err) {
    error.value = err.message || copy('messages.saveFailed')
    notification = msg.error(error.value)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="ocr-page max-w-6xl mx-auto px-4 lg:px-6 py-4 space-y-4">
    <div
      class="rounded-xl p-3 flex items-start gap-2.5"
      :class="isDark ? 'bg-emerald-400/6 border border-emerald-400/20' : 'bg-emerald-50/60 border border-emerald-100'">
      <i class="ri-scan-2-line text-emerald-400 text-[14px] mt-[1px] shrink-0" />
      <div class="flex-1 min-w-0">
        <div class="text-[12px] font-semibold mb-0.5" :class="isDark ? 'text-emerald-400' : 'text-emerald-600'">
          {{ copy('page.title') }}
        </div>
        <p class="text-[11px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
          {{ copy('page.description') }}
        </p>
      </div>
      <button
        class="h-8 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
        :class="isDark ? 'bg-d0 text-wt-sub hover:text-wt-main border border-d4' : 'bg-white text-lt-sub hover:text-lt-main border border-emerald-100'"
        :disabled="busy"
        @click="loadProviders">
        <i class="ri-refresh-line text-[12px]" />
        {{ copy('page.refresh') }}
      </button>
    </div>

    <div
      v-if="error"
      class="rounded-lg px-3 py-2 flex items-center gap-2 text-[11px]"
      :class="isDark ? 'bg-red-400/8 text-red-300 border border-red-400/20' : 'bg-red-50 text-red-600 border border-red-100'">
      <i class="ri-error-warning-line text-[13px]" />
      <span>{{ error }}</span>
    </div>

    <section class="rounded-xl p-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center justify-between gap-3 mb-4">
        <div class="min-w-0">
          <div class="section-title mb-1" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('page.currentProvider') }}</div>
          <div class="text-[11px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
            {{ loaded ? statusText : copy(loading ? 'page.loading' : 'messages.loadFailed') }}
          </div>
        </div>
        <span
          v-if="loaded"
          class="status-pill shrink-0"
          :class="enabledService
            ? (isDark ? 'bg-emerald-400/8 text-emerald-400 border border-emerald-400/20' : 'bg-emerald-50 text-emerald-600 border border-emerald-100')
            : (isDark ? 'bg-d0 text-wt-dim border border-d4' : 'bg-l2 text-lt-aux border border-bdrF')">
          <span class="status-dot" :class="enabledService ? 'bg-emerald-400' : (isDark ? 'bg-wt-dim' : 'bg-lt-aux')" />
          {{ enabledService ? copy('page.enabled') : copy('page.disabled') }}
        </span>
      </div>

      <div class="provider-select-wrap">
        <button
          class="provider-select"
          :class="isDark ? 'is-dark' : 'is-light'"
          type="button"
          :aria-expanded="selectorOpen"
          :disabled="locked"
          @click="selectorOpen = !selectorOpen">
          <span class="provider-icon" :style="{ color: activeService.accent }">
            <img :src="activeService.icon" class="provider-logo" alt="">
         
          </span>
          <span class="provider-copy">
            <span class="provider-name">{{ activeService.name }}</span>
            <span class="provider-desc">{{ serviceText(activeService, 'headline') }} · {{ serviceText(activeService, 'description') }}</span>
          </span>
          <span class="provider-ready" :class="{ 'is-ready': activeStatus === 'configured' || activeStatus === 'active' }">
            {{ copy('page.' + activeStatus) }}
          </span>
          <i class="ri-arrow-down-s-line selector-arrow" :class="{ 'is-open': selectorOpen }" />
        </button>

        <div
          v-if="selectorOpen"
          class="provider-menu"
          :class="isDark ? 'is-dark' : 'is-light'">
          <button
            v-for="service in SERVICES"
            :key="service.type"
            class="provider-option"
            :class="{ 'is-active': activeType === service.type }"
            type="button"
            @click="chooseProvider(service.type)">
            <span class="provider-icon small" :style="{ color: service.accent }">
              <img :src="service.icon" class="provider-logo" alt="">
            </span>
            <span class="provider-copy">
              <span class="provider-name">{{ service.name }}</span>
              <span class="provider-desc">{{ serviceText(service, 'description') }}</span>
            </span>
            <span
              class="option-meta"
              :class="enabledService?.type === service.type ? 'is-current' : ''">
              {{ copy('page.' + providerStatus(service.type)) }}
            </span>
          </button>
        </div>
      </div>

      <fieldset class="mt-4 min-w-0 p-0 border-0 space-y-2.5" :disabled="locked" @input="clearFeedback">
        <label
          class="config-row"
          :class="isDark ? 'bg-d0/70 border border-d4' : 'bg-l2/70 border border-bdrF'">
          <i class="ri-link-m text-[14px] shrink-0" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <span class="field-label" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('fields.requestUrl') }}</span>
          <input
            v-model="activeForm.base_url"
            class="config-input"
            :class="isDark ? 'text-wt-sub placeholder:text-wt-dim' : 'text-lt-sub placeholder:text-lt-aux'"
            :placeholder="activeService.urlPlaceholder" />
        </label>
        <div
          v-if="showPaddleOptions"
          class="endpoint-note"
          :class="isDark ? 'bg-emerald-400/6 text-wt-aux border border-emerald-400/15' : 'bg-emerald-50/60 text-lt-aux border border-emerald-100'">
          <i class="ri-route-line text-emerald-400 text-[13px] shrink-0" />
          <span>
            {{ paddleEndpointNote }}
          </span>
        </div>

        <div
          class="config-row"
          :class="isDark ? 'bg-d0/70 border border-d4' : 'bg-l2/70 border border-bdrF'">
          <i class="ri-key-2-line text-[14px] shrink-0" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <span class="field-label" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('fields.apiKey') }}</span>
          <div class="config-input-wrap">
            <input
              v-model="activeForm.api_key_ref"
              autocomplete="off"
              spellcheck="false"
              :type="showApiKey ? 'text' : 'password'"
              class="config-input"
              :class="isDark ? 'text-wt-sub placeholder:text-wt-dim' : 'text-lt-sub placeholder:text-lt-aux'"
              :placeholder="showPaddleOptions ? copy('fields.optionalToken') : serviceText(activeService, 'keyPlaceholder')" />
            <button
              class="key-toggle"
              type="button"
              :title="showApiKey ? copy('fields.hideApiKey') : copy('fields.showApiKey')"
              :aria-label="showApiKey ? copy('fields.hideApiKey') : copy('fields.showApiKey')"
              :aria-pressed="showApiKey"
              @click="showApiKey = !showApiKey">
              <i :class="showApiKey ? 'ri-eye-off-line' : 'ri-eye-line'" />
            </button>
          </div>
        </div>

        <label
          v-if="showPaddleOptions"
          class="config-row"
          :class="isDark ? 'bg-d0/70 border border-d4' : 'bg-l2/70 border border-bdrF'">
          <i class="ri-cpu-line text-[14px] shrink-0" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <span class="field-label" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('fields.modelId') }}</span>
          <input
            v-model="activeForm.model"
            class="config-input"
            :class="isDark ? 'text-wt-sub placeholder:text-wt-dim' : 'text-lt-sub placeholder:text-lt-aux'"
            :placeholder="PADDLE_DEFAULT_MODEL" />
        </label>

        <div
          v-if="showPaddleOptions"
          class="rounded-xl p-3"
          :class="isDark ? 'bg-d0/70 border border-d4' : 'bg-l2/70 border border-bdrF'">
          <div class="flex items-center justify-between gap-2 mb-2.5">
            <div class="field-label wide" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('fields.parameters') }}</div>
            <div class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
              {{ copy('fields.payloadNote') }}
            </div>
          </div>
          <div class="paddle-options-grid">
            <label
              v-for="option in paddleOptions"
              :key="option.key"
              class="paddle-option"
              :class="[
                isDark ? 'hover:bg-white/3' : 'hover:bg-white/70',
                activeForm.paddle[option.key] ? 'is-on' : '',
              ]">
              <span class="option-copy">
                <span class="option-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ option.label }}</span>
                <span class="option-desc" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ option.desc }}</span>
              </span>
              <input v-model="activeForm.paddle[option.key]" class="sr-only" type="checkbox">
              <span class="option-toggle" :class="{ 'is-on': activeForm.paddle[option.key] }" />
            </label>
          </div>
        </div>
      </fieldset>

      <div
        class="mt-3 rounded-lg px-3 py-2 flex items-start gap-2"
        :class="isDark ? 'bg-brand-400/6 border border-brand-400/15' : 'bg-brand-50/60 border border-brand-100'">
        <i class="ri-information-line text-brand-400 text-[13px] mt-[1px] shrink-0" />
        <div class="text-[10.5px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
          {{ copy('usage') }}
        </div>
      </div>

      <div class="mt-4 pt-3 border-t flex items-center justify-between gap-3 flex-wrap" :class="isDark ? 'border-d4' : 'border-bdrF'">
        <button
          class="h-8 px-2.5 rounded-lg text-[11.5px] font-medium transition-colors disabled:opacity-50"
          :class="isDark ? 'text-wt-aux hover:text-red-300 hover:bg-red-400/8' : 'text-lt-aux hover:text-red-500 hover:bg-red-50'"
          type="button"
          :disabled="locked || !canDisable"
          @click="applyProvider(null)">
          {{ copy('page.disableRemote') }}
        </button>
        <div class="flex items-center gap-2">
          <button
            class="h-8 px-3 rounded-lg text-[12px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
            :class="isDark ? 'bg-d0 text-wt-sub hover:text-wt-main border border-d4' : 'bg-l2 text-lt-sub hover:text-lt-main border border-bdrF'"
            :disabled="busy"
            @click="loadProviders">
            <i class="ri-refresh-line text-[12px]" />
            {{ copy('page.reload') }}
          </button>
          <button
            class="h-8 px-3 rounded-lg text-[12px] font-semibold bg-brand-500 text-white hover:bg-brand-600 transition-colors disabled:opacity-50"
            :disabled="locked"
            @click="applyProvider(activeType)">
            <i class="ri-save-3-line text-[12px] mr-1" />
            {{ saveButtonText }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.section-title {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

.status-pill {
  min-height: 24px;
  padding: 0 9px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
}

.provider-select-wrap {
  position: relative;
}

.provider-select,
.provider-option {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  border-radius: 10px;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.provider-select {
  min-height: 62px;
  padding: 9px 10px;
  border: 1px solid transparent;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}

.provider-select.is-dark {
  color: #e8e8ed;
  background: rgba(14, 14, 18, 0.62);
  border-color: #353542;
}

.provider-select.is-light {
  color: #1a1a2e;
  background: #f7f7f6;
  border-color: #e2e1de;
}

.provider-select:hover {
  border-color: rgba(108, 138, 255, 0.36);
}

.provider-select:focus-visible {
  outline: none;
  box-shadow: 0 0 0 2px rgba(108, 138, 255, 0.12);
}

.provider-icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
}

.provider-icon i {
  font-size: 18px;
}

.provider-logo {
  width: 100%;
  height: 100%;
  border-radius: 9px;
  object-fit: cover;
}

.provider-icon.small {
  width: 32px;
  height: 32px;
  border-radius: 8px;
}

.provider-icon.small i {
  font-size: 15px;
}

.provider-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.provider-name {
  color: inherit;
  font-size: 13px;
  line-height: 18px;
  font-weight: 800;
}

.provider-desc {
  color: #8a8a9e;
  font-size: 11px;
  line-height: 16px;
  overflow-wrap: anywhere;
}

.provider-ready,
.option-meta {
  min-height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  color: #8a8a9e;
  background: rgba(138, 138, 158, 0.1);
  font-size: 10px;
  font-weight: 700;
}

.provider-ready.is-ready,
.option-meta.is-current {
  color: #10b981;
  background: rgba(16, 185, 129, 0.11);
}

.selector-arrow {
  color: #8a8a9e;
  font-size: 18px;
  transition: transform 0.15s ease;
}

.selector-arrow.is-open {
  transform: rotate(180deg);
}

.provider-menu {
  position: absolute;
  z-index: 30;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  overflow: hidden;
  border-radius: 10px;
  border: 1px solid;
  box-shadow: 0 16px 40px rgba(15, 23, 42, 0.14);
}

.provider-menu.is-dark {
  background: #1c1c26;
  border-color: #353542;
}

.provider-menu.is-light {
  background: #ffffff;
  border-color: #e2e1de;
}

.provider-option {
  min-height: 58px;
  padding: 10px 12px;
  border: 0;
  background: transparent;
}

.provider-option:hover,
.provider-option.is-active {
  background: rgba(108, 138, 255, 0.08);
}

.config-row {
  min-height: 36px;
  display: flex;
  align-items: center;
  gap: 12px;
  border-radius: 10px;
  padding: 7px 10px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.config-row:focus-within {
  border-color: rgba(108, 138, 255, 0.45);
  box-shadow: 0 0 0 2px rgba(108, 138, 255, 0.08);
}

.field-label {
  width: 76px;
  flex: 0 0 auto;
  font-size: 11px;
  font-weight: 650;
}

.field-label.wide {
  width: auto;
}

.config-input {
  width: 100%;
  min-width: 0;
  height: 24px;
  border: 0;
  outline: none;
  background: transparent;
  font-size: 14px;
  line-height: 24px;
}

.config-input-wrap {
  min-width: 0;
  display: flex;
  align-items: center;
  flex: 1;
}

.key-toggle {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  border-radius: 6px;
  color: #8a8a9e;
  font-size: 15px;
  transition: color 0.15s ease, background 0.15s ease;
}

.key-toggle:hover {
  color: #6c8aff;
  background: rgba(108, 138, 255, 0.1);
}

.endpoint-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  border-radius: 10px;
  padding: 9px 12px;
  font-size: 10.5px;
  line-height: 1.6;
}

.paddle-options-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.paddle-option {
  min-height: 48px;
  display: flex;
  align-items: center;
  gap: 10px;
  border-radius: 9px;
  padding: 6px 8px;
  cursor: pointer;
  transition: background 0.15s ease;
}

.paddle-option.is-on {
  background: rgba(16, 185, 129, 0.08);
}

.option-copy {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.option-title {
  font-size: 11px;
  line-height: 16px;
  font-weight: 700;
}

.option-desc {
  font-size: 10px;
  line-height: 14px;
}

.option-toggle {
  width: 30px;
  height: 18px;
  border-radius: 999px;
  flex: 0 0 auto;
  position: relative;
  background: rgba(138, 138, 158, 0.28);
  transition: background 0.15s ease;
}

.option-toggle::after {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 999px;
  background: #fff;
  transition: transform 0.15s ease;
}

.option-toggle.is-on {
  background: #10b981;
}

.option-toggle.is-on::after {
  transform: translateX(12px);
}

button {
  font-family: inherit;
}

@media (max-width: 680px) {
  .provider-select {
    align-items: flex-start;
  }

  .provider-ready {
    display: none;
  }

  .provider-desc {
    white-space: normal;
  }

  .config-row {
    align-items: flex-start;
    flex-direction: column;
    gap: 6px;
  }

  .field-label {
    width: auto;
  }

  .config-input-wrap {
    width: 100%;
  }

  .paddle-options-grid {
    grid-template-columns: 1fr;
  }
}
</style>
