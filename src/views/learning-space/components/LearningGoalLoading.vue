<script setup>
import { RouterLink } from 'vue-router'

defineProps({ goal: { type: Object, default: null } })
</script>

<template>
  <main class="learning-space learning-goal-loading" aria-busy="true" aria-label="正在打开学习目标">
    <header class="learning-page-header">
      <nav class="learning-location" aria-label="当前位置">
        <RouterLink class="learning-page-button learning-page-button-quiet" data-learning-all-goals :to="{ name: 'LearningSpace', query: { view: 'goals' } }">
          <i class="ri-arrow-left-line" aria-hidden="true" />所有目标
        </RouterLink>
        <i class="ri-arrow-right-s-line learning-location-separator" aria-hidden="true" />
        <span class="learning-goal-heading" :title="goal?.name || undefined">{{ goal?.name || '学习空间' }}</span>
      </nav>
    </header>
    <div class="loading-stage">
      <div class="loading-indicator" role="status" aria-live="polite" aria-atomic="true">
        <i class="ri-book-open-line" aria-hidden="true" />
        <span>加载中</span>
        <span class="loading-dots" aria-hidden="true">
          <span v-for="dot in 3" :key="dot" class="loading-dot" :style="{ animationDelay: `${(dot - 1) * 120}ms` }" />
        </span>
      </div>
    </div>
  </main>
</template>

<style scoped>
.learning-goal-loading { display: flex; height: 100%; min-width: 0; min-height: 0; flex-direction: column; overflow: hidden; background: var(--learning-surround); color: var(--ui-text-main); }
.loading-stage { display: grid; min-height: 0; flex: 1; place-items: center; padding: 24px; }
.loading-indicator { display: inline-flex; align-items: center; gap: 16px; color: var(--ui-text-main); font-size: 28px; font-weight: 500; line-height: 48px; }
.loading-indicator > i { color: var(--ui-accent-text); font-size: 48px; }
.loading-dots { display: inline-flex; height: 28px; align-items: center; gap: 8px; margin-left: 4px; color: var(--ui-accent-text); }
.loading-dot { width: 10px; height: 10px; border-radius: 50%; background: currentColor; opacity: .55; animation: learning-loading-dot 1050ms cubic-bezier(.45, 0, .55, 1) infinite; }
@keyframes learning-loading-dot { 0%, 60%, 100% { transform: translateY(0); opacity: .55; } 30% { transform: translateY(-8px); opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .loading-dot { animation: none; opacity: .65; } }
</style>
