import { ref } from 'vue'
import { createI18n } from 'vue-i18n'
import chinese from './locales/zh-CN/index.js'

export const i18n = createI18n({
  legacy: false,
  locale: 'zh-CN',
  fallbackLocale: 'zh-CN',
  messages: { 'zh-CN': chinese },
})

export const { t, locale: resolvedLocale } = i18n.global
export const uiLocale = ref('system')
export const systemLocale = ref('zh-CN')
export const savingLocale = ref(false)

function syncNativeTrayMenu() {
  const labels = i18n.global.getLocaleMessage(resolvedLocale.value).settings?.notifications?.trayMenu
  if (!labels || !window.electronAPI?.setTrayMenu) return
  try {
    const result = window.electronAPI.setTrayMenu([
      { id: 'show-window', type: 'builtin', action: 'showWindow', label: labels.showWindow, enabled: true },
      { id: 'workchat', type: 'route', path: '/workchat', label: labels.workchat, enabled: true },
      { id: 'separator-default', type: 'separator', enabled: true },
      { id: 'settings', type: 'route', path: '/settings/notifications', label: labels.settings, enabled: true },
      { id: 'quit', type: 'builtin', action: 'quit', label: labels.quit, enabled: true },
    ])
    if (result && typeof result.catch === 'function') {
      result.catch(error => console.warn('[Locale] Could not update tray menu language', error))
    }
  } catch (error) {
    console.warn('[Locale] Could not update tray menu language', error)
  }
}

async function prepare(language) {
  if (language === 'zh-CN') return
  if (language !== 'en') throw new Error('Unsupported UI language')
  if (!i18n.global.availableLocales.includes(language)) {
    const { default: english } = await import('./locales/en/index.js')
    i18n.global.setLocaleMessage(language, english)
  }
}

function apply(state) {
  uiLocale.value = state.uiLocale
  systemLocale.value = state.systemLocale
  resolvedLocale.value = state.resolvedLocale
  document.documentElement.lang = state.resolvedLocale
  syncNativeTrayMenu()
}

export async function initializeLocale() {
  let state = { uiLocale: 'system', systemLocale: 'zh-CN', resolvedLocale: 'zh-CN' }
  try {
    state = await window.electronAPI?.getUiLocale?.() ?? state
    await prepare(state.resolvedLocale)
  } catch (error) {
    console.warn('[Locale] Falling back to Chinese', error)
    state = { ...state, resolvedLocale: 'zh-CN' }
  }
  apply(state)
}

export async function changeLocale(preference) {
  if (savingLocale.value) return
  savingLocale.value = true
  try {
    const api = window.electronAPI
    const target = preference === 'system' ? (await api.getUiLocale()).systemLocale : preference
    await prepare(target)
    apply(await api.setUiLocale(preference, target))
  } finally {
    savingLocale.value = false
  }
}
