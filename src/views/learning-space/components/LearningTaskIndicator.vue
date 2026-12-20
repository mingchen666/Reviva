<script setup>
defineProps({ stopping: Boolean })
</script>

<template>
  <span class="learning-task-indicator" :data-state="stopping ? 'stopping' : 'active'" aria-hidden="true">
    <span class="learning-task-indicator-track" />
    <span class="learning-task-indicator-arc" />
    <i :class="stopping ? 'ri-stop-line' : 'ri-book-open-line'" />
  </span>
</template>

<style scoped>
.learning-task-indicator { position: relative; display: inline-grid; place-items: center; width: var(--learning-indicator-size, 36px); height: var(--learning-indicator-size, 36px); flex: none; color: var(--ui-accent-text); }
.learning-task-indicator-track, .learning-task-indicator-arc { position: absolute; inset: 0; border: 1.5px solid; border-radius: 50%; pointer-events: none; }
.learning-task-indicator-track { border-color: var(--ui-accent-soft-border); }
.learning-task-indicator-arc { border-color: currentColor transparent transparent; animation: learning-indicator-orbit 1600ms linear infinite; }
.learning-task-indicator > i { display: grid; place-items: center; width: 100%; height: 100%; font-size: calc(var(--learning-indicator-size, 36px) * .47); line-height: 1; }
.learning-task-indicator > i::before { display: block; line-height: 1; }
.learning-task-indicator[data-state='stopping'] { color: var(--ui-text-sub); }
.learning-task-indicator[data-state='stopping'] .learning-task-indicator-arc { animation-play-state: paused; opacity: .4; }
@keyframes learning-indicator-orbit { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .learning-task-indicator-arc { animation: none; } }
</style>
