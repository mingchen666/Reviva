<script setup>
import { computed } from 'vue'
import { topologyNeighbors, topologyNodeState } from '../utils/learningTopology.js'
import { learningConceptSourcePresentation } from '../utils/learningConceptSourcePresentation.js'

const props = defineProps({
  topologyNode: { type: Object, required: true },
  nodes: { type: Array, required: true },
  edges: { type: Array, required: true },
  conceptSources: { type: Array, default: () => [] },
  reviewItems: { type: Array, required: true },
  studyItems: { type: Object, default: () => ({ nodeId: '', loading: false, error: '', notes: 0, attempts: 0 }) },
  pendingAction: { type: String, default: '' },
  openingTopologyLecture: Boolean,
  openingStudyResource: Boolean,
})
const emit = defineEmits(['open', 'open-source', 'open-notes', 'open-quiz', 'edit', 'branch', 'locate'])
const selectedNeighbors = computed(() => topologyNeighbors(props.nodes, props.edges, props.topologyNode.id))
const selectedTopologyState = computed(() => topologyNodeState(props.topologyNode, props.reviewItems.filter(item => item.node_id === props.topologyNode.id).length))
const sourceItems = computed(() => props.conceptSources.map(source => ({ source, ...learningConceptSourcePresentation(source) })))
</script>

<template>
  <aside class="topology-inspector thin-scroll" aria-label="知识点详情与依赖">
    <section class="topology-selection">
      <div class="topology-inspector-header" :data-state="selectedTopologyState.key">
        <p class="topology-inspector-label">当前知识点</p>
        <span class="topology-node-state"><i :class="selectedTopologyState.icon" aria-hidden="true" />{{ selectedTopologyState.label }}</span>
      </div>
      <h2 class="topology-inspector-title">{{ topologyNode.title }}</h2>
      <p v-if="topologyNode.summary" class="topology-inspector-summary">{{ topologyNode.summary }}</p>
      <button type="button" class="learning-page-button topology-inspector-open" :disabled="openingTopologyLecture" @click="emit('open', topologyNode)">
        <i class="ri-book-open-line" aria-hidden="true" />打开讲义
      </button>
      <div class="topology-inspector-actions">
        <button type="button" class="learning-page-button learning-page-button-quiet" :disabled="!!pendingAction" @click="emit('edit', topologyNode)">
          <i class="ri-edit-line" aria-hidden="true" />编辑知识点
        </button>
        <button type="button" class="learning-page-button learning-page-button-quiet" :disabled="!!pendingAction" @click="emit('branch', topologyNode.id)">
          <i class="ri-node-tree" aria-hidden="true" />创建分支
        </button>
      </div>
      <section class="topology-learning-resources" aria-label="当前知识点的学习资料">
        <h3>学习资料</h3>
        <div class="topology-learning-resource-list">
          <button type="button" class="topology-learning-resource" :disabled="openingStudyResource || !!pendingAction" @click="emit('open-notes', topologyNode)">
            <i class="ri-sticky-note-line" aria-hidden="true" />
            <span>笔记<small>{{ studyItems.nodeId === topologyNode.id ? (studyItems.loading ? '读取中…' : studyItems.error ? '暂不可用' : `${studyItems.notes} 条`) : '读取中…' }}</small></span>
            <i class="ri-arrow-right-s-line" aria-hidden="true" />
          </button>
          <button type="button" class="topology-learning-resource" :disabled="openingStudyResource || !!pendingAction" @click="emit('open-quiz', topologyNode)">
            <i class="ri-questionnaire-line" aria-hidden="true" />
            <span>小测<small>{{ studyItems.nodeId === topologyNode.id ? (studyItems.loading ? '读取中…' : studyItems.error ? '暂不可用' : `${studyItems.attempts} 次记录`) : '读取中…' }}</small></span>
            <i class="ri-arrow-right-s-line" aria-hidden="true" />
          </button>
        </div>
      </section>
      <section class="topology-sources" aria-label="概念来源记录">
        <h3>来源记录 <span>{{ sourceItems.length }}</span></h3>
        <ul v-if="sourceItems.length">
          <li v-for="(item, index) in sourceItems" :key="item.source.id || `${item.source.concept_id}:${index}`">
            <button v-if="item.canOpen" type="button" class="topology-source-open" :title="`定位来源：${item.title}`" @click="emit('open-source', { source: item.source })">
              <span>{{ item.title }}</span><i class="ri-arrow-right-up-line" aria-hidden="true" />
            </button>
            <p v-else class="topology-source-title">{{ item.title }}</p>
            <div class="topology-source-meta">
              <span class="topology-source-type">{{ item.typeLabel }}</span>
              <span class="topology-source-status" :data-state="item.statusKey">{{ item.statusLabel }}</span>
            </div>
            <p v-if="item.context" class="topology-source-context">{{ item.context }}</p>
          </li>
        </ul>
        <p v-else class="topology-sources-empty">暂无来源记录。</p>
      </section>
      <div v-for="(list, direction) in selectedNeighbors" :key="direction" class="topology-neighbors">
        <h3>{{ direction === 'before' ? '先学这些' : '接着学习' }} <span v-if="list.length">{{ list.length }}</span></h3>
        <ul v-if="list.length">
          <li v-for="node in list" :key="node.id">
            <button type="button" class="topology-neighbor" :disabled="!!pendingAction" @click="emit('locate', node)">
              <i :class="direction === 'before' ? 'ri-arrow-left-up-line' : 'ri-arrow-right-down-line'" aria-hidden="true" />
              <span>{{ node.title }}</span><i class="ri-arrow-right-s-line" aria-hidden="true" />
            </button>
          </li>
        </ul>
        <p v-else>{{ direction === 'before' ? '可从这里开始' : '暂无后续知识点' }}</p>
      </div>
    </section>
  </aside>
</template>
