<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import LearningPathFeedback from './LearningPathFeedback.vue'
import { goalLocation } from '../utils/goalNavigation.js'
import { sourceKey } from '@/utils/learningSourceRefs.js'

const props = defineProps({
  goal: { type: Object, required: true },
  isDemo: Boolean,
  generation: { type: Object, required: true },
  request: { type: String, default: '' },
  pendingAction: { type: String, default: '' },
})
const emit = defineEmits(['update:request', 'prepare', 'cancel', 'add-node'])
const pathRequest = computed({ get: () => props.request, set: value => emit('update:request', value) })
</script>

<template>
  <div class="learning-path-start">
    <section class="learning-path-plan" aria-labelledby="learning-path-plan-title">
      <header class="learning-path-plan-header">
        <p class="learning-path-saved"><i class="ri-checkbox-circle-line" aria-hidden="true" />目标已保存</p>
        <h2 id="learning-path-plan-title">规划学习路径</h2>
        <p>让 AI 起草知识点和讲义，检查后再加入你的路径。</p>
      </header>
      <div class="learning-path-plan-columns">
        <div class="learning-path-plan-main">
          <div v-show="!generation.busy" class="learning-flow-field">
            <label for="learning-path-request">希望路径侧重什么？ <small>可选</small></label>
            <textarea id="learning-path-request" v-model="pathRequest" class="learning-field" rows="3" maxlength="5000"
              placeholder="例如，从实际例子开始，先理解再练习。" :disabled="generation.busy" />
          </div>
          <div v-show="!generation.busy" class="learning-path-plan-actions">
            <button type="button" class="learning-submit-button" :aria-busy="generation.busy" :disabled="generation.busy || !!pendingAction || !generation.hasModel" @click="emit('prepare')">
              <i class="ri-sparkling-line" aria-hidden="true" />{{ generation.error ? '重新检查需求' : '整理需求并规划' }}
            </button>
            <button type="button" class="learning-flow-secondary" :disabled="generation.busy || !!pendingAction" @click="emit('add-node')">手动添加知识点</button>
          </div>
          <LearningPathFeedback :busy="generation.busy" :progress="generation.progress" :model-missing="!generation.hasModel" :error="generation.error"
            :cancelling="generation.cancelling" :cancelled="generation.cancelled" :can-cancel="generation.canCancel" @cancel="emit('cancel')" />
        </div>
        <aside class="learning-path-context" aria-label="规划依据">
          <h3>这次学习</h3>
          <dl>
            <div><dt>目标</dt><dd>{{ goal.name }}</dd></div>
            <div v-if="goal.description"><dt>期望成果</dt><dd class="learning-path-context-long">{{ goal.description }}</dd></div>
            <div v-if="goal.prior_knowledge"><dt>已有基础</dt><dd class="learning-path-context-long">{{ goal.prior_knowledge }}</dd></div>
            <div>
              <dt>已关联资料</dt>
              <dd v-if="goal.sources?.length">
                <ul>
                  <li v-for="source in goal.sources.slice(0, 3)" :key="sourceKey(source)">
                    <i class="ri-file-text-line" aria-hidden="true" /><span>{{ source.name || '未命名资料' }}</span>
                  </li>
                </ul>
                <span v-if="goal.sources.length > 3">共 {{ goal.sources.length }} 项</span>
              </dd>
              <dd v-else>暂无资料</dd>
            </div>
          </dl>
          <RouterLink v-if="!generation.busy" class="learning-task-link" :to="goalLocation(goal.id, isDemo, 'LearningGoalSettings')">
            修改规划依据 <i class="ri-arrow-right-line" aria-hidden="true" />
          </RouterLink>
        </aside>
      </div>
    </section>
  </div>
</template>
