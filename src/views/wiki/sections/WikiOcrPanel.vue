<script setup>
import { t } from '@/i18n'
import { computed } from 'vue'
import { isSupportedOcrProvider, isUsableOcrProvider } from '@/utils/ocrProviders'

const props = defineProps({
  providers: { type: Array, default: () => [] },
  jobs: { type: Array, default: () => [] },
  isDark: { type: Boolean, default: false },
})

const emit = defineEmits(['configure'])

const supportedProviders = computed(() => props.providers.filter(isSupportedOcrProvider))
const enabledCount = computed(() => supportedProviders.value.filter(isUsableOcrProvider).length)
const totalCount = computed(() => supportedProviders.value.length)
const pendingCount = computed(() => props.jobs.filter(item => ['pending', 'running', 'failed'].includes(item.status)).length)
const hintText = computed(() => {
  if (!totalCount.value) return t('knowledge.wiki.sections.wiki-ocr-panel.scanned-image-based-mixed-or-locally-unreadable-pdfs-n')
  if (!enabledCount.value) return t('knowledge.wiki.sections.wiki-ocr-panel.ocr-services-are-configured-but-none-are-enabled')
  return t('knowledge.wiki.sections.wiki-ocr-panel.pdfs-that-need-ocr-or-layout-parsing-automatically-use')
})
</script>

<template>
  <section>
    <div class="flex items-center justify-between">
      <h2 class="section-title" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ $t('knowledge.wiki.sections.wiki-ocr-panel.automatic-ocr') }}</h2>
      <button
        class="h-7 px-2 rounded-md text-[11px] flex items-center gap-1"
        :class="isDark ? 'text-brand-400 hover:bg-brand-400/10' : 'text-brand-500 hover:bg-brand-50'"
        @click="emit('configure')">
        <i class="ri-settings-3-line text-[12px]" />
        {{ $t('knowledge.wiki.sections.wiki-ocr-panel.settings') }}
      </button>
    </div>
    <div class="mt-2 ocr-box" :class="isDark ? 'bg-d0 text-wt-dim border border-bdr' : 'bg-white text-lt-aux border border-bdrF'">
      <span class="inline-flex items-center gap-1"><i class="ri-toggle-line text-[12px]" />{{ $t('knowledge.wiki.sections.wiki-ocr-panel.enable') }} {{ enabledCount }} / {{ totalCount }}</span>
      <span class="inline-flex items-center gap-1"><i class="ri-loader-4-line text-[12px]" />{{ $t('knowledge.wiki.sections.wiki-ocr-panel.tasks') }} {{ pendingCount }}</span>
    </div>
    <p class="mt-1.5 text-[10px] leading-relaxed" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ hintText }}</p>
  </section>
</template>

<style scoped>
.section-title {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.ocr-box {
  display: flex;
  align-items: center;
  gap: 10px;
  border-radius: 8px;
  padding: 7px 9px;
  font-size: 10px;
}
</style>
