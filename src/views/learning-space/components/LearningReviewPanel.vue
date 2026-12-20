<script setup>
import { computed } from 'vue'
import { quizAnswerLabel } from '../utils/quizAnswers.js'

const props = defineProps({
  goal: { type: Object, required: true },
  nodes: { type: Array, required: true },
  reviewItems: { type: Array, required: true },
  reviewItemsBusy: Boolean,
  reviewItemsError: { type: String, default: '' },
  reviewScopeDirty: Boolean,
  pendingAction: { type: String, default: '' },
  selectedNodes: { type: Array, required: true },
  scopeText: { type: String, default: '' },
})
const emit = defineEmits(['update:selectedNodes', 'update:scopeText', 'refresh', 'confirm-scope', 'open-node', 'ask', 'clear-item'])
const selectedReviewNodes = computed({ get: () => props.selectedNodes, set: value => emit('update:selectedNodes', value) })
const reviewScopeText = computed({ get: () => props.scopeText, set: value => emit('update:scopeText', value) })
</script>

<template>
  <section class="learning-page-width">
    <div class="learning-section-head">
      <div><h3>复习清单与薄弱题</h3><p>答错或标记没把握的题会保留在这里。最近答对不会直接等同于完全掌握。</p></div>
      <button type="button" class="learning-page-button" :disabled="reviewItemsBusy" @click="emit('refresh')"><i :class="reviewItemsBusy ? 'ri-loader-4-line learning-task-spinner' : 'ri-refresh-line'" aria-hidden="true" />刷新</button>
    </div>
    <div class="learning-surface-card">
      <div class="learning-surface-card-head">
        <div><h4>复习范围</h4><p>没有老师提纲时，从当前知识点选择范围。确认后导师会按这份清单组织复习。</p></div>
        <div class="learning-review-head-right">
          <template v-if="nodes.length > 1">
            <button type="button" class="learning-review-bulk-btn" :disabled="!!pendingAction || selectedReviewNodes.length === nodes.length" @click="selectedReviewNodes = nodes.map(node => node.id)">全选</button>
            <button type="button" class="learning-review-bulk-btn" :disabled="!!pendingAction || !selectedReviewNodes.length" @click="selectedReviewNodes = []">清空</button>
          </template>
          <span role="status" class="learning-scope-status" :data-state="!goal.reviewList ? 'empty' : reviewScopeDirty ? 'dirty' : 'confirmed'">{{ !goal.reviewList ? '尚未确认' : reviewScopeDirty ? '有修改未保存' : '已确认' }}</span>
        </div>
      </div>
      <div class="learning-review-chips" role="group" aria-label="选择复习范围内的知识点">
        <button v-for="node in nodes" :key="node.id" type="button" class="learning-review-chip" :aria-pressed="selectedReviewNodes.includes(node.id)" :disabled="!!pendingAction" @click="selectedReviewNodes = selectedReviewNodes.includes(node.id) ? selectedReviewNodes.filter(id => id !== node.id) : [...selectedReviewNodes, node.id]">
          <i :class="selectedReviewNodes.includes(node.id) ? 'ri-checkbox-fill' : 'ri-checkbox-blank-line'" aria-hidden="true" />{{ node.title }}
        </button>
        <p v-if="!nodes.length" class="learning-record-meta">先在学习路径里添加知识点，再选择复习范围。</p>
      </div>
      <div class="learning-review-scope-bar">
        <input v-model="reviewScopeText" class="learning-field" aria-label="复习范围说明" maxlength="2000" placeholder="例如：期末考试第 1–3 章" />
        <span class="learning-review-count">已选 {{ selectedReviewNodes.length }} / {{ nodes.length }}</span>
        <button type="button" class="learning-submit-button" :disabled="!selectedReviewNodes.length || !reviewScopeDirty || !!pendingAction" :title="!selectedReviewNodes.length ? '至少选择一个知识点' : !reviewScopeDirty ? '范围没有变化' : ''" @click="emit('confirm-scope')">{{ pendingAction === 'review-scope' ? '正在保存…' : goal.reviewList ? '更新范围' : '确认范围' }}</button>
      </div>
    </div>
    <div v-if="reviewItemsError" role="alert" class="learning-inline-alert"><i class="ri-error-warning-line" aria-hidden="true" /><span>{{ reviewItemsError }}</span><button type="button" :disabled="reviewItemsBusy" @click="emit('refresh')">重试</button></div>
    <div v-if="reviewItems.length" class="learning-card-list">
      <article v-for="item in reviewItems" :key="item.id" class="learning-record-card">
        <div class="learning-record-head">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="learning-record-tag" :class="{ 'learning-record-tag--warning': item.uncertain }">{{ item.uncertain ? '没把握' : '待复习' }}</span>
              <button
                v-if="nodes.find(node => node.id === item.node_id)"
                type="button"
                class="learning-record-node-link"
                title="跳转到该知识点讲义"
                @click="emit('open-node', item.node_id)"
              >
                <i class="ri-book-open-line" aria-hidden="true" />{{ nodes.find(node => node.id === item.node_id).title }}
              </button>
            </div>
            <p class="learning-record-body">{{ item.question?.q || '题目已失效' }}</p>
            <details v-if="item.question?.answer !== undefined || item.question?.explanation" class="learning-review-answer">
              <summary><i class="ri-eye-line" aria-hidden="true" />查看答案与解析</summary>
              <div class="learning-review-answer-body">
                <p v-if="item.question?.answer !== undefined"><strong>正确答案：</strong>{{ quizAnswerLabel(item.question, item.question.answer) }}</p>
                <p v-if="item.question?.explanation">{{ item.question.explanation }}</p>
              </div>
            </details>
          </div>
          <div class="learning-record-actions">
            <button v-if="item.question?.q" type="button" class="learning-page-button learning-record-tutor-btn" @click="emit('ask', item)"><i class="ri-sparkling-line" aria-hidden="true" />导师带练</button>
            <button type="button" class="learning-page-button" :disabled="!!pendingAction" @click="emit('clear-item', item)">移出列表</button>
          </div>
        </div>
      </article>
    </div>
    <div v-else-if="reviewItemsBusy" role="status" class="learning-empty-card">
      <span class="learning-empty-icon"><i class="ri-loader-4-line learning-task-spinner" aria-hidden="true" /></span>
      <p>正在加载待复习题…</p>
    </div>
    <div v-else-if="!reviewItemsError" class="learning-empty-card">
      <span class="learning-empty-icon learning-empty-icon--success"><i class="ri-checkbox-circle-line" aria-hidden="true" /></span>
      <h3>当前没有待复习题</h3>
      <p>提交小测后，答错或标记没把握的题会在这里出现。</p>
    </div>
  </section>
</template>
