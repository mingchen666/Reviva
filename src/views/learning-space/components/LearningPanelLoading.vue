<script setup>
defineProps({ label: { type: String, default: '正在加载学习内容…' } })
</script>

<template>
  <div class="learning-panel-loading" role="status" aria-live="polite" aria-busy="true">
    <i class="ri-loader-4-line animate-spin" aria-hidden="true" />
    <span>{{ label }}</span>
  </div>
</template>

<style scoped>
.learning-panel-loading {
  display: flex;
  min-height: max(220px, 100%);
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 8px;
  box-sizing: border-box;
  color: var(--ui-text-sub);
  font-size: 13px;
}

.learning-panel-loading i {
  color: var(--ui-accent-text);
  font-size: 16px;
}
</style>
