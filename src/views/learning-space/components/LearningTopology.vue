<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Graph } from '@antv/g6'
import { getWorkspaceStorageKey } from '../../../utils/workspaceStorage.js'
import { createTopologyCard, TOPOLOGY_NODE_SIZE, topologyDocumentState, topologyNeighbors } from '../utils/learningTopology.js'
import LearningTooltip from './LearningTooltip.vue'
import '../styles/learning-topology.css'

const props = defineProps({
  active: { type: Boolean, default: true },
  goalId: { type: String, default: '' },
  nodes: { type: Array, default: () => [] },
  edges: { type: Array, default: () => [] },
  selectedId: { type: String, default: '' },
  reviewItems: { type: Array, default: () => [] },
  themeKey: { type: String, default: '' },
  editing: Boolean,
})
const emit = defineEmits(['select', 'open', 'add', 'manage', 'connect', 'loading-change'])
const nodeDimensions = { '--topology-node-width': TOPOLOGY_NODE_SIZE[0] + 'px', '--topology-node-height': TOPOLOGY_NODE_SIZE[1] + 'px' }
const minimumReadableZoom = 0.75
const boardEl = ref(null)
const canvasEl = ref(null)
const searchEl = ref(null)
const searchInput = ref(null)
const loading = ref(false)
const error = ref('')
const zoom = ref(100)
const query = ref('')
const relatedOnly = ref(false)
const connectMode = ref(false)
const searchOpen = ref(false)
const activeMatch = ref(-1)
const matches = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase()
  return needle ? props.nodes.filter(node => `${node.title} ${node.summary || ''}`.toLocaleLowerCase().includes(needle)) : []
})
const foundIds = computed(() => new Set(matches.value.map(node => node.id)))
const searchExpanded = computed(() => searchOpen.value && !!query.value.trim())
const validEdges = computed(() => {
  const ids = new Set(props.nodes.map(node => node.id))
  return props.edges.filter(edge => ids.has(edge.from_node_id) && ids.has(edge.to_node_id))
})
const selectedNeighbors = computed(() => topologyNeighbors(props.nodes, validEdges.value, props.selectedId))
const relationIds = computed(() => {
  const { before, after } = selectedNeighbors.value
  return new Set([props.selectedId, ...before.map(node => node.id), ...after.map(node => node.id)])
})
const contentKey = computed(() => JSON.stringify([
  props.goalId,
  props.nodes.map(node => [node.id, node.title, node.summary, node.status, !!node.is_branch, topologyDocumentState(node).key]),
  validEdges.value.map(edge => [edge.from_node_id, edge.to_node_id]),
  props.reviewItems.map(item => item.node_id).sort(),
]))
const selectionKey = computed(() => JSON.stringify([
  props.selectedId, props.themeKey, relatedOnly.value, searchExpanded.value, [...foundIds.value].sort(),
]))
let graph, observer, revision = 0, disposed = false
let graphGoalId = ''
let selectionRevision = 0
let renderedContentKey = ''
let renderedSelectionKey = ''
const operations = new WeakMap()
let retiring = Promise.resolve()

function track(instance, promise) {
  let tasks = operations.get(instance)
  if (!tasks) { tasks = new Set(); operations.set(instance, tasks) }
  tasks.add(promise)
  promise.then(() => tasks.delete(promise), () => tasks.delete(promise))
  return promise
}

function color(token) { return getComputedStyle(boardEl.value).getPropertyValue(token).trim() }
function updateZoom() { if (graph && !loading.value && !disposed) zoom.value = Math.round(graph.getZoom() * 100) }
function nodePositionStorageKey(goalId) {
  return getWorkspaceStorageKey('learning-space-topology-layout:v1:' + goalId)
}
function saveNodePositions(instance, goalId) {
  if (!goalId) return
  const positions = {}
  for (const node of instance.getNodeData()) {
    const position = instance.getElementPosition(node.id)
    if (position?.length === 2 && position.every(Number.isFinite)) positions[node.id] = position
  }
  try { localStorage.setItem(nodePositionStorageKey(goalId), JSON.stringify(positions)) } catch {}
}
function savedNodePositions(goalId, nodeIds) {
  if (!goalId) return {}
  try {
    const stored = JSON.parse(localStorage.getItem(nodePositionStorageKey(goalId)) || '{}')
    return Object.fromEntries(nodeIds
      .filter(id => Array.isArray(stored[id]) && stored[id].length === 2 && stored[id].every(Number.isFinite))
      .map(id => [id, stored[id]]))
  } catch { return {} }
}
function destroy() {
  observer?.disconnect()
  observer = null
  const previous = graph
  graph = null
  previous?.off('aftertransform', updateZoom)
  // Both render() and draw() call G6's async prepare(). Finish all queued work
  // before destruction so prepare cannot resume against a missing camera.
  if (previous) {
    const pending = [...(operations.get(previous) || [])]
    const previousGoalId = graphGoalId
    retiring = retiring.then(async () => {
      await Promise.allSettled(pending)
      saveNodePositions(previous, previousGoalId)
      previous.destroy()
      operations.delete(previous)
    })
  }
  graphGoalId = ''
  return retiring
}
async function viewport(action) {
  const instance = graph
  if (!props.active || !instance || loading.value) return
  try {
    await track(instance, action(instance))
    if (instance === graph) updateZoom()
  } catch (cause) {
    if (!disposed && instance === graph) error.value = cause.message || '视图调整失败，请重试。'
  }
}
async function fit() {
  await viewport(async instance => {
    await instance.fitView({}, false)
    if (instance !== graph) return
    if (instance.getZoom() > 1) { await instance.zoomTo(1, false); await instance.fitCenter(false) }
  })
}
async function focusNode(id = props.selectedId, actualSize = false) {
  if (!id) return
  await viewport(async instance => {
    if (actualSize) await instance.zoomTo(1, false)
    if (instance === graph) await instance.focusElement(id, false)
  })
}
defineExpose({ focusNode })
function cardNode(event) {
  const card = event.target.closest?.('.topology-node')
  return card && props.nodes.find(node => node.id === card.dataset.nodeId)
}
function select(event) { const node = cardNode(event); if (node) emit('select', node) }
function open(event) { const node = cardNode(event); if (node) emit('open', node) }
// 卡片是画布里的可聚焦按钮。浏览器聚焦视野外的卡片时会滚动 overflow:hidden 的容器，HTML 卡片会和画布上的连线错开；
// 这里把关系图区块和画布内的这类滚动归零，再由 G6 平移视图把卡片移进来。搜索框自身的横向滚动不处理。
function resetCanvasScroll(event) {
  const target = event.target
  if (!(target instanceof Element) || (target !== boardEl.value && !canvasEl.value?.contains(target))) return
  if (target.scrollLeft || target.scrollTop) { target.scrollLeft = 0; target.scrollTop = 0 }
}
function revealFocusedCard(event) {
  const card = event.target.closest?.('.topology-node')
  if (!card || !graph || loading.value) return
  requestAnimationFrame(() => {
    if (disposed || !card.isConnected || document.activeElement !== card || !canvasEl.value) return
    const stage = canvasEl.value.getBoundingClientRect()
    const rect = card.getBoundingClientRect()
    const margin = 12
    if (rect.left >= stage.left + margin && rect.right <= stage.right - margin && rect.top >= stage.top + margin && rect.bottom <= stage.bottom - margin) return
    viewport(instance => instance.focusElement(card.dataset.nodeId, false))
  })
}
function onCardKeydown(event) {
  const card = event.target.closest?.('.topology-node')
  if (!card || event.key !== 'Enter' || !event.shiftKey) return
  event.preventDefault()
  const node = props.nodes.find(item => item.id === card.dataset.nodeId)
  if (node) emit('open', node)
}
function clearSearch() {
  query.value = ''
  activeMatch.value = -1
  searchInput.value?.focus()
}
function chooseMatch(node) {
  if (!node) return
  query.value = ''
  searchOpen.value = false
  emit('select', node, true)
}
function searchKey(event) {
  if (event.isComposing || !query.value.trim()) return
  if (event.key === 'Escape') {
    event.preventDefault()
    clearSearch()
    return
  }
  if (!matches.value.length) return
  if (event.key === 'Enter') {
    event.preventDefault()
    chooseMatch(matches.value[Math.max(0, activeMatch.value)])
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    searchOpen.value = true
    const count = matches.value.length
    const current = activeMatch.value
    activeMatch.value = current < 0
      ? (event.key === 'ArrowDown' ? 0 : count - 1)
      : (current + (event.key === 'ArrowDown' ? 1 : count - 1)) % count
    nextTick(() => document.getElementById(`learning-topology-match-${activeMatch.value}`)?.scrollIntoView({ block: 'nearest' }))
  }
}
function closeSearch(event) {
  if (!searchEl.value?.contains(event.relatedTarget)) searchOpen.value = false
}
async function updateSelection() {
  const instance = graph
  if (!props.active || !instance || loading.value || disposed) return
  const ticket = ++selectionRevision
  const neighbors = relationIds.value
  const before = new Set(selectedNeighbors.value.before.map(node => node.id))
  const after = new Set(selectedNeighbors.value.after.map(node => node.id))
  const found = searchExpanded.value ? foundIds.value : new Set()
  const focusingRelations = relatedOnly.value && !found.size
  for (const card of canvasEl.value.querySelectorAll('.topology-node')) {
    const id = card.dataset.nodeId
    card.setAttribute('aria-pressed', String(id === props.selectedId))
    card.dataset.related = String(id !== props.selectedId && neighbors.has(id))
    card.dataset.match = String(found.has(id))
    card.dataset.muted = String((focusingRelations && !neighbors.has(id))
      || (found.size > 0 && !found.has(id) && id !== props.selectedId))
    const relation = id === props.selectedId ? 'current' : before.has(id) ? 'before' : after.has(id) ? 'after' : ''
    card.dataset.relation = relation
    const label = card.querySelector('.topology-node-relation')
    label.textContent = { current: '当前', before: '前置', after: '后续' }[relation] || ''
    label.hidden = !relation
  }
  const emphasis = color('--ui-accent-text')
  const neutral = color('--ui-text-dim')
  instance.updateEdgeData(validEdges.value.map(edge => {
    const active = edge.from_node_id === props.selectedId || edge.to_node_id === props.selectedId
    const muted = (focusingRelations && !active) || (found.size && !found.has(edge.from_node_id) && !found.has(edge.to_node_id))
    return {
      id: `${edge.from_node_id}-${edge.to_node_id}`,
      style: { stroke: active ? emphasis : neutral, lineWidth: active ? 2.25 : 1.5, opacity: muted ? 0.2 : (active ? 1 : 0.75) },
    }
  }))
  try { await track(instance, instance.draw()) } catch (cause) {
    if (!disposed && graph === instance && ticket === selectionRevision) error.value = cause.message || '节点状态更新失败，请重试。'
    return
  }
  if (!disposed && graph === instance && ticket === selectionRevision) renderedSelectionKey = selectionKey.value
}
async function render() {
  if (!props.active) return
  const ticket = ++revision
  await nextTick()
  if (disposed || ticket !== revision || !canvasEl.value) return
  await destroy()
  if (disposed || ticket !== revision || !canvasEl.value) return
  error.value = ''
  loading.value = !!props.nodes.length
  if (!props.nodes.length) return
  const reviewCounts = new Map()
  for (const item of props.reviewItems) reviewCounts.set(item.node_id, (reviewCounts.get(item.node_id) || 0) + 1)
  const connections = new Map(props.nodes.map(node => [node.id, { incoming: 0, outgoing: 0 }]))
  for (const edge of validEdges.value) {
    connections.get(edge.from_node_id).outgoing++
    connections.get(edge.to_node_id).incoming++
  }
  const edgeColor = color('--ui-text-dim')
  const instance = new Graph({
    container: canvasEl.value,
    animation: false,
    autoFit: 'view',
    padding: [32, 32, 56, 32],
    zoomRange: [0.15, 2],
    data: {
      nodes: props.nodes.map(node => ({ id: node.id, data: { node } })),
      edges: validEdges.value.map(edge => ({ id: `${edge.from_node_id}-${edge.to_node_id}`, source: edge.from_node_id, target: edge.to_node_id })),
    },
    node: {
      type: 'html',
      style: {
        size: TOPOLOGY_NODE_SIZE, dx: -TOPOLOGY_NODE_SIZE[0] / 2, dy: -TOPOLOGY_NODE_SIZE[1] / 2,
        innerHTML: datum => createTopologyCard(datum.data.node, reviewCounts.get(datum.id) || 0, connections.get(datum.id)),
        ports: [{ key: 'in', placement: 'left' }, { key: 'out', placement: 'right' }],
      },
    },
    edge: {
      type: 'cubic-horizontal',
      style: { sourcePort: 'out', targetPort: 'in', stroke: datum => datum.style?.stroke || edgeColor, lineWidth: datum => datum.style?.lineWidth || 1.5, opacity: datum => datum.style?.opacity ?? 1, endArrow: true, endArrowType: 'triangle', endArrowSize: 8, endArrowOffset: 4 },
    },
    layout: { type: 'dagre', rankdir: 'LR', nodesep: 32, ranksep: 68, nodeSize: TOPOLOGY_NODE_SIZE },
    behaviors: [
      'drag-canvas',
      'zoom-canvas',
      { type: 'drag-element', key: 'drag-nodes', enable: () => !connectMode.value && !props.editing, onFinish: () => saveNodePositions(instance, props.goalId) },
      {
        type: 'create-edge',
        key: 'connect-dependency',
        trigger: 'drag',
        enable: () => connectMode.value && !props.editing,
        style: { stroke: color('--ui-accent'), lineWidth: 2, endArrow: true },
        onCreate: edge => {
          if (edge.source && edge.target && edge.source !== edge.target) {
            emit('connect', { from: edge.source, to: edge.target })
          }
          return undefined
        },
      },
    ],
  })
  graph = instance
  graphGoalId = props.goalId
  instance.on('node:dragend', () => saveNodePositions(instance, props.goalId))
  instance.on('aftertransform', updateZoom)
  try {
    await track(instance, instance.render())
    if (disposed || instance !== graph || ticket !== revision) return
    if (!props.active) return
    const positions = savedNodePositions(props.goalId, props.nodes.map(node => node.id))
    if (Object.keys(positions).length) await track(instance, instance.translateElementTo(positions, false))
    if (disposed || instance !== graph || ticket !== revision) return
    loading.value = false
    await fit()
    if (instance === graph && instance.getZoom() < minimumReadableZoom) await focusNode(props.selectedId, true)
    await updateSelection()
    if (disposed || graph !== instance) return
    renderedContentKey = contentKey.value
    observer = new ResizeObserver(() => {
      if (graph !== instance || !canvasEl.value) return
      const { clientWidth, clientHeight } = canvasEl.value
      if (clientWidth > 0 && clientHeight > 0) instance.resize(clientWidth, clientHeight)
    })
    observer.observe(canvasEl.value)
  } catch (cause) {
    if (!disposed && graph === instance) { loading.value = false; error.value = cause.message || '关系图暂时无法显示。' }
  }
}
// Selecting a node and searching do not relayout or reset the viewport.
watch([contentKey, () => props.active], ([key, active]) => {
  if (!active) { ++revision; return }
  if (!graph || renderedContentKey !== key) {
    render()
    return
  }
  nextTick(() => {
    if (!props.active || !graph || !canvasEl.value) return
    const { clientWidth, clientHeight } = canvasEl.value
    if (clientWidth > 0 && clientHeight > 0) graph.resize(clientWidth, clientHeight)
    if (renderedSelectionKey !== selectionKey.value) updateSelection()
  })
}, { immediate: true, flush: 'post' })
watch(loading, value => emit('loading-change', value), { immediate: true })
watch(() => props.goalId, () => { connectMode.value = false })
watch(query, () => { activeMatch.value = -1 })
watch(selectionKey, () => { if (props.active) updateSelection() }, { flush: 'post' })
onMounted(() => boardEl.value?.addEventListener('scroll', resetCanvasScroll, true))
onBeforeUnmount(() => { boardEl.value?.removeEventListener('scroll', resetCanvasScroll, true); disposed = true; ++revision; ++selectionRevision; destroy() })
</script>

<template>
  <section ref="boardEl" class="learning-topology" :class="{ 'is-connecting': connectMode }" aria-label="知识点关系图" :aria-busy="loading" :style="nodeDimensions">
    <div class="topology-toolbar">
      <div ref="searchEl" class="topology-search" @focusout="closeSearch">
        <div class="topology-search-field">
          <i class="ri-search-line" aria-hidden="true" />
          <input ref="searchInput" v-model="query" type="text" role="combobox" aria-label="查找图中知识点"
            aria-controls="learning-topology-matches" aria-autocomplete="list" :aria-expanded="searchExpanded"
            :aria-activedescendant="searchExpanded && activeMatch >= 0 ? 'learning-topology-match-' + activeMatch : undefined"
            :disabled="!nodes.length" autocomplete="off" placeholder="查找知识点"
            @focus="searchOpen = true" @input="searchOpen = true" @keydown="searchKey">
          <span v-if="query.trim()" class="topology-match-count" role="status">{{ matches.length }} 个</span>
          <LearningTooltip v-if="query" :active="active" label="清空搜索" type="button" aria-label="清空知识点搜索" @pointerdown.prevent @click="clearSearch"><i class="ri-close-line" aria-hidden="true" /></LearningTooltip>
        </div>
        <div v-show="searchExpanded" class="topology-search-results">
          <ul id="learning-topology-matches" role="listbox" aria-label="知识点搜索结果">
            <li v-for="(node, index) in matches" :id="'learning-topology-match-' + index" :key="node.id" role="option"
              :aria-selected="activeMatch === index" @pointerdown.prevent @click="chooseMatch(node)">
              <i class="ri-book-open-line" aria-hidden="true" /><span>{{ node.title }}</span><i class="ri-arrow-right-line" aria-hidden="true" />
            </li>
          </ul>
          <p v-if="!matches.length">没有匹配的知识点</p>
        </div>
      </div>
      <div class="topology-tools">
        <button type="button" class="learning-page-button learning-page-button-quiet topology-related-toggle" :aria-pressed="relatedOnly" :disabled="!selectedId || !validEdges.length || loading" @click="relatedOnly = !relatedOnly"><i class="ri-focus-3-line" aria-hidden="true" />聚焦关联</button>
        <button type="button" class="learning-page-button learning-page-button-quiet" :aria-pressed="connectMode" :disabled="editing || nodes.length < 2" @click="connectMode = !connectMode"><i :class="connectMode ? 'ri-close-line' : 'ri-git-merge-line'" aria-hidden="true" />{{ connectMode ? '退出连线' : '连线依赖' }}</button>
        <span v-if="connectMode" class="topology-connect-hint" role="status">从前置知识点拖向后续知识点添加依赖</span>
        <button type="button" class="learning-page-button learning-page-button-quiet" :disabled="editing || nodes.length < 2" @click="emit('manage')"><i class="ri-git-merge-line" aria-hidden="true" />管理依赖</button>
        <button type="button" class="learning-page-button" :disabled="editing" @click="emit('add')"><i class="ri-add-line" aria-hidden="true" />新增知识点</button>
      </div>
    </div>
    <div class="topology-stage">
      <div ref="canvasEl" class="topology-canvas" :inert="loading || !!error" @click="select" @dblclick="open" @focusin="revealFocusedCard" @keydown="onCardKeydown" />
      <div v-if="error" class="topology-empty" role="alert"><i class="ri-error-warning-line" aria-hidden="true" /><p>{{ error }}</p><button type="button" class="learning-page-button" @click="render">重新加载关系图</button></div>
      <div v-else-if="!nodes.length" class="topology-empty">
        <i class="ri-node-tree" aria-hidden="true" /><h2>还没有知识点</h2><p>添加知识点后，可以在这里规划学习顺序。</p>
        <button type="button" class="learning-page-button learning-page-button-primary" :disabled="editing" @click="emit('add')"><i class="ri-add-line" aria-hidden="true" />添加知识点</button>
      </div>
    </div>
    <footer class="topology-footer">
      <span class="topology-legend"><span>{{ nodes.length }} 个知识点 · {{ validEdges.length }} 条依赖</span><span v-if="validEdges.length" class="topology-direction">先学<i class="ri-arrow-right-line" aria-hidden="true" />后学</span></span>
      <div v-if="nodes.length && !error" class="topology-zoom" role="group" aria-label="关系图视图操作">
        <LearningTooltip :active="active" label="缩小" type="button" aria-label="缩小关系图" :disabled="loading || zoom <= 15" @click="viewport(g => g.zoomBy(0.8, false))"><i class="ri-subtract-line" aria-hidden="true" /></LearningTooltip>
        <output aria-label="关系图缩放比例">{{ zoom }}%</output>
        <LearningTooltip :active="active" label="放大" type="button" aria-label="放大关系图" :disabled="loading || zoom >= 200" @click="viewport(g => g.zoomBy(1.25, false))"><i class="ri-add-line" aria-hidden="true" /></LearningTooltip>
        <span class="topology-tool-divider" />
        <LearningTooltip :active="active" label="显示全图" type="button" aria-label="适应全部知识点" :disabled="loading" @click="fit"><i class="ri-fullscreen-line" aria-hidden="true" /></LearningTooltip>
        <LearningTooltip :active="active" label="定位当前知识点" type="button" aria-label="定位当前知识点" :disabled="loading || !selectedId" @click="focusNode(selectedId, true)"><i class="ri-crosshair-2-line" aria-hidden="true" /></LearningTooltip>
      </div>
    </footer>
  </section>
</template>
