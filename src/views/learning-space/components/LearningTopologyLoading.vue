<script setup>
defineProps({
  label: { type: String, default: '正在加载关系图…' },
  overlay: Boolean,
})
</script>

<template>
  <section class="topology-loading" :class="{ 'is-overlay': overlay }" role="status" aria-live="polite" aria-busy="true">
    <div class="topology-loading-dots" aria-hidden="true"><span /><span /><span /></div>
    <span class="topology-loading-label">{{ label }}</span>
  </section>
</template>

<style scoped>
.topology-loading {
  display: flex;
  min-width: 0;
  min-height: 280px;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  box-sizing: border-box;
  padding: 24px;
  overflow: hidden;
  border: 1px solid var(--ui-border-card);
  border-radius: var(--ui-radius-card, 12px);
  background-color: var(--topology-canvas-bg, var(--learning-paper));
  background-image: radial-gradient(color-mix(in srgb, var(--ui-text-main) 10%, transparent) 0.8px, transparent 0.8px);
  background-size: 24px 24px;
}

.topology-loading.is-overlay {
  position: absolute;
  z-index: 1;
  inset: 0;
  min-height: 0;
  border: 0;
  border-radius: 0;
  background-color: var(--topology-canvas-bg, var(--learning-paper));
  background-image: radial-gradient(color-mix(in srgb, var(--ui-text-main) 10%, transparent) 0.8px, transparent 0.8px);
}

.topology-loading-dots { display: flex; align-items: center; gap: 6px; height: 14px; }
.topology-loading-dots span {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--ui-accent-text) 64%, var(--ui-text-sub));
  animation: topology-dot-bounce 900ms ease-in-out infinite;
}
.topology-loading-dots span:nth-child(2) { animation-delay: 140ms; }
.topology-loading-dots span:nth-child(3) { animation-delay: 280ms; }
.topology-loading-label { color: var(--ui-text-sub); font-size: 13px; line-height: 1.5; }

@keyframes topology-dot-bounce {
  0%, 60%, 100% { opacity: .48; transform: translateY(0); }
  30% { opacity: 1; transform: translateY(-5px); }
}

@media (prefers-reduced-motion: reduce) {
  .topology-loading-dots span { animation: none; opacity: .72; }
}
</style>
