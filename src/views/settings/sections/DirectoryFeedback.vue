<script setup>
import { computed } from 'vue'
import { i18n, resolvedLocale, t } from '@/i18n'

const props = defineProps({ result: { type: Object, required: true } })
const known = computed(() => Object.hasOwn(i18n.global.getLocaleMessage('zh-CN').settings.directory.errors, props.result.errorCode))
const message = computed(() => {
  const { key, params, errorCode, errorParams } = props.result
  if (!known.value) return t(`settings.directory.status.${key || 'unavailable'}`, params)
  const values = errorParams?.paths ? { paths: errorParams.paths.join(resolvedLocale.value === 'en' ? ', ' : '、') } : errorParams
  return t(`settings.directory.errors.${errorCode}`, values)
})
</script>

<template>
  <div class="feedback fs-caption min-w-0 select-text" :role="result.ok ? 'status' : 'alert'">
    {{ message }}
    <details v-if="result.error && (!known || ['database', 'migrationDatabase'].includes(result.errorCode))">
      <summary class="cursor-pointer">{{ t('common.details') }}</summary>
      <div class="whitespace-pre-wrap">{{ result.error }}</div>
    </details>
  </div>
</template>

<style scoped>
.feedback { overflow-wrap: anywhere; }
summary:focus-visible { outline: 2px solid var(--brand); }
</style>
