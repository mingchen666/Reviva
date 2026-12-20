<script setup>
defineProps({
  quizAttempts: { type: Array, required: true },
  attemptsLoading: Boolean,
  attemptsError: { type: String, default: '' },
  nodeEvidence: { type: Array, required: true },
})
const emit = defineEmits(['record', 'retry'])
</script>

<template>
  <section class="learning-page-width">
    <div class="learning-section-head">
      <div><h3>我的学习记录</h3><p>记录自己的复述和疑问，帮助导师调整后续讲解。</p></div>
      <button type="button" class="learning-submit-button" @click="emit('record')"><i class="ri-add-line" aria-hidden="true" />记录状态</button>
    </div>
    <div class="learning-stat-grid">
      <div class="learning-stat-tile">
        <div class="learning-stat-label">最近一次小测</div>
        <div class="learning-stat-value">{{ attemptsLoading ? '…' : quizAttempts[0] ? `${quizAttempts[0].score}%` : '—' }}</div>
        <div class="learning-stat-hint">{{ attemptsLoading ? '正在加载测验记录' : attemptsError ? '读取失败，可重试' : quizAttempts[0] ? `${quizAttempts[0].total} 道题` : '完成小测后会显示在这里' }}</div>
      </div>
      <div class="learning-stat-tile">
        <div class="learning-stat-label">当前知识点的学习记录</div>
        <div class="learning-stat-value">{{ nodeEvidence.length }} <small>条</small></div>
        <div class="learning-stat-hint">包括复述、问题和小测结果</div>
      </div>
    </div>
    <div v-if="attemptsError && nodeEvidence.length" role="alert" class="learning-inline-alert"><i class="ri-error-warning-line" aria-hidden="true" /><span>{{ attemptsError }}</span><button type="button" :disabled="attemptsLoading" @click="emit('retry')">重试</button></div>
    <div v-if="nodeEvidence.length" class="learning-card-list">
      <article v-for="item in nodeEvidence" :key="item.id" class="learning-record-card">
        <div class="learning-record-head">
          <span class="learning-record-tag" :class="{ 'learning-record-tag--warning': item.detail?.state === 'needs_review' }">{{ item.kind === 'quiz_attempt' ? '小测结果' : item.detail?.state === 'needs_review' ? '需要复习' : item.detail?.state === 'has_question' ? '记录问题' : '理解复述' }}</span>
          <span v-if="item.kind === 'quiz_attempt'" class="learning-record-meta">得分 {{ item.detail?.score ?? 0 }}%</span>
        </div>
        <p class="learning-record-body">{{ item.detail?.quote || (item.kind === 'quiz_attempt' ? '已完成一次小测。' : '已记录学习状态。') }}</p>
      </article>
    </div>
    <div v-else-if="attemptsLoading" class="learning-empty-card" role="status">
      <span class="learning-empty-icon"><i class="ri-loader-4-line learning-task-spinner" aria-hidden="true" /></span>
      <p>正在加载学习记录…</p>
    </div>
    <div v-else-if="attemptsError" class="learning-empty-card">
      <span class="learning-empty-icon"><i class="ri-error-warning-line" aria-hidden="true" /></span>
      <h3>暂时无法读取测验记录</h3>
      <p>{{ attemptsError }}</p>
      <div class="learning-empty-actions">
        <button type="button" class="learning-page-button" @click="emit('retry')"><i class="ri-refresh-line" aria-hidden="true" />重新读取</button>
      </div>
    </div>
    <div v-else class="learning-empty-card">
      <span class="learning-empty-icon"><i class="ri-chat-check-line" aria-hidden="true" /></span>
      <h3>还没有学习记录</h3>
      <p>用自己的话写一句复述，留下第一条学习证据。</p>
      <div class="learning-empty-actions">
        <button type="button" class="learning-page-button" @click="emit('record')">记录当前理解<i class="ri-arrow-right-line" aria-hidden="true" /></button>
      </div>
    </div>
  </section>
</template>
