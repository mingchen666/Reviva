<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useSettingsStore } from '@/stores/settings'
import { useAppBrandingStore } from '@/stores/appBranding'
import { LOGO_VARIANTS } from '@/assets/branding/logoVariants'
import AppLogo from '@/components/AppLogo.vue'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'

const appStore = useAppStore()
const ss = useSettingsStore()
const brandingStore = useAppBrandingStore()
const msg = useMessage()
const mbox = useMessageBox()
const { t, locale } = useI18n({ useScope: 'global' })
const isDark = computed(() => appStore.isDark)
const settingLabelWidth = computed(() => locale.value === 'en' ? 'w-28' : 'w-20')

/* --- Font Display --- */
const FONT_PX_DEFAULTS = { fontPxDialog: 16, fontPxTitle: 14, fontPxContent: 14, fontPxBody: 13, fontPxLabel: 12, fontPxCaption: 11 }
const fontSizePref = computed(() => ss.fontSize || 'medium')
function pxValue(key) { return ss[key] ?? FONT_PX_DEFAULTS[key] ?? 0 }
function clampPx(v, min, max) { return Math.max(min, Math.min(max, v || min)) }

/* ── 主题选择器 ── */
const themeDropdownOpen = ref(false)
const themeDropdownRef = ref(null)
const currentTheme = computed(() => ss.availableThemes.find(t => t.id === ss.themeId) ?? null)
function themeName(theme) {
  return theme?.source === 'builtin' ? t(`settings.theme.themes.${theme.id}.name`) : theme?.name
}
function themeDescription(theme) {
  return theme?.source === 'builtin' ? t(`settings.theme.themes.${theme.id}.description`) : theme?.description
}

function onDocPointerDown(e) {
  if (themeDropdownRef.value && !themeDropdownRef.value.contains(e.target)) {
    themeDropdownOpen.value = false
  }
}
onMounted(() => document.addEventListener('pointerdown', onDocPointerDown))

async function selectThemeAndClose(id) {
  await selectTheme(id)
  themeDropdownOpen.value = false
}

/* ── 主题数据 ── */
const showCustomColor = computed(() => ss.accentColor === 'custom')
const useThemeAccent = computed(() => ss.accentColor === 'theme')
const accentOptions = computed(() => ss.ACCENT_PRESETS.map(option => ({
  ...option,
  label: t(`settings.theme.accents.${option.key}`),
})))
const activeThemeAccent = computed(() => ss.currentTheme.accentHex)
const selectedUserTheme = computed(() => ss.userThemes.find(t => t.id === ss.themeId) ?? null)
const visibleThemeErrors = computed(() => ss.themeLoadErrors.slice(0, 3))
const themeGroups = computed(() =>
  [
    { id: 'builtin', label: t('settings.theme.groups.builtin'), themes: ss.availableThemes.filter(t => t.source === 'builtin') },
    { id: 'user', label: t('settings.theme.groups.user'), themes: ss.availableThemes.filter(t => t.source === 'user') },
  ].filter(g => g.themes.length),
)

/* ── 颜色模式 ── */
const colorModes = computed(() => [
  { key: 'dark', icon: 'ri-moon-fill', label: t('settings.theme.modes.dark') },
  { key: 'light', icon: 'ri-sun-fill', label: t('settings.theme.modes.light') },
  { key: 'system', icon: 'ri-computer-fill', label: t('settings.theme.modes.system') },
])
function supportsColorMode(mode) {
  return mode === 'system' || ss.currentTheme.supports?.includes(mode)
}

async function selectLogoVariant(variant) {
  const saved = await brandingStore.setLogoVariant(variant)
  if (!saved) msg.error(t('settings.theme.logo.saveFailed'))
}
function isColorModeSelected(mode) {
  if (mode === 'system') return ss.themeMode === 'system'
  if (ss.themeMode === 'system') return false
  if (supportsColorMode(ss.themeMode)) return ss.themeMode === mode
  return appStore.colorMode === mode
}
async function selectColorMode(mode) {
  if (!supportsColorMode(mode)) return
  const r = await ss.savePreference('themeMode', mode)
  if (r && r.success === false) msg.error(r.error || t('settings.theme.actions.switchModeFailed'))
}

/* ── 主题预览 ── */
function themePreview(theme) {
  const mode = isDark.value ? 'dark' : 'light'
  if (theme.preview?.[mode]) return theme.preview[mode]
  return isDark.value
    ? { page: '#151518', sidebar: '#1d1d22', panel: '#292930', accent: theme.accentHex }
    : { page: '#f7f7f8', sidebar: '#eeeeF1', panel: '#ffffff', accent: theme.accentHex }
}
function themePreviewFrameStyle(theme) {
  const s = themePreview(theme)
  const st = theme.previewStyle || {}
  const elev = st.elevation || 'soft'
  const shadow =
    elev === 'glow' ? `0 0 8px ${s.accent}66`
    : elev === 'offset' ? `3px 3px 0 ${s.border || s.accent}55`
    : elev === 'flat' ? 'none'
    : `0 2px 5px ${s.border || s.accent}33`
  return {
    backgroundColor: s.page,
    borderColor: s.border || (isDark.value ? '#3a3a44' : '#d9d9df'),
    borderRadius: `${st.radius ?? 6}px`,
    borderWidth: `${st.borderWidth ?? 1}px`,
    boxShadow: shadow,
  }
}
function themePreviewPartStyle(theme, part) {
  const s = themePreview(theme)
  const r = Math.max(0, Number(theme.previewStyle?.radius ?? 6) - 1)
  if (part === 'bubble') {
    return { backgroundColor: s.secondary || s.accent, borderColor: s.accent, borderRadius: `${r}px` }
  }
  return {
    backgroundColor: s.accent,
    borderRadius: `${r}px`,
    boxShadow: theme.previewStyle?.elevation === 'glow' ? `0 0 5px ${s.accent}` : 'none',
  }
}

/* ── 主题操作 ── */
async function importUserTheme() {
  const r = await ss.importTheme()
  if (r?.canceled) return
  if (!r?.success) return msg.error(r?.error || t('settings.theme.actions.importFailed'))
  msg.success(t('settings.theme.actions.imported', { name: r.theme.name }))
}
async function selectTheme(id) {
  const r = await ss.savePreference('themeId', id)
  if (r && r.success === false) msg.error(r.error || t('settings.theme.actions.switchThemeFailed'))
}
async function reloadUserThemes() {
  const r = await ss.reloadThemes()
  if (!r?.success) return msg.error(r?.error || t('settings.theme.actions.reloadFailed'))
  msg.success(t('settings.theme.actions.reloaded'))
}
async function openThemeDirectory() {
  const r = await ss.openThemeDirectory()
  if (r && r.success === false) msg.error(r.error || t('settings.theme.actions.openDirectoryFailed'))
}
async function removeSelectedTheme() {
  if (!selectedUserTheme.value) return
  const ok = await mbox.confirm({
    title: t('settings.theme.actions.deleteTitle'),
    message: t('settings.theme.actions.deleteMessage', { name: selectedUserTheme.value.name }),
    variant: 'warning',
    confirmText: t('settings.theme.actions.deleteConfirm'),
    cancelText: t('settings.theme.actions.cancel'),
  })
  if (!ok) return
  const r = await ss.removeTheme(selectedUserTheme.value.id)
  if (!r?.success) return msg.error(r?.error || t('settings.theme.actions.deleteFailed'))
  msg.success(t('settings.theme.actions.deleted'))
}

/* ── 自定义 CSS ── */
const cssDraft = ref('')
const cssDraftTouched = ref(false)
const cssError = ref('')
const cssEditor = ref(null)
const cursorLine = ref(1)
const cursorColumn = ref(1)
const hasUnappliedCss = computed(() => cssDraft.value !== ss.customCss)
const cssByteLength = computed(() => new TextEncoder().encode(cssDraft.value).length)
const customCssStatus = computed(() => {
  if (ss.customCssPreviewing) return t('settings.theme.customCss.status.previewing', { seconds: ss.customCssSecondsRemaining })
  if (hasUnappliedCss.value) return t('settings.theme.customCss.status.unapplied')
  if (ss.customCss.trim()) return t('settings.theme.customCss.status.applied')
  return t('settings.theme.customCss.status.unset')
})

watch(() => ss.customCss, v => {
  if (!cssDraftTouched.value && !ss.customCssPreviewing) cssDraft.value = v
}, { immediate: true })

watch(() => ss.customCssPreviewing, (active, prev) => {
  if (prev && !active) {
    cssDraft.value = ss.customCss
    cssDraftTouched.value = false
  }
})

function updateCursor(event) {
  const t = event?.target || cssEditor.value
  if (!t) return
  const before = t.value.slice(0, t.selectionStart || 0)
  const lines = before.split('\n')
  cursorLine.value = lines.length
  cursorColumn.value = lines.at(-1).length + 1
}
function updateCssDraft(event) {
  cssDraft.value = event.target.value
  cssDraftTouched.value = cssDraft.value !== ss.customCss
  cssError.value = ''
  updateCursor(event)
}
async function applyCustomCss() {
  cssError.value = ''
  const r = await ss.previewCustomCss(cssDraft.value)
  if (r?.busy) return
  if (!r?.success) {
    cssError.value = r?.error || t('settings.theme.customCss.errors.apply')
    return msg.error(cssError.value)
  }
}
async function keepCustomCss() {
  const r = await ss.commitCustomCss()
  if (r?.busy) return
  if (!r?.success) {
    cssError.value = r?.error || t('settings.theme.customCss.errors.save')
    return msg.error(cssError.value)
  }
  cssDraft.value = ss.customCss
  cssDraftTouched.value = false
  msg.success(t('settings.theme.customCss.messages.saved'))
}
async function restoreCustomCss(showMessage = true) {
  const r = await ss.rollbackCustomCss()
  if (r?.busy) return
  cssDraft.value = ss.customCss
  cssDraftTouched.value = false
  if (!r?.success) {
    cssError.value = r?.error || t('settings.theme.customCss.errors.restore')
    return showMessage && msg.error(cssError.value)
  }
  if (showMessage) msg.info(t('settings.theme.customCss.messages.restored'))
}
async function resetCustomCss() {
  const ok = await mbox.confirm({
    title: t('settings.theme.customCss.resetDialog.title'),
    message: t('settings.theme.customCss.resetDialog.message'),
    variant: 'warning',
    confirmText: t('settings.theme.customCss.resetDialog.confirm'),
    cancelText: t('settings.theme.customCss.resetDialog.cancel'),
  })
  if (!ok) return
  const r = await ss.resetCustomCss()
  if (r?.busy) return
  if (!r?.success) return msg.error(r?.error || t('settings.theme.customCss.errors.reset'))
  cssDraft.value = ''
  cssDraftTouched.value = false
  cssError.value = ''
  msg.success(t('settings.theme.customCss.messages.resetComplete'))
}

/* ── CSS 参考区块 ── */
const refOpen = ref(false)
const refTab = ref('start')

const refTabs = computed(() => [
  { key: 'start', label: t('settings.theme.customCss.reference.tabs.start'), icon: 'ri-rocket-2-line' },
  { key: 'vars', label: t('settings.theme.customCss.reference.tabs.vars'), icon: 'ri-list-settings-line' },
  { key: 'advanced', label: t('settings.theme.customCss.reference.tabs.advanced'), icon: 'ri-code-s-slash-line' },
  { key: 'limits', label: t('settings.theme.customCss.reference.tabs.limits'), icon: 'ri-shield-check-line' },
])

const cssVarGroups = computed(() => [
  { key: 'background', vars: ['--ui-bg-0', '--ui-bg-1', '--ui-bg-2', '--ui-bg-3', '--ui-bg-4'] },
  { key: 'text', vars: ['--ui-text-main', '--ui-text-sub', '--ui-text-aux', '--ui-text-dim'] },
  { key: 'border', vars: ['--ui-border-panel', '--ui-border-card', '--ui-border-focus'] },
  { key: 'brand', vars: ['--ui-brand-50', '--ui-brand-100', '--ui-brand-200', '--ui-brand-300', '--ui-brand-400', '--ui-brand-500', '--ui-brand-600'] },
  { key: 'secondary', vars: ['--ui-accent-secondary'] },
  { key: 'radius', vars: ['--ui-radius-small', '--ui-radius-control', '--ui-radius-medium', '--ui-radius-card', '--ui-radius-dialog'] },
  { key: 'shadow', vars: ['--ui-shadow-small', '--ui-shadow-panel', '--ui-shadow-popup', '--ui-shadow-dialog'] },
  { key: 'motion', vars: ['--ui-motion-fast', '--ui-motion-normal', '--ui-motion-slow', '--ui-motion-ease'] },
].map(group => ({ ...group, label: t(`settings.theme.customCss.reference.variables.${group.key}`) })))

const cssExamples = computed(() => [
  {
    key: 'radius',
    code: `.theme-my-theme {\n  --ui-radius-card: 16px;\n  --ui-radius-control: 10px;\n  --ui-radius-dialog: 20px;\n}`,
  },
  {
    key: 'sidebar',
    code: `.theme-my-theme nav {\n  border-right: 1px dashed var(--ui-border-card);\n}`,
  },
  {
    key: 'code',
    code: `.theme-my-theme .md-content pre {\n  border: 1px solid var(--ui-border-card);\n  border-radius: var(--ui-radius-control);\n}`,
  },
].map(example => ({
  ...example,
  title: t(`settings.theme.customCss.reference.examples.${example.key}.title`),
  desc: t(`settings.theme.customCss.reference.examples.${example.key}.description`),
})))

function insertAtCursor(text) {
  const el = cssEditor.value
  if (!el) {
    cssDraft.value += text
    cssDraftTouched.value = cssDraft.value !== ss.customCss
    return
  }
  const start = el.selectionStart ?? el.value.length
  const end = el.selectionEnd ?? start
  const next = el.value.slice(0, start) + text + el.value.slice(end)
  cssDraft.value = next
  cssDraftTouched.value = next !== ss.customCss
  cssError.value = ''
  requestAnimationFrame(() => {
    el.focus()
    el.selectionStart = el.selectionEnd = start + text.length
    updateCursor()
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  })
}

function insertExample(code) {
  const prefix = cssDraft.value.trim() ? '\n\n' : ''
  insertAtCursor(prefix + code + '\n')
}

/* ── 路由守卫 & 卸载 ── */
onBeforeRouteLeave(async () => {
  if (ss.customCssBusy) {
    msg.info(t('settings.theme.customCss.messages.busy'))
    return false
  }
  if (ss.customCssPreviewing) await restoreCustomCss(false)
  if (!hasUnappliedCss.value) return true
  return await mbox.confirm({
    title: t('settings.theme.customCss.leaveDialog.title'),
    message: t('settings.theme.customCss.leaveDialog.message'),
    variant: 'warning',
    confirmText: t('settings.theme.customCss.leaveDialog.confirm'),
    cancelText: t('settings.theme.customCss.leaveDialog.cancel'),
  })
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocPointerDown)
  if (ss.customCssPreviewing) void ss.rollbackCustomCss()
})
</script>

<template>
  <div class="max-w-5xl mx-auto px-6 py-8 space-y-8">

    <!-- ═══════════ 外观 ═══════════ -->
    <section>
      <div class="flex items-center gap-2.5 mb-5">
        <div class="w-1 h-4.5 rounded-full bg-brand-400" />
        <h2 class="text-15px font-700" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.theme.sections.appearance') }}</h2>
      </div>

      <div class="rounded-xl p-5 space-y-5" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">

        <!-- 界面主题 -->
        <div class="flex items-center gap-4">
          <label class="shrink-0 text-13px font-600" :class="[settingLabelWidth, isDark ? 'text-wt-sub' : 'text-lt-sub']">{{ t('settings.theme.sections.theme') }}</label>
          <div ref="themeDropdownRef" class="relative flex-1">
            <button
              class="w-full h-10 px-3 rounded-lg flex items-center gap-3 text-left transition-colors"
              :class="isDark ? 'bg-d0 border border-d4 hover:border-brand-400/30' : 'bg-white border border-bdrF hover:border-brand-300'"
              @click="themeDropdownOpen = !themeDropdownOpen"
            >
              <span v-if="currentTheme" class="w-9 h-7 shrink-0 grid grid-cols-[7px_1fr] overflow-hidden border border-solid" :style="themePreviewFrameStyle(currentTheme)">
                <span :style="{ backgroundColor: themePreview(currentTheme).sidebar }" />
                <span class="flex flex-col justify-center gap-0.5 px-1" :style="{ backgroundColor: themePreview(currentTheme).panel }">
                  <span class="h-2px w-full" :style="themePreviewPartStyle(currentTheme, 'accent')" />
                  <span class="h-4px w-4/5 border" :style="themePreviewPartStyle(currentTheme, 'bubble')" />
                </span>
              </span>
              <span class="flex-1 min-w-0 text-13px font-500 truncate" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ currentTheme ? themeName(currentTheme) : t('settings.theme.sections.chooseTheme') }}</span>
              <i class="ri-arrow-down-s-line text-16px transition-transform duration-200" :class="[themeDropdownOpen ? 'rotate-180' : '', isDark ? 'text-wt-dim' : 'text-lt-aux']" />
            </button>
            <Transition name="dropdown">
              <div v-if="themeDropdownOpen" class="absolute z-50 mt-1.5 w-full rounded-xl overflow-hidden border shadow-2xl" :class="isDark ? 'bg-d2 border-d4' : 'bg-white border-bdrF'">
                <div class="max-h-72 overflow-y-auto thin-scroll py-1.5">
                  <template v-for="group in themeGroups" :key="group.id">
                    <div class="px-3.5 pt-2.5 pb-1 text-11px font-600 uppercase tracking-wider" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ group.label }}</div>
                    <button
                      v-for="theme in group.themes" :key="theme.id"
                      class="w-full px-3.5 py-2 flex items-center gap-3 text-left transition-colors"
                      :class="ss.themeId === theme.id ? (isDark ? 'bg-brand-400/10' : 'bg-brand-50') : (isDark ? 'hover:bg-white/4' : 'hover:bg-l4')"
                      @click="selectThemeAndClose(theme.id)"
                    >
                      <span class="w-9 h-7 shrink-0 grid grid-cols-[7px_1fr] overflow-hidden border border-solid" :style="themePreviewFrameStyle(theme)">
                        <span :style="{ backgroundColor: themePreview(theme).sidebar }" />
                        <span class="flex flex-col justify-center gap-0.5 px-1" :style="{ backgroundColor: themePreview(theme).panel }">
                          <span class="h-2px w-full" :style="themePreviewPartStyle(theme, 'accent')" />
                          <span class="h-4px w-4/5 border" :style="themePreviewPartStyle(theme, 'bubble')" />
                        </span>
                      </span>
                      <span class="flex-1 min-w-0">
                        <span class="flex items-center gap-1.5">
                          <span class="text-12px font-500" :class="ss.themeId === theme.id ? 'text-brand-400' : (isDark ? 'text-wt-main' : 'text-lt-main')">{{ themeName(theme) }}</span>
                          <em v-if="theme.id === 'default'" class="not-italic text-10px px-1 py-px rounded" :class="isDark ? 'bg-white/8 text-wt-aux' : 'bg-l4 text-lt-aux'">{{ t('settings.theme.sections.default') }}</em>
                        </span>
                        <span class="block text-11px truncate" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ themeDescription(theme) }}</span>
                      </span>
                      <i v-if="ss.themeId === theme.id" class="ri-check-line text-15px text-brand-400 shrink-0" />
                    </button>
                  </template>
                </div>
              </div>
            </Transition>
          </div>
        </div>

        <!-- 颜色模式 -->
        <div class="flex items-center gap-4">
          <label class="shrink-0 text-13px font-600" :class="[settingLabelWidth, isDark ? 'text-wt-sub' : 'text-lt-sub']">{{ t('settings.theme.sections.colorMode') }}</label>
          <div class="inline-flex rounded-lg p-1 gap-1" :class="isDark ? 'bg-d0' : 'bg-l2'">
            <button
              v-for="m in colorModes" :key="m.key"
              :disabled="!supportsColorMode(m.key)"
              :aria-pressed="isColorModeSelected(m.key)"
              :title="supportsColorMode(m.key) ? m.label : t('settings.theme.modes.unsupported', { mode: m.label })"
              class="h-8 px-3.5 rounded-md text-12px font-500 flex items-center gap-1.5 transition-all disabled:opacity-35 disabled:cursor-not-allowed"
              :class="isColorModeSelected(m.key) ? 'bg-brand-500 text-white shadow-sm' : (isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main')"
              @click="selectColorMode(m.key)"
            >
              <i :class="m.icon" class="text-14px" />{{ m.label }}
            </button>
          </div>
        </div>

        <!-- 主题颜色 -->
        <div class="flex items-start gap-4">
          <label class="shrink-0 text-13px font-600 pt-2" :class="[settingLabelWidth, isDark ? 'text-wt-sub' : 'text-lt-sub']">{{ t('settings.theme.sections.accentColor') }}</label>
          <div class="flex-1">
            <div class="flex items-center gap-1 flex-wrap">
              <button class="flex flex-col items-center gap-1 py-1.5 px-2 rounded-lg transition-colors" :class="useThemeAccent ? (isDark ? 'bg-white/8' : 'bg-white shadow-sm') : (isDark ? 'hover:bg-white/4' : 'hover:bg-l4')" @click="ss.savePreference('accentColor', 'theme')">
                <span class="w-7 h-7 rounded-full border-2 transition-all" :class="useThemeAccent ? 'border-brand-400 shadow-md' : (isDark ? 'border-white/10' : 'border-black/8')" :style="`background:${activeThemeAccent}`" />
                <span class="text-11px font-500" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.theme.accents.theme') }}</span>
              </button>
              <button v-for="c in accentOptions" :key="c.key" class="flex flex-col items-center gap-1 py-1.5 px-2 rounded-lg transition-colors" :class="ss.accentColor === c.key && !showCustomColor ? (isDark ? 'bg-white/8' : 'bg-white shadow-sm') : (isDark ? 'hover:bg-white/4' : 'hover:bg-l4')" @click="ss.savePreference('accentColor', c.key)">
                <span class="w-7 h-7 rounded-full border-2 transition-all" :class="ss.accentColor === c.key && !showCustomColor ? 'border-brand-400 shadow-md' : (isDark ? 'border-white/10' : 'border-black/8')" :style="`background:${c.hex}`" />
                <span class="text-11px font-500" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ c.label }}</span>
              </button>
              <button class="flex flex-col items-center gap-1 py-1.5 px-2 rounded-lg transition-colors" :class="showCustomColor ? (isDark ? 'bg-white/8' : 'bg-white shadow-sm') : (isDark ? 'hover:bg-white/4' : 'hover:bg-l4')" @click="ss.savePreference('accentColor', 'custom')">
                <span class="w-7 h-7 rounded-full border-2 border-dashed relative transition-all" :class="showCustomColor ? 'border-brand-400' : (isDark ? 'border-white/20' : 'border-black/15')" :style="showCustomColor ? `background:${ss.customAccentHex}` : ''">
                  <i v-if="!showCustomColor" class="ri-add-line text-12px absolute inset-0 m-auto w-fit h-fit" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
                </span>
                <span class="text-11px font-500" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.theme.accents.custom') }}</span>
              </button>
            </div>
            <Transition name="dropdown">
              <div v-if="showCustomColor" class="mt-3 flex items-center gap-3">
                <input type="color" :value="ss.customAccentHex" class="w-9 h-9 rounded-lg cursor-pointer border-0 p-0 bg-transparent" @input="ss.savePreference('customAccentHex', $event.target.value)" />
                <input type="text" :value="ss.customAccentHex" class="w-28 h-9 px-3 rounded-lg text-12px font-mono outline-none transition-colors" :class="isDark ? 'bg-d0 border border-d4 text-wt-sub focus:border-brand-400/50' : 'bg-white border border-bdrF text-lt-sub focus:border-brand-300'" @change="ss.savePreference('customAccentHex', $event.target.value)" />
              </div>
            </Transition>
          </div>
        </div>

        <div class="space-y-2.5">
          <div class="flex items-baseline gap-2.5 flex-wrap">
            <h3 id="logo-variant-label" class="text-13px font-600" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.theme.logo.title') }}</h3>
            <p class="text-11px" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.theme.logo.hint') }}</p>
          </div>
          <div class="grid grid-cols-4 gap-2" role="group" aria-labelledby="logo-variant-label" :aria-busy="brandingStore.saving">
            <button
              v-for="variant in LOGO_VARIANTS"
              :key="variant.id"
              type="button"
              :aria-pressed="brandingStore.logoVariant === variant.id"
              :aria-disabled="brandingStore.saving || undefined"
              class="relative rounded-lg p-2 flex flex-col items-center gap-2 border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-400"
              :class="brandingStore.logoVariant === variant.id
                ? (isDark ? 'bg-brand-400/10 border-brand-400/50' : 'bg-brand-50 border-brand-300')
                : (isDark ? 'bg-d2 border-d4 hover:border-brand-400/30' : 'bg-white border-bdrF hover:border-brand-300')"
              @click="selectLogoVariant(variant.id)"
            >
              <span class="grid w-full grid-cols-2 gap-1 rounded-md overflow-hidden" aria-hidden="true">
                <span
                  v-for="mode in ['light', 'dark']"
                  :key="mode"
                  class="h-13 flex items-center justify-center rounded-md"
                  :style="{ backgroundColor: variant[mode].background }"
                >
                  <AppLogo class="w-10 h-10" :variant="variant.id" display="full" :mode="mode" alt="" />
                </span>
              </span>
              <span class="text-11px font-500 text-center leading-tight" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
                {{ t('settings.theme.logo.variants.' + variant.nameKey) }}
              </span>
              <i v-if="brandingStore.logoVariant === variant.id" class="ri-check-line absolute bottom-2 right-1 text-12px text-brand-400" aria-hidden="true" />
            </button>
          </div>
        </div>

        <!-- 主题管理 beta-->
        <!-- <div class="pt-4 border-t flex items-center gap-2" :class="isDark ? 'border-d4' : 'border-bdrF'">
          <button class="h-8 px-3 rounded-lg text-12px flex items-center gap-1.5 transition-colors border" :class="isDark ? 'bg-d0 text-wt-sub hover:text-wt-main border-d4' : 'bg-l2 text-lt-sub hover:text-lt-main border-bdrF'" @click="importUserTheme"><i class="ri-folder-add-line text-14px" />导入主题</button>
          <button class="h-8 px-3 rounded-lg text-12px flex items-center gap-1.5 transition-colors" :class="isDark ? 'text-wt-aux hover:bg-white/4' : 'text-lt-aux hover:bg-l4'" @click="openThemeDirectory"><i class="ri-folder-open-line text-14px" />打开目录</button>
          <button class="h-8 px-3 rounded-lg text-12px flex items-center gap-1.5 transition-colors" :class="isDark ? 'text-wt-aux hover:bg-white/4' : 'text-lt-aux hover:bg-l4'" @click="reloadUserThemes"><i class="ri-refresh-line text-14px" />重新加载</button>
          <button v-if="selectedUserTheme" class="h-8 px-3 rounded-lg text-12px flex items-center gap-1.5 transition-colors ml-auto" :class="isDark ? 'text-red-400 hover:bg-red-400/8' : 'text-red-500 hover:bg-red-50'" @click="removeSelectedTheme"><i class="ri-delete-bin-line text-14px" />删除</button>
        </div> -->

        <!-- 主题加载错误 -->
        <div v-if="ss.themeLoadErrors.length" class="rounded-lg px-3.5 py-2.5 text-12px border" :class="isDark ? 'border-amber-400/20 bg-amber-400/6 text-amber-400' : 'border-amber-500/20 bg-amber-50 text-amber-600'" role="status">
          <div class="flex items-center gap-1.5 font-600"><i class="ri-error-warning-line text-14px" />{{ t('settings.theme.actions.errorCount', { count: ss.themeLoadErrors.length }) }}</div>
          <div v-for="item in visibleThemeErrors" :key="item.directory" class="mt-1 truncate" :title="`${item.directory}: ${item.error}`">{{ item.directory }}：{{ item.error }}</div>
        </div>
      </div>
    </section>

    <!-- ═══════════ 字体显示 ═══════════ -->
    <section>
      <div class="flex items-center gap-2.5 mb-5">
        <div class="w-1 h-4.5 rounded-full bg-sky-400" />
        <h2 class="text-15px font-700" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.theme.sections.fontDisplay') }}</h2>
        <span class="text-11px" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.theme.sections.fontDisplayHint') }}</span>
      </div>

      <div class="rounded-xl overflow-hidden border" :class="isDark ? 'border-d4 bg-d3' : 'border-bdrF bg-l3'">
        <!-- 全局缩放 -->
        <div class="flex items-center gap-3 px-4 py-3 border-b" :class="isDark ? 'border-d4' : 'border-bdrF'">
          <label class="shrink-0 text-13px font-600" :class="[settingLabelWidth, isDark ? 'text-wt-sub' : 'text-lt-sub']">{{ t('settings.theme.sections.fontScale') }}</label>
          <div class="flex-1 text-11px leading-relaxed" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.theme.sections.fontScaleDescription') }}</div>
          <div class="flex items-center gap-1 shrink-0">
            <button
              v-for="opt in [{ k: 'small', l: t('settings.theme.fontScale.small') }, { k: 'medium', l: t('settings.theme.fontScale.medium') }, { k: 'large', l: t('settings.theme.fontScale.large') }]"
              :key="opt.k"
              type="button"
              class="h-7 px-3 rounded-md text-12px font-500 transition-all"
              :class="fontSizePref === opt.k ? (isDark ? 'bg-brand-400/14 text-brand-300 border border-brand-400/30' : 'bg-brand-50 text-brand-600 border border-brand-200') : (isDark ? 'border border-transparent hover:border-d4 hover:bg-white/2 text-wt-dim' : 'border border-transparent hover:border-bdrF hover:bg-l4/50 text-lt-aux')"
              @click="ss.savePreference('fontSize', opt.k)"
            >{{ opt.l }}</button>
          </div>
        </div>

        <!-- 关键字号 -->
        <div class="px-4 py-3 space-y-2.5">
          <div
            v-for="item in [
              { key: 'fontPxDialog', def: 16, min: 14, max: 22 },
              { key: 'fontPxTitle', def: 14, min: 12, max: 20 },
              { key: 'fontPxContent', def: 14, min: 12, max: 20 },
              { key: 'fontPxBody', def: 13, min: 11, max: 18 },
              { key: 'fontPxLabel', def: 12, min: 10, max: 16 },
              { key: 'fontPxCaption', def: 11, min: 9, max: 16 },
            ]"
            :key="item.key"
            class="flex items-center gap-3"
          >
            <label class="shrink-0 text-13px font-600" :class="[settingLabelWidth, isDark ? 'text-wt-sub' : 'text-lt-sub']">{{ t(`settings.theme.fontMetrics.${item.key}.label`) }}</label>
            <div class="flex-1 flex items-center gap-2.5">
              <input
                type="range"
                :value="pxValue(item.key)"
                :min="item.min"
                :max="item.max"
                step="1"
                class="flex-1 accent-brand-500 cursor-pointer"
                @input="ss.savePreference(item.key, Number($event.target.value))"
              />
              <div class="flex items-center shrink-0">
                <input
                  type="number"
                  :value="pxValue(item.key)"
                  :min="item.min"
                  :max="item.max"
                  class="fs-num-input w-11 h-7 px-2 rounded-md text-center text-14px font-500 outline-none transition-colors"
                  :class="isDark ? 'bg-d0 border border-d4 text-wt-sub focus:border-brand-400/50' : 'bg-white border border-bdrF text-lt-sub focus:border-brand-300'"
                  @change="ss.savePreference(item.key, clampPx(Number($event.target.value), item.min, item.max))"
                />
                <span class="text-12.5px ml-0.5 shrink-0" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">px</span>
              </div>
              <button
                type="button"
                class="text-12px w-7 h-7 rounded-md flex items-center justify-center transition-colors shrink-0"
                :class="isDark ? 'text-wt-dim hover:text-wt-sub hover:bg-white/2' : 'text-lt-aux hover:text-lt-sub hover:bg-l4/50'"
                :title="t('settings.theme.fontScale.reset')"
                @click="ss.savePreference(item.key, item.def)"
              ><i class="ri-refresh-line" /></button>
            </div>
          </div>

          <!-- 实时预览 -->
          <div class="mt-1 pt-2.5 border-t" :class="isDark ? 'border-d4' : 'border-bdrF'">
            <div class="inline-flex items-center gap-1 mb-2.5 px-2 py-0.5 rounded-full text-11px font-600" :class="isDark ? 'bg-brand-400/10 text-brand-300' : 'bg-brand-500/10 text-brand-600'">
              <i class="ri-eye-line text-12px" />{{ t('settings.theme.sections.preview') }}
            </div>
            <div class="space-y-1">
              <div class="fs-dialog font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.theme.fontPreview.dialogTitle') }}</div>
              <div class="fs-title font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.theme.fontPreview.sectionTitle') }}</div>
              <div class="fs-content" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.theme.fontPreview.conversation') }}</div>
              <div class="fs-body" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.theme.fontPreview.body') }}</div>
              <div class="fs-label font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.theme.fontPreview.label') }}</div>
              <div class="fs-caption" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.theme.fontPreview.caption') }}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
    <!-- ═══════════ 自定义 CSS ═══════════ -->
    <section>
      <div class="flex items-center gap-2.5 mb-5">
        <div class="w-1 h-4.5 rounded-full bg-emerald-400" />
        <h2 class="text-15px font-700" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.theme.sections.customCss') }}</h2>
        <span class="ml-auto text-11px font-500" :class="hasUnappliedCss ? 'text-amber-400' : (isDark ? 'text-wt-dim' : 'text-lt-aux')">{{ customCssStatus }}</span>
      </div>

      <!-- 编辑器卡片 -->
      <div class="rounded-xl overflow-hidden" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
        <div class="h-10 px-4 flex items-center gap-3 border-b" :class="isDark ? 'border-d4' : 'border-bdrF'">
          <i class="ri-css3-fill text-14px" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <span class="font-mono text-13px font-500" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">custom.css</span>
          <span class="ml-auto font-mono text-11px" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ cursorLine }}:{{ cursorColumn }}</span>
          <span class="font-mono text-11px" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ cssByteLength }} B</span>
        </div>

        <textarea
          ref="cssEditor"
          :value="cssDraft"
          :disabled="ss.customCssPreviewing || ss.customCssBusy"
          spellcheck="false"
          :aria-label="t('settings.theme.sections.cssEditor')"
          class="block w-full h-72 p-3 font-mono text-12.5px leading-4 outline-none disabled:opacity-60"
          :class="isDark ? 'bg-d0 text-wt-main placeholder:text-wt-dim/40' : 'bg-white text-lt-main placeholder:text-lt-aux/50'"
          :placeholder="t('settings.theme.customCss.placeholder')"
          @input="updateCssDraft"
          @click="updateCursor"
          @keyup="updateCursor"
        />

        <div v-if="cssError" class="px-4 py-2.5 text-11px border-t flex items-center gap-1.5" :class="isDark ? 'border-red-400/20 bg-red-400/6 text-red-400' : 'border-red-200 bg-red-50 text-red-600'" role="alert">
          <i class="ri-error-warning-line text-13px" />{{ cssError }}
        </div>

        <!-- 预览中 -->
        <div v-if="ss.customCssPreviewing" class="px-4 py-3 flex items-center gap-2.5 border-t" :class="isDark ? 'border-amber-400/20 bg-amber-400/6' : 'border-amber-200 bg-amber-50'">
          <i class="ri-timer-line text-15px text-amber-400" />
          <span class="text-12px font-600 text-amber-500">{{ t('settings.theme.customCss.previewCountdown', { seconds: ss.customCssSecondsRemaining }) }}</span>
          <div class="ml-auto flex gap-2">
            <button :disabled="ss.customCssBusy" class="h-8 px-3.5 rounded-lg text-12px font-600 bg-emerald-500 text-white hover:bg-emerald-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors" @click="keepCustomCss"><i class="ri-check-line mr-1" />{{ t('settings.theme.customCss.saveStyle') }}</button>
            <button :disabled="ss.customCssBusy" class="h-8 px-3.5 rounded-lg text-12px disabled:opacity-40 disabled:cursor-not-allowed transition-colors border" :class="isDark ? 'bg-d0 text-wt-sub hover:text-wt-main border-d4' : 'bg-white text-lt-sub hover:text-lt-main border-bdrF'" @click="restoreCustomCss()"><i class="ri-arrow-go-back-line mr-1" />{{ t('settings.theme.customCss.revertNow') }}</button>
          </div>
        </div>

        <!-- 底部操作栏 -->
        <div v-else class="h-12 px-4 flex items-center gap-2 border-t" :class="isDark ? 'border-d4' : 'border-bdrF'">
          <span class="text-11px" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.theme.customCss.limitHint') }}</span>
          <div class="ml-auto flex gap-2">
            <button class="h-8 px-4 rounded-lg text-13px flex items-center gap-1.5 disabled:opacity-35 disabled:cursor-not-allowed transition-colors" :disabled="ss.customCssBusy || (!ss.customCss && !cssDraft)" :class="isDark ? 'text-wt-sub hover:text-red-400 hover:bg-red-400/6' : 'text-lt-sub hover:text-red-500 hover:bg-red-50'" @click="resetCustomCss"><i class="ri-restart-line text-14px" />{{ t('settings.theme.customCss.reset') }}</button>
            <button class="h-8 px-4 rounded-lg text-13px font-600 flex items-center gap-1.5 text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors" :disabled="!hasUnappliedCss || ss.customCssBusy" :class="isDark ? 'bg-brand-400 hover:bg-brand-500' : 'bg-brand-500 hover:bg-brand-600'" @click="applyCustomCss"><i class="ri-play-line text-14px" />{{ t('settings.theme.customCss.apply') }}</button>
          </div>
        </div>
      </div>

      <!-- ═══ 自定义CSS 参考（可展开 + Tab 分流） ═══ -->
      <div class="mt-3 rounded-xl overflow-hidden border transition-colors" :class="isDark ? 'border-bdr bg-d3/50' : 'border-bdrF bg-l3/50'">
        <!-- 折叠头 -->
        <button
          class="w-full h-11 px-4 flex items-center gap-2.5 text-left transition-colors"
          :class="isDark ? 'hover:bg-white/3' : 'hover:bg-black/2'"
          :aria-expanded="refOpen"
          @click="refOpen = !refOpen"
        >
          <i class="ri-book-read-line text-15px text-emerald-400" />
          <span class="text-12px font-600" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.theme.customCss.reference.title') }}</span>
          <span class="text-11px" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.theme.customCss.reference.summary') }}</span>
          <i class="ri-arrow-down-s-line ml-auto text-16px transition-transform duration-200" :class="[refOpen ? 'rotate-180' : '', isDark ? 'text-wt-dim' : 'text-lt-aux']" />
        </button>

        <!-- 展开内容 -->
        <Transition name="ref-expand">
          <div v-if="refOpen" class="border-t" :class="isDark ? 'border-bdr' : 'border-bdrF'">
            <!-- Tab 栏 -->
            <div class="px-4 pt-3 pb-0">
              <div class="inline-flex rounded-lg p-0.75 gap-0.5" :class="isDark ? 'bg-d0' : 'bg-l2'">
                <button
                  v-for="tab in refTabs" :key="tab.key"
                  class="h-7.5 px-3 rounded-md text-11px font-500 flex items-center gap-1.5 transition-all"
                  :class="refTab === tab.key
                    ? 'bg-emerald-500 text-white shadow-sm'
                    : (isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main')"
                  @click="refTab = tab.key"
                >
                  <i :class="tab.icon" class="text-13px" />{{ tab.label }}
                </button>
              </div>
            </div>

            <!-- Tab 内容 -->
            <div class="p-4">

              <!-- ─── 快速开始 ─── -->
              <div v-if="refTab === 'start'" class="space-y-4">
                <div class="text-12px leading-relaxed space-y-2" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
                  <p>{{ t('settings.theme.customCss.reference.start.intro') }}</p>
                  <div class="flex items-start gap-3 py-2.5 px-3.5 rounded-lg" :class="isDark ? 'bg-d0' : 'bg-white'">
                    <div class="flex items-center gap-2 text-11px font-500 shrink-0" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                      <span class="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-400 grid place-items-center text-10px font-700">1</span>
                      {{ t('settings.theme.customCss.reference.start.stepWrite') }}
                    </div>
                    <i class="ri-arrow-right-line text-12px mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
                    <div class="flex items-center gap-2 text-11px font-500 shrink-0" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                      <span class="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-400 grid place-items-center text-10px font-700">2</span>
                      {{ t('settings.theme.customCss.reference.start.stepApply') }}
                    </div>
                    <i class="ri-arrow-right-line text-12px mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
                    <div class="flex items-center gap-2 text-11px font-500 shrink-0" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                      <span class="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-400 grid place-items-center text-10px font-700">3</span>
                      {{ t('settings.theme.customCss.reference.start.stepPreview') }}
                    </div>
                    <i class="ri-arrow-right-line text-12px mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
                    <div class="flex items-center gap-2 text-11px font-500 shrink-0" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                      <span class="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-400 grid place-items-center text-10px font-700">4</span>
                      {{ t('settings.theme.customCss.reference.start.stepKeep') }}
                    </div>
                  </div>
                  <p class="text-11px" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                    {{ t('settings.theme.customCss.reference.start.rollback') }}
                  </p>
                </div>

                <!-- 可插入示例 -->
                <div>
                  <p class="text-11px font-600 mb-2" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.theme.customCss.reference.start.examples') }}</p>
                  <div class="space-y-2">
                    <div
                      v-for="ex in cssExamples" :key="ex.key"
                      class="rounded-lg border p-3 group cursor-pointer transition-colors"
                      :class="isDark ? 'border-d4 bg-d0 hover:border-emerald-400/40' : 'border-bdrF bg-white hover:border-emerald-400'"
                      @click="insertExample(ex.code)"
                    >
                      <div class="flex items-center gap-2 mb-1.5">
                        <span class="text-12px font-600" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ ex.title }}</span>
                        <span class="text-11px" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ ex.desc }}</span>
                        <i class="ri-add-circle-line ml-auto text-14px opacity-0 group-hover:opacity-100 transition-opacity text-emerald-400" />
                      </div>
                      <pre class="css-ref-pre m-0" :class="isDark ? 'css-ref-pre--dark' : 'css-ref-pre--light'"><code>{{ ex.code }}</code></pre>
                    </div>
                  </div>
                </div>

                <!-- 不会被改变的东西 -->
                <div class="rounded-lg px-3.5 py-2.5 text-11px leading-relaxed" :class="isDark ? 'bg-d0 text-wt-aux' : 'bg-l4/50 text-lt-aux'">
                  <i class="ri-information-line mr-1 text-emerald-400" />{{ t('settings.theme.customCss.reference.start.unchanged') }}
                </div>
              </div>

              <!-- ─── 变量速查 ─── -->
              <div v-else-if="refTab === 'vars'" class="space-y-3">
                <p class="text-11px" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                  {{ t('settings.theme.customCss.reference.variables.hintBefore') }} <code class="css-ref-code">var(--ui-xxx)</code> {{ t('settings.theme.customCss.reference.variables.hintBetween') }}
                  <code class="css-ref-code">-rgb</code> {{ t('settings.theme.customCss.reference.variables.hintAfterRgb') }} <code class="css-ref-code">--ui-bg-0-rgb</code>{{ t('settings.theme.customCss.reference.variables.hintBeforeRgba') }}
                  <code class="css-ref-code">rgba(var(--ui-bg-0-rgb), 0.5)</code>{{ t('settings.theme.customCss.reference.variables.hintEnd') }}
                </p>
                <div class="space-y-2.5">
                  <div v-for="group in cssVarGroups" :key="group.key" class="flex items-start gap-3">
                    <span class="w-13 shrink-0 pt-1 text-11px font-600 text-right" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ group.label }}</span>
                    <div class="flex flex-wrap gap-1">
                      <button
                        v-for="v in group.vars" :key="v"
                        class="css-ref-chip"
                        :class="isDark ? 'css-ref-chip--dark' : 'css-ref-chip--light'"
                        :title="t('settings.theme.customCss.reference.variables.insert', { variable: v })"
                        @click="insertAtCursor(`var(${v})`)"
                      >{{ v }}</button>
                    </div>
                  </div>
                </div>
                <div class="rounded-lg px-3.5 py-2.5 text-11px" :class="isDark ? 'bg-d0 text-wt-aux' : 'bg-l4/50 text-lt-aux'">
                  <i class="ri-information-line mr-1 text-emerald-400" />{{ t('settings.theme.customCss.reference.variables.accentHint') }}
                </div>
              </div>

              <!-- ─── 进阶覆盖 ─── -->
              <div v-else-if="refTab === 'advanced'" class="space-y-4 text-12px leading-relaxed" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
                <div>
                  <p class="text-11px font-600 mb-1.5" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.theme.customCss.reference.advanced.loadingOrderTitle') }}</p>
                  <p class="text-11px" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.theme.customCss.reference.advanced.loadingOrder') }}</p>
                </div>
                <div>
                  <p class="text-11px font-600 mb-1.5" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.theme.customCss.reference.advanced.scopeTitle') }}</p>
                  <p class="text-11px mb-2" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                    {{ t('settings.theme.customCss.reference.advanced.scopeBefore') }} <code class="css-ref-code">.theme-my-theme</code> {{ t('settings.theme.customCss.reference.advanced.scopeMiddle') }}
                    <code class="css-ref-code">--ui-*</code> {{ t('settings.theme.customCss.reference.advanced.scopeAfter') }}
                  </p>
                  <pre class="css-ref-pre" :class="isDark ? 'css-ref-pre--dark' : 'css-ref-pre--light'"><code><span class="css-ref-sel">.theme-my-theme</span> .md-content pre {
  border: 1px solid <span class="css-ref-var">var(--ui-border-card)</span>;
}</code></pre>
                </div>
                <div>
                  <p class="text-11px font-600 mb-1.5" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.theme.customCss.reference.advanced.componentTitle') }}</p>
                  <p class="text-11px mb-2" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                    {{ t('settings.theme.customCss.reference.advanced.componentBefore') }} <code class="css-ref-code">!important</code>{{ t('settings.theme.customCss.reference.advanced.componentMiddle') }}
                    <code class="css-ref-code">!important</code>{{ t('settings.theme.customCss.reference.advanced.componentEnd') }}
                  </p>
                  <pre class="css-ref-pre" :class="isDark ? 'css-ref-pre--dark' : 'css-ref-pre--light'"><code><span class="css-ref-sel">.theme-my-theme</span><span class="css-ref-attr">[data-theme='my-theme'][data-color-mode]</span> .n-input {
  --n-border-radius: 10px <span class="css-ref-imp">!important</span>;
  --n-color: <span class="css-ref-var">var(--ui-bg-2)</span> <span class="css-ref-imp">!important</span>;
}</code></pre>
                  <p class="text-11px mt-1.5" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                    {{ t('settings.theme.customCss.reference.advanced.importantHintBefore') }} <code class="css-ref-code">*</code> {{ t('settings.theme.customCss.reference.advanced.importantHintAfter') }}
                  </p>
                </div>
                <div>
                  <p class="text-11px font-600 mb-1.5" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.theme.customCss.reference.advanced.supportedTitle') }}</p>
                  <p class="text-11px" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.theme.customCss.reference.advanced.supported') }}</p>
                </div>
              </div>

              <!-- ─── 限制与注意 ─── -->
              <div v-else-if="refTab === 'limits'" class="space-y-4 text-11px leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <p class="font-600 mb-1.5 text-12px" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.theme.customCss.reference.limits.syntaxTitle') }}</p>
                    <ul class="space-y-1 px-3">
                      <li>{{ t('settings.theme.customCss.reference.limits.maxSize') }}</li>
                      <li>{{ t('settings.theme.customCss.reference.limits.cssOnly') }}</li>
                      <li>{{ t('settings.theme.customCss.reference.limits.noImportBefore') }} <code class="css-ref-code">@import</code> {{ t('settings.theme.customCss.reference.limits.noImportAfter') }}</li>
                      <li>{{ t('settings.theme.customCss.reference.limits.noRemote') }}</li>
                      <li>{{ t('settings.theme.customCss.reference.limits.noRelative') }}</li>
                    </ul>
                  </div>
                  <div>
                    <p class="font-600 mb-1.5 text-12px" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.theme.customCss.reference.limits.filesTitle') }}</p>
                    <ul class="space-y-1 px-3">
                      <li><code class="css-ref-code">custom.css</code> — {{ t('settings.theme.customCss.reference.limits.savedFile') }}</li>
                      <li><code class="css-ref-code">custom.pending.css</code> — {{ t('settings.theme.customCss.reference.limits.pendingFile') }}</li>
                    </ul>
                    <p class="font-600 mt-3 mb-1.5 text-12px" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.theme.customCss.reference.limits.recoveryTitle') }}</p>
                    <ul class="space-y-1 px-3">
                      <li>{{ t('settings.theme.customCss.reference.limits.resetRecovery') }}</li>
                      <li>{{ t('settings.theme.customCss.reference.limits.themeRecovery') }}</li>
                    </ul>
                  </div>
                </div>
                <div class="rounded-lg px-3.5 py-2.5 border" :class="isDark ? 'border-amber-400/20 bg-amber-400/5' : 'border-amber-200 bg-amber-50'">
                  <p class="font-600 text-amber-500 mb-1"><i class="ri-error-warning-line mr-1" />{{ t('settings.theme.customCss.reference.limits.warningTitle') }}</p>
                  <p>
                    {{ t('settings.theme.customCss.reference.limits.warningBefore') }} <code class="css-ref-code">#app</code>{{ t('settings.theme.customCss.reference.limits.warningAfterApp') }}
                    <code class="css-ref-code">html</code>{{ t('settings.theme.customCss.reference.limits.warningAfterHtml') }} <code class="css-ref-code">body</code>{{ t('settings.theme.customCss.reference.limits.warningAfterBody') }}
                    <code class="css-ref-code">*</code>{{ t('settings.theme.customCss.reference.limits.warningAfterStar') }} <code class="css-ref-code">display: none</code> {{ t('settings.theme.customCss.reference.limits.warningAfterDisplay') }}
                  </p>
                </div>
              </div>

            </div>
          </div>
        </Transition>
      </div>
    </section>
  </div>
</template>

<style scoped>
.dropdown-enter-active,
.dropdown-leave-active {
  transition: opacity 0.15s ease, transform 0.15s ease;
}
.dropdown-enter-from,
.dropdown-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.ref-expand-enter-active,
.ref-expand-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.ref-expand-enter-from,
.ref-expand-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

button:focus-visible,
textarea:focus-visible,
input:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: -2px;
}

textarea {
  min-height: 200px;
  max-height: 520px;
  tab-size: 2;
}

/* ─── 参考面板元素 ─── */
.css-ref-code {
  padding: 1px 4px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--ui-brand-400) 8%, transparent);
  color: var(--ui-brand-400);
  font-family: var(--ui-font-mono, ui-monospace, monospace);
  font-size: 10px;
  word-break: normal;
  overflow-wrap: anywhere;
}

.css-ref-kbd {
  display: inline-block;
  padding: 0 4px;
  border-radius: 3px;
  border: 1px solid var(--ui-border-card);
  background: var(--ui-bg-3);
  font-family: var(--ui-font-mono, ui-monospace, monospace);
  font-size: 10px;
  line-height: 1.7;
}

.css-ref-chip {
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid transparent;
  font-family: var(--ui-font-mono, ui-monospace, monospace);
  font-size: 10px;
  line-height: 1.7;
  cursor: pointer;
  transition: all 0.13s ease;
}
.css-ref-chip--dark {
  background: var(--ui-bg-0);
  border-color: var(--ui-border-panel);
  color: var(--ui-text-aux);
}
.css-ref-chip--dark:hover {
  border-color: var(--ui-brand-400);
  color: var(--ui-brand-400);
  background: color-mix(in srgb, var(--ui-brand-400) 8%, transparent);
}
.css-ref-chip--light {
  background: #fff;
  border-color: var(--ui-border-card);
  color: var(--ui-text-aux);
}
.css-ref-chip--light:hover {
  border-color: var(--ui-brand-500);
  color: var(--ui-brand-500);
  background: color-mix(in srgb, var(--ui-brand-500) 6%, transparent);
}

.css-ref-pre {
  margin: 0;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid;
  font-family: var(--ui-font-mono, ui-monospace, monospace);
  font-size: 10.5px;
  line-height: 1.7;
  overflow-x: auto;
  white-space: pre;
}
.css-ref-pre--dark {
  background: var(--ui-bg-0);
  border-color: var(--ui-border-panel);
  color: var(--ui-text-sub);
}
.css-ref-pre--light {
  background: #fafafa;
  border-color: var(--ui-border-card);
  color: var(--ui-text-sub);
}

.css-ref-sel { color: var(--success, #34d399); }
.css-ref-var { color: var(--ui-brand-400); }
.css-ref-attr { color: var(--ui-text-dim); }
.css-ref-imp { color: var(--warning, #fbbf24); }
</style>
