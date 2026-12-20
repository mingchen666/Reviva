<script setup>
import { computed, ref } from 'vue'
import { useAppStore } from '@/stores/app'
import { useSettingsStore } from '@/stores/settings'
import { changeLocale, resolvedLocale, savingLocale, systemLocale, t, uiLocale } from '@/i18n'
import SettingsPicker from './SettingsPicker.vue'

const appStore = useAppStore()
const ss = useSettingsStore()
const isDark = computed(() => appStore.isDark)
const isWindows = window.electronAPI?.platform === 'win32'
const copy = (key, params) => t(`settings.preference.${key}`, params)
const languageError = ref(null)
const languageOptions = computed(() => {
  const actual = uiLocale.value === 'system' ? resolvedLocale.value : systemLocale.value
  return [
    { value: 'system', label: copy('language.system', { language: copy(`language.${actual}`) }) },
    ...['zh-CN', 'en'].map(value => ({ value, label: copy(`language.${value}`) })),
  ]
})

async function selectLanguage(value) {
  languageError.value = null
  try {
    await changeLocale(value)
  } catch (error) {
    languageError.value = error
  }
}

const positions = ['left', 'right', 'top', 'bottom']
const navigationLayout = computed(() => positions.includes(ss.navigationLayout) ? ss.navigationLayout : 'left')
const layouts = computed(() => positions.map(value => ({
  value, icon: `ri-layout-${value}-line`, label: copy(`layout.${value}.label`), desc: copy(`layout.${value}.desc`),
})))
const windowStyle = computed(() => ss.windowControlsStyle === 'macos' ? 'macos' : 'system')
const savingWindowStyle = ref(false)
const windowStyleError = ref(null)

async function setWindowStyle(style) {
  if (savingWindowStyle.value || windowStyle.value === style) return
  savingWindowStyle.value = true
  windowStyleError.value = null
  try {
    const result = await ss.savePreference('windowControlsStyle', style)
    if (result?.success === false) windowStyleError.value = result
  } catch (error) {
    windowStyleError.value = error
  } finally {
    savingWindowStyle.value = false
  }
}

const answerStyles = [
  { key: 'default', icon: 'ri-magic-line', color: '#9CA3AF' },
  { key: 'study_partner', icon: 'ri-book-open-line', color: '#6C8AFF' },
  { key: 'best_friend', icon: 'ri-emotion-laugh-line', color: '#EC4899' },
  { key: 'humorous', icon: 'ri-chat-smile-2-line', color: '#F59E0B' },
  { key: 'gentle_tutor', icon: 'ri-hand-heart-line', color: '#4ADE80' },
  { key: 'strict_mentor', icon: 'ri-focus-3-line', color: '#F87171' },
  { key: 'big_sister', icon: 'ri-vip-crown-line', color: '#A78BFA' },
  { key: 'tsundere', icon: 'ri-sparkling-line', color: '#F43F5E' },
  { key: 'exam_trainer', icon: 'ri-crosshair-2-line', color: '#0EA5E9' },
]
const currentStyle = computed(() => answerStyles.some(style => style.key === ss.answerStyle) ? ss.answerStyle : 'default')
const chatStyle = computed(() => ss.chatNavigationStyle === 'minimap' ? 'minimap' : 'directory')
const hitlMode = computed(() => ss.hitlMode === 'sensitive' ? 'sensitive' : 'auto')
const toolbar = {
  chatToolbarAttach: 'ri-attachment-line', chatToolbarWiki: 'ri-book-2-line', chatToolbarContext: 'ri-text-wrap',
  chatToolbarVoice: 'ri-mic-line', chatToolbarTokenCounter: 'ri-coin-line', chatToolbarLatency: 'ri-timer-line',
}
const controlGroups = computed(() => {
  const chatEnabled = ss.chatNavigationEnabled !== false
  const manageEnabled = ss.allowRevivaManage === true
  return [
    { id: 'chat', color: 'bg-brand-400', rows: [{
      key: 'chatNavigationEnabled', enabled: chatEnabled, icon: 'ri-navigation-line', label: copy('chat.toggle'),
      desc: copy(chatEnabled ? 'chat.on' : 'chat.off'), action: copy(chatEnabled ? 'chat.disable' : 'chat.enable'),
    }] },
    { id: 'toolbar', color: 'bg-indigo-400', rows: Object.entries(toolbar).map(([key, icon]) => ({
      key, icon, enabled: ss[key] !== false, label: copy(`toolbar.${key}.label`), desc: copy(`toolbar.${key}.desc`),
      action: t(ss[key] !== false ? 'common.hide' : 'common.show'),
    })) },
    { id: 'approval', color: 'bg-brand-400', rows: [{
      key: 'hitlMode', icon: 'ri-shield-check-line', label: copy('approval.policy'), enabled: hitlMode.value === 'sensitive',
      desc: copy(`approval.${hitlMode.value}.summary`), badge: copy(`approval.${hitlMode.value}.label`),
    }] },
    { id: 'manage', color: 'bg-emerald-400', rows: [{
      key: 'allowRevivaManage', enabled: manageEnabled, icon: 'ri-settings-3-line', label: copy('manage.label'),
      desc: copy('manage.desc'), action: t(manageEnabled ? 'common.disable' : 'common.enable'),
    }] },
  ]
})
</script>

<template>
  <div class="preferences max-w-6xl mx-auto px-6 lg:px-8 py-6 space-y-5" :class="{ 'is-dark': isDark }">
    <section aria-labelledby="language-heading">
      <div class="picker-row">
        <div class="heading"><span class="marker bg-brand-400" /><span id="language-heading" class="fs-title font-bold">{{ copy('language.title') }}</span></div>
        <SettingsPicker id="ui-language" :label="copy('language.title')" :value="uiLocale" :busy="savingLocale"
          icon="ri-translate-2" :options="languageOptions" description-id="language-notice" @select="selectLanguage" />
      </div>
      <p id="language-notice" class="fs-caption mt-2">{{ copy('language.notice') }}</p>
      <p v-if="savingLocale" role="status" class="fs-caption mt-2">{{ t('common.saving') }}</p>
      <div v-if="languageError" role="alert" class="fs-label mt-2 text-red-500">
        {{ copy('language.failed') }}
        <details v-if="languageError.message"><summary>{{ t('common.details') }}</summary>{{ languageError.message }}</details>
      </div>
    </section>

    <section aria-labelledby="navigation-layout-heading">
      <div class="picker-row">
        <div class="heading">
          <span class="marker bg-brand-400" /><span id="navigation-layout-heading" class="fs-title font-bold">{{ copy('layout.title') }}</span>
          <span class="fs-caption">{{ copy('layout.hint') }}</span>
        </div>
        <SettingsPicker id="navigation-layout" :label="copy('layout.title')" :value="navigationLayout" :options="layouts"
          description-id="navigation-layout-description" @select="ss.savePreference('navigationLayout', $event)" />
      </div>
      <p id="navigation-layout-description" class="fs-caption mt-2">{{ copy(`layout.${navigationLayout}.desc`) }}</p>
    </section>

    <section v-if="isWindows" aria-labelledby="window-style-heading">
      <div class="heading mb-4">
        <span class="marker bg-brand-400" /><span id="window-style-heading" class="fs-title font-bold">{{ copy('window.title') }}</span>
        <span class="fs-caption">{{ copy('window.hint') }}</span>
      </div>
      <div class="pair grid-cols-1 sm:grid-cols-2 gap-3" role="group" aria-labelledby="window-style-heading">
        <button v-for="style in ['system', 'macos']" :key="style" type="button" class="window-style-option panel p-3 text-left"
          :aria-pressed="windowStyle === style" :disabled="savingWindowStyle" @click="setWindowStyle(style)">
          <span class="preview-window block rounded-md mb-3 overflow-hidden" aria-hidden="true">
            <span class="preview-bar flex items-center gap-2 px-2.5 text-[10px]">
              <span v-if="style === 'macos'" class="lights flex gap-1.5"><i /><i /><i /></span>
              <span>Reviva</span><span class="preview-nav flex flex-1 justify-center gap-1.5"><i /><i /><i /></span>
              <span v-if="style === 'system'" class="flex gap-1.5"><i class="ri-subtract-line" /><i class="ri-checkbox-blank-line" /><i class="ri-close-line" /></span>
            </span>
            <span class="preview-lines grid gap-1.5 p-3"><i /><i /></span>
          </span>
          <span class="flex flex-wrap items-center gap-2">
            <span class="window-copy min-w-0 flex-1">
              <span class="block fs-label font-semibold">{{ copy(`window.${style}.label`) }}</span>
              <span class="block mt-0.5 fs-caption">{{ copy(`window.${style}.desc`) }}</span>
            </span>
            <span v-if="windowStyle === style" class="badge active"><i class="ri-check-line" /> {{ copy('window.current') }}</span>
          </span>
        </button>
      </div>
      <p class="mt-3 fs-caption">{{ copy('window.note') }}</p>
      <div v-if="windowStyleError" class="mt-2 fs-label text-red-500" role="alert">
        {{ copy('window.failed') }}
        <details v-if="windowStyleError.message"><summary>{{ t('common.details') }}</summary>{{ windowStyleError.message }}</details>
      </div>
    </section>

    <section aria-labelledby="answer-heading">
      <div class="heading mb-4">
        <span class="marker bg-rose-400" /><span id="answer-heading" class="fs-title font-bold">{{ copy('answer.title') }}</span>
        <span class="fs-caption">{{ copy('answer.hint') }}</span>
      </div>
      <div class="pair grid-cols-2 gap-4">
        <div class="panel styles-list border p-3">
          <div class="flex items-center gap-1.5 mb-2 text-[10px] font-semibold"><i class="ri-equalizer-line text-[12px] text-rose-400" />{{ copy('answer.choose') }}</div>
          <button v-for="style in answerStyles" :key="style.key" class="choice border w-full flex items-center gap-2.5 py-2 px-2.5 rounded-lg text-left"
            :aria-pressed="currentStyle === style.key" @click="ss.savePreference('answerStyle', style.key)">
            <span class="tile"><i :class="`${style.icon} text-[14px]`" :style="{ color: style.color }" /></span>
            <span class="flex-1 min-w-0">
              <span class="block fs-label font-semibold">{{ copy(`answer.${style.key}.label`) }}</span>
              <span class="block fs-caption leading-snug">{{ copy(`answer.${style.key}.desc`) }}</span>
            </span>
            <span v-if="currentStyle === style.key" class="dot bg-agent-400" />
          </button>
        </div>
        <div class="panel border answer-preview flex flex-col overflow-hidden">
          <div class="border-b flex flex-wrap items-center gap-2 px-3 min-h-9 text-[10px]">
            <span class="dot bg-emerald-400 animate-pulse" />{{ copy('answer.preview') }}<span class="ml-auto">{{ copy('answer.source') }}</span>
          </div>
          <div class="p-3 space-y-2 flex-1" :class="isDark ? 'bg-d0' : 'bg-l2'">
            <div class="flex items-start gap-2">
              <span class="avatar bg-brand-400/20 text-brand-400"><i class="ri-user-line" /></span>
              <div class="rounded-lg px-2.5 py-1.5 fs-caption" :class="isDark ? 'bg-brand-400/8 text-brand-200' : 'bg-brand-50 text-brand-600'">{{ copy('answer.question') }}</div>
            </div>
            <div class="flex items-start gap-2">
              <span class="avatar" :class="isDark ? 'bg-agent-400/20 text-agent-400' : 'bg-agent-100 text-agent-500'"><i class="ri-sparkling-line" /></span>
              <div class="rounded-lg px-2.5 py-2 fs-caption leading-relaxed flex-1" :class="isDark ? 'bg-d3 text-wt-sub' : 'bg-l3 text-lt-sub'">
                <div class="font-semibold mb-1">{{ copy(`answer.${currentStyle}.heading`) }}</div><div class="preview-body">{{ copy(`answer.${currentStyle}.body`) }}</div>
              </div>
            </div>
          </div>
          <div class="border-t flex items-center justify-center min-h-7 px-3 text-[9px]">{{ copy('answer.current', { style: copy(`answer.${currentStyle}.label`) }) }}</div>
        </div>
      </div>
    </section>

    <section v-for="group in controlGroups" :key="group.id" :aria-labelledby="`${group.id}-heading`">
      <div class="heading mb-4">
        <span class="marker" :class="group.color" /><span :id="`${group.id}-heading`" class="fs-title font-bold">{{ copy(`${group.id}.title`) }}</span>
        <span class="fs-caption">{{ copy(`${group.id}.hint`) }}</span>
      </div>
      <div class="panel border">
        <div v-for="row in group.rows" :key="row.key" class="control flex items-center gap-3 px-4 py-3.5" :class="{ 'border-b': group.id === 'approval' || group.id === 'chat' }">
          <span class="tile" :class="{ active: row.enabled, 'toolbar-tile': group.id === 'toolbar' }"><i :class="[row.icon, group.id === 'toolbar' ? 'text-[17px]' : 'text-[24px]']" /></span>
          <div class="min-w-0 flex-1">
            <div class="fs-label font-semibold" :class="group.id === 'toolbar' ? 'inline' : 'flex flex-wrap items-center gap-1.5'">
              {{ row.label }}
              <span v-if="group.id !== 'toolbar'" class="badge" :class="{ active: row.enabled }">{{ row.badge || t(row.enabled ? 'common.enabled' : 'common.disabled') }}</span>
            </div>
            <p class="mt-0.5 fs-caption leading-relaxed">{{ row.desc }}</p>
          </div>
          <button v-if="group.id !== 'approval'" type="button" role="switch" :aria-checked="row.enabled"
            :aria-label="group.id === 'chat' ? row.action : row.label" :title="row.action"
            class="w-10 h-6 rounded-full p-0.5 shrink-0 transition-colors"
            :class="row.enabled ? 'bg-brand-500' : (isDark ? 'bg-d0 border border-d4' : 'bg-l4 border border-bdrF')"
            @click="ss.savePreference(row.key, !row.enabled)">
            <span class="block w-5 h-5 rounded-full bg-white shadow-sm transition-transform" :class="row.enabled ? 'translate-x-4' : 'translate-x-0'" />
          </button>
        </div>
        <div v-if="group.id === 'chat'" class="p-3 sm:p-4">
          <div class="fs-caption font-semibold mb-3">{{ copy('chat.choose') }}</div>
          <div class="pair chat-options grid-cols-1 sm:grid-cols-2">
            <button v-for="style in ['directory', 'minimap']" :key="style" class="choice border chat-choice rounded-xl p-4 text-left disabled:opacity-50"
              :disabled="ss.chatNavigationEnabled === false" :aria-pressed="chatStyle === style" @click="ss.savePreference('chatNavigationStyle', style)">
              <span class="flex items-center gap-2.5">
                <span class="tile" :class="{ active: chatStyle === style }"><i class="text-[20px]" :class="style === 'directory' ? 'ri-list-unordered' : 'ri-code-view'" /></span>
                <span class="flex-1 min-w-0 flex flex-wrap items-center gap-1.5 fs-label font-bold">
                  <span>{{ copy(`chat.${style}.label`) }}</span>
                  <span v-if="style === 'directory'" class="badge active">{{ copy('chat.recommended') }}</span>
                  <span v-if="chatStyle === style" class="badge active ml-auto">{{ copy('chat.current') }}</span>
                </span>
              </span>
              <span class="block mt-2 fs-caption leading-relaxed">{{ copy(`chat.${style}.desc`) }}</span>
              <span class="mt-3 flex flex-wrap gap-1.5">
                <span v-for="trait in ['visibility', 'detail', 'use']" :key="trait" class="badge" :class="{ active: chatStyle === style }">{{ copy(`chat.${style}.${trait}`) }}</span>
              </span>
            </button>
          </div>
          <p v-if="ss.chatNavigationEnabled === false" class="mt-3 fs-caption">{{ copy('chat.restore', { style: copy(`chat.${chatStyle}.label`) }) }}</p>
        </div>
        <div v-if="group.id === 'approval'" class="pair grid-cols-2 p-2 gap-2">
          <button v-for="mode in ['auto', 'sensitive']" :key="mode" type="button" :aria-pressed="hitlMode === mode"
            class="choice border flex items-center gap-2 py-2 px-3 rounded-lg text-left" :class="{ sensitive: mode === 'sensitive' }"
            @click="ss.savePreference('hitlMode', mode)">
            <i class="text-[16px]" :class="mode === 'auto' ? 'ri-flashlight-line' : 'ri-shield-check-line'" />
            <span class="flex-1 min-w-0">
              <span class="block fs-label font-semibold">{{ copy(`approval.${mode}.label`) }}</span>
              <span class="block fs-caption leading-snug">{{ copy(`approval.${mode}.desc`) }}</span>
            </span>
            <span v-if="hitlMode === mode" class="dot" :class="mode === 'auto' ? 'bg-agent-400' : 'bg-brand-400'" />
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.preferences {
  container-type: inline-size;
  color: var(--ui-text-main);
  overflow-wrap: anywhere;
  --muted: var(--ui-text-aux);
  --tile: var(--ui-bg-2);
  --selected: var(--ui-brand-600);
  --selected-bg: var(--ui-brand-50);
  --edge: var(--ui-border-card);
}
.preferences.is-dark {
  --muted: var(--ui-text-dim);
  --tile: var(--ui-bg-0);
  --selected: var(--ui-brand-300);
  --selected-bg: rgba(var(--ui-brand-400-rgb), .14);
  --edge: var(--ui-bg-4);
}
.preferences button { white-space: normal; overflow-wrap: anywhere; }
.preferences button:focus-visible { outline: 2px solid var(--brand); outline-offset: 1px; }
.heading { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.heading { position: relative; padding-left: .75rem; min-width: 0; column-gap: .75rem; }
.marker { position: absolute; left: 0; top: calc(var(--ui-size-title, 14px) * .75 - .5rem); width: .25rem; height: 1rem; border-radius: 4px; }
.picker-row { display: grid; grid-template-columns: minmax(0, 1fr) 16rem; align-items: center; gap: 8px 16px; }
.heading .fs-caption, p.fs-caption, .choice .fs-caption, .window-style-option .fs-caption, .answer-preview { color: var(--muted); }
.pair { display: grid; }
.pair:lang(en) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
@container (max-width: 40rem) {
  .picker-row { grid-template-columns: minmax(0, 1fr); }
  .pair:lang(en) { grid-template-columns: minmax(0, 1fr); }
}
.panel { border-color: var(--edge); border-radius: .75rem; background: var(--ui-bg-3); color: var(--ui-text-sub); }
.window-style-option { padding: 12px; border: 1px solid var(--ui-border-panel); border-radius: var(--ui-radius-card, 12px); color: var(--ui-text-main); }
.window-copy:lang(en) { flex-basis: 12em; }
.window-copy:lang(zh-CN) .fs-label, .control:lang(zh-CN) .fs-label, .chat-choice:lang(zh-CN) .fs-label { font-size: 12.5px; }
.window-style-option:hover, .window-style-option[aria-pressed=true] { border-color: var(--brand); }
.window-style-option[aria-pressed=true] { color: var(--brand); background: color-mix(in srgb, var(--brand) 10%, var(--ui-bg-3)); box-shadow: inset 0 0 0 1px var(--brand); }
.window-style-option .badge { border: 1px solid color-mix(in srgb, var(--brand) 38%, var(--ui-border-panel)); background: color-mix(in srgb, var(--brand) 14%, var(--ui-bg-3)); color: var(--brand); font-size: 10px; line-height: 1.2; }
.preview-window { border: 1px solid var(--ui-border-panel); background: var(--ui-bg-0); }
.preview-bar { height: 30px; background: var(--ui-nav-bg, var(--ui-bg-1)); color: var(--ui-text-sub); border-bottom: 1px solid var(--ui-border-panel); }
.lights i { width: 8px; height: 8px; border-radius: 50%; background: #ff6058; }
.lights i:nth-child(2) { background: #ffbd2e; }
.lights i:last-child { background: #28c840; }
.preview-nav i, .preview-lines i { width: 18px; height: 4px; border-radius: 2px; background: var(--ui-text-dim); opacity: .4; }
.preview-nav i:first-child { background: var(--brand); opacity: 1; }
.preview-lines i { width: 62%; background: var(--ui-border-panel); opacity: 1; }
.preview-lines i:last-child { width: 40%; }
.control, .answer-preview > div { border-color: var(--edge); }
.badge { padding: 3px 7px; border-radius: 999px; font-size: 10px; font-weight: 600; line-height: 1.3; }
.control .badge { padding: .125rem .375rem; border-radius: .25rem; font-size: 9px; font-weight: 500; }
.active { color: var(--selected); background: var(--selected-bg); }
.tile, .avatar { display: inline-flex; justify-content: center; align-items: center; flex-shrink: 0; }
.tile { width: 2rem; height: 2rem; border-radius: .5rem; }
.toolbar-tile { width: 2.25rem; height: 2.25rem; }
.avatar { width: 1.25rem; height: 1.25rem; font-size: 10px; border-radius: 50%; }
.tile:not(.active), .badge:not(.active) { background: var(--tile); color: var(--muted); }
.dot { width: .5rem; height: .5rem; flex-shrink: 0; border-radius: 50%; }
.styles-list .choice + .choice { margin-top: .125rem; }
.choice:lang(zh-CN):not(.chat-choice) .fs-label { font-size: 12px; }
.choice:lang(zh-CN):not(.chat-choice) .fs-caption, .preview-body:lang(zh-CN) { font-size: 10px; }
.choice { color: var(--ui-text-sub); border-color: transparent; transition: background-color .15s, border-color .15s; }
.choice:hover { border-color: var(--edge); background: color-mix(in srgb, var(--ui-bg-4) 50%, transparent); }
.choice[aria-pressed=true] { color: var(--ui-agent-500); background: var(--ui-agent-50); border-color: var(--ui-agent-100); }
.is-dark .choice[aria-pressed=true] { color: var(--ui-agent-400); background: rgba(var(--ui-agent-400-rgb), .08); border-color: rgba(var(--ui-agent-400-rgb), .2); }
.preferences .choice.sensitive[aria-pressed=true] { color: var(--selected); background: var(--selected-bg); border-color: var(--ui-brand-100); }
.chat-options { gap: calc(1.5rem + 1px); }
.chat-choice { position: relative; border-color: var(--edge); }
.chat-choice + .chat-choice::before { content: ''; position: absolute; inset: calc(-.75rem - 2px) 0 auto; height: 1px; background: var(--edge); }
@container (width > 40rem) {
  .chat-choice:lang(en) + .chat-choice::before { inset: 0 auto 0 calc(-.75rem - 2px); width: 1px; height: auto; }
}
.preferences .chat-choice[aria-pressed=true] { color: var(--ui-text-main); background: color-mix(in srgb, var(--selected-bg) 50%, transparent); border-color: var(--ui-brand-300); }
.chat-choice .active { background: color-mix(in srgb, var(--selected) 10%, var(--selected-bg)); }
.chat-choice .badge:lang(zh-CN) { font-size: 9px; }
</style>
