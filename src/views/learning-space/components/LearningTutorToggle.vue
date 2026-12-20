<script setup>
import { computed, ref } from 'vue'
import LearningTooltip from './LearningTooltip.vue'

const props = defineProps({ open: Boolean, busy: Boolean, hasDraft: Boolean })
const emit = defineEmits(['toggle'])
const buttonEl = ref(null)
const label = computed(() => props.open ? '收起导师' : '展开导师')
const hint = computed(() => [
  props.open ? '收起右侧导师面板，专注阅读' : '展开右侧导师面板，继续目标对话',
  props.busy ? '导师正在回复' : props.hasDraft ? '有未发送的问题' : '',
].filter(Boolean).join(' · '))
defineExpose({ focus: () => buttonEl.value?.focus() })
</script>

<template>
  <LearningTooltip id="learning-tutor-toggle" ref="buttonEl" :label="hint" type="button" class="learning-tutor-toggle learning-quiet-button relative" :aria-label="label + '对话' + (busy ? '，正在回复' : hasDraft && !open ? '，有未发送的问题' : '')" :aria-expanded="open" aria-controls="learning-tutor" @click="emit('toggle')">
    <i :class="busy ? 'ri-loader-4-line animate-spin' : open ? 'ri-sidebar-fold-line' : 'ri-sidebar-unfold-line'" aria-hidden="true" />
    <span>导师</span>
    <span v-if="hasDraft && !open" class="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-brand-500" aria-hidden="true" />
  </LearningTooltip>
</template>
