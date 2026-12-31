<script setup>
import { computed, ref, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import { useAppBrandingStore } from '@/stores/appBranding'
import { DEFAULT_LOGO_VARIANT, getLogoAssetPath, resolveLogoVariant } from '@/assets/branding/logoVariants'

const props = defineProps({
  variant: { type: String, default: '' },
  display: { type: String, default: 'full' },
  mode: { type: String, default: 'auto' },
  alt: { type: String, default: 'Reviva' },
})

const appStore = useAppStore()
const brandingStore = useAppBrandingStore()
const fallbackToClassic = ref(false)
const fallbackToPng = ref(false)

const requestedVariant = computed(() => resolveLogoVariant(props.variant || brandingStore.logoVariant))
const activeVariant = computed(() => fallbackToClassic.value ? DEFAULT_LOGO_VARIANT : requestedVariant.value)
const colorMode = computed(() => {
  if (props.mode === 'light' || props.mode === 'dark') return props.mode
  return appStore.isDark ? 'dark' : 'light'
})
const source = computed(() => fallbackToPng.value
  ? (colorMode.value === 'dark' ? './logo-dark.png' : './logo-light.png')
  : getLogoAssetPath(activeVariant.value, props.display, colorMode.value))

watch([requestedVariant, colorMode, () => props.display], () => {
  fallbackToClassic.value = false
  fallbackToPng.value = false
})

function onImageError(event) {
  if (event.target.getAttribute('src') !== source.value || fallbackToPng.value) return
  if (activeVariant.value !== DEFAULT_LOGO_VARIANT) {
    fallbackToClassic.value = true
    return
  }
  fallbackToPng.value = true
}
</script>

<template>
  <img
    :key="source"
    :src="source"
    :alt="props.alt"
    class="app-logo block shrink-0 object-contain"
    draggable="false"
    @error="onImageError"
  />
</template>
