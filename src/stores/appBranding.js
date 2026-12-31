import { defineStore } from 'pinia'
import { ref } from 'vue'
import { DEFAULT_LOGO_VARIANT, isLogoVariant, resolveLogoVariant } from '@/assets/branding/logoVariants'

const LOCAL_STORAGE_KEY = 'reviva:logo-variant'

export const useAppBrandingStore = defineStore('appBranding', () => {
  const logoVariant = ref(DEFAULT_LOGO_VARIANT)
  const saving = ref(false)

  async function initialize() {
    try {
      const saved = window.electronAPI?.getLogoVariant
        ? (await window.electronAPI.getLogoVariant())?.logoVariant
        : localStorage.getItem(LOCAL_STORAGE_KEY)
      logoVariant.value = resolveLogoVariant(saved)
    } catch (error) {
      console.warn('[Branding] Failed to load global Logo preference:', error)
      logoVariant.value = DEFAULT_LOGO_VARIANT
    }
  }

  async function setLogoVariant(value) {
    if (saving.value || value === logoVariant.value) return true
    if (!isLogoVariant(value)) return false

    saving.value = true
    try {
      if (window.electronAPI?.setLogoVariant) {
        const result = await window.electronAPI.setLogoVariant(value)
        if (!result?.success) {
          console.warn('[Branding] Failed to save global Logo preference:', result?.error)
          return false
        }
        logoVariant.value = resolveLogoVariant(result.logoVariant)
      } else {
        localStorage.setItem(LOCAL_STORAGE_KEY, value)
        logoVariant.value = value
      }
      return true
    } catch (error) {
      console.warn('[Branding] Failed to save global Logo preference:', error)
      return false
    } finally {
      saving.value = false
    }
  }

  return { logoVariant, saving, initialize, setLogoVariant }
})
