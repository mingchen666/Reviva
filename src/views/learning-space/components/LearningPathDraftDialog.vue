<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { createMarkdownRenderer } from '@/utils/markdown'
import LearningSpaceDialog from './LearningSpaceDialog.vue'
import LearningConceptResolver from './LearningConceptResolver.vue'
import { movePathDraftNode, removePathDraftNode } from '../utils/pathDraft'
import { vLearningReveal } from '../utils/learningMotion.js'
import '../styles/learning-goal-flow.css'

const props = defineProps({
  show: Boolean,
  goalName: { type: String, default: '' },
  goalId: { type: String, default: '' },
  existingNodes: { type: Array, default: () => [] },
  busy: Boolean,
  saving: Boolean,
  error: { type: String, default: '' },
  review: { type: Object, default: null },
  beforeClose: { type: Function, default: null },
})
const nodes = defineModel('nodes', { type: Array, required: true })
const emit = defineEmits(['update:show', 'save', 'open-usage'])
const activeIndex = ref(0)
const editing = ref(false)
const preview = ref(null)
const pageHeading = ref(null)
const titleInput = ref(null)
const editButton = ref(null)
const outline = ref(null)
const activeNode = computed(() => nodes.value[activeIndex.value])
const missingTitleIndex = computed(() => nodes.value.findIndex(node => !node.title?.trim()))
const missingTitle = computed(() => missingTitleIndex.value !== -1)
const unresolved = computed(() => nodes.value.some(node => node.conceptResolved === false))
const reviewLabel = computed(() => ({
  checked: 'AI 核查完成',
  revised: 'AI 已核查并修订',
  needs_review: '有问题待复核',
  unavailable: 'AI 核查未完成',
})[props.review?.status])
const draftMarkdown = createMarkdownRenderer({ linkify: false })
// Draft previews keep model-generated links and images inert.
draftMarkdown.renderer.rules.link_open = () => ''
draftMarkdown.renderer.rules.link_close = () => ''
draftMarkdown.renderer.rules.image = (tokens, index) => draftMarkdown.utils.escapeHtml(tokens[index].content)

const lectureHtml = computed(() => {
  if (editing.value || !activeNode.value?.lecture?.trim()) return ''
  const { lecture, title } = activeNode.value
  const heading = lecture.match(/^(?:[ \t]*\r?\n)* {0,3}#{1,2}[ \t]+([^\r\n]+)(?:\r?\n|$)/)
  return draftMarkdown.render(heading && heading[1].trim() === title?.trim() ? lecture.slice(heading[0].length) : lecture)
})

watch(() => props.show, visible => {
  if (visible) {
    activeIndex.value = 0
    editing.value = false
  }
})

function selectNode(index) {
  activeIndex.value = index
  editing.value = false
  if (preview.value) preview.value.scrollTop = 0
}

async function toggleEditing() {
  editing.value = !editing.value
  await nextTick()
  const target = editing.value ? titleInput.value : editButton.value
  target?.focus({ preventScroll: true })
}

async function completeMissingTitle() {
  if (props.busy || missingTitleIndex.value < 0) return
  selectNode(missingTitleIndex.value)
  editing.value = true
  await nextTick()
  outline.value?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' })
  titleInput.value?.focus({ preventScroll: true })
}

function updateNode(patch) {
  nodes.value = nodes.value.map((node, index) => index === activeIndex.value ? { ...node, ...patch } : node)
}

function toggleDependency(index) {
  const parents = activeNode.value.dependsOn || []
  updateNode({ dependsOn: parents.includes(index) ? parents.filter(parent => parent !== index) : [...parents, index].sort((a, b) => a - b) })
}

const moves = computed(() => [-1, 1].map(direction => {
  const label = direction === -1 ? '上移' : '下移'
  const target = activeIndex.value + direction
  if (target < 0 || target >= nodes.value.length) return { direction, label, result: null, blockedByDependency: false }
  try {
    return { direction, label, result: movePathDraftNode(nodes.value, activeIndex.value, direction), blockedByDependency: false }
  } catch {
    return { direction, label, result: null, blockedByDependency: true }
  }
}))

async function openPrerequisite(index) {
  selectNode(index)
  await nextTick()
  outline.value?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' })
  pageHeading.value?.focus({ preventScroll: true })
}

function moveNode(move) {
  if (!move.result) return
  nodes.value = move.result
  activeIndex.value += move.direction
  nextTick(() => {
    outline.value?.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' })
    if (!moves.value.find(item => item.direction === move.direction)?.result) {
      outline.value?.querySelector('[aria-current="step"]')?.focus({ preventScroll: true })
    }
  })
}

async function removeNode() {
  nodes.value = removePathDraftNode(nodes.value, activeIndex.value)
  selectNode(Math.min(activeIndex.value, Math.max(0, nodes.value.length - 1)))
  await nextTick()
  const target = outline.value?.querySelector('[aria-current="step"]') || outline.value
  target?.focus()
}
</script>

<template>
  <LearningSpaceDialog :show="show" :closable="!busy" :before-close="beforeClose" :close-on-backdrop="false"
    title="检查学习路径" :subtitle="goalName" width="64rem" panel-class="learning-draft-dialog" @update:show="emit('update:show', $event)">
    <fieldset class="learning-draft-layout" :disabled="busy" :aria-busy="saving">
      <div ref="outline" class="learning-draft-outline" tabindex="-1">
        <div class="learning-draft-outline-heading">
          <h3>草稿目录</h3>
          <span>{{ nodes.length }} 个知识点</span>
        </div>
        <ol class="learning-draft-outline-list" aria-label="草稿知识点">
          <li v-for="(node, index) in nodes" :key="index">
            <button type="button" :aria-current="index === activeIndex ? 'step' : undefined" @click="selectNode(index)">
              <span aria-hidden="true">{{ String(index + 1).padStart(2, '0') }}</span>
              <span>{{ node.title?.trim() || '未填写标题' }}</span>
              <i class="ri-arrow-right-s-line" aria-hidden="true" />
            </button>
          </li>
        </ol>
        <div v-if="activeNode" class="learning-draft-order" aria-label="调整当前知识点">
          <button v-for="move in moves" :key="move.direction" type="button" class="learning-flow-secondary"
            :disabled="!move.result" :aria-label="`${move.label}草稿知识点 ${activeNode.title}`"
            :aria-describedby="move.blockedByDependency ? 'learning-draft-order-hint' : undefined" @click="moveNode(move)">
            <i :class="move.direction === -1 ? 'ri-arrow-up-line' : 'ri-arrow-down-line'" aria-hidden="true" />{{ move.label }}
          </button>
          <button type="button" class="learning-flow-secondary learning-draft-remove" :aria-label="`删除第 ${activeIndex + 1} 个节点`" @click="removeNode">
            <i class="ri-delete-bin-line" aria-hidden="true" />移除
          </button>
        </div>
        <p v-if="activeNode && moves.some(move => move.blockedByDependency)" id="learning-draft-order-hint" class="learning-flow-hint learning-draft-order-hint">
          有前置关系的条目需要按顺序学习。
        </p>
      </div>

      <div ref="preview" class="learning-draft-page">
        <div v-if="activeNode" v-learning-reveal="activeIndex" class="learning-draft-paper">
          <details v-if="reviewLabel" class="learning-draft-review">
            <summary>
              <i class="ri-clipboard-line" aria-hidden="true" />
              <span>{{ reviewLabel }}</span>
              <span v-if="review.sourceCount" class="learning-flow-hint">读到 {{ review.sourcesRead }} / {{ review.sourceCount }} 项资料</span>
              <i class="ri-arrow-down-s-line" aria-hidden="true" />
            </summary>
            <div>
              <p>{{ review.sourcesRead ? '核查使用本次读到的资料片段。' : '本次依据学习目标及侧重点起草。' }}</p>
              <p v-if="review.unreadSources?.length">本次未读到「{{ review.unreadSources.join('」「') }}」的片段。</p>
              <p v-if="review.scopeCount">章节取样读到了 {{ review.scopesRead }} / {{ review.scopeCount }} 个所选范围的片段。</p>
              <ul v-if="review.chapterGaps?.length" aria-label="章节取材缺口">
                <li v-for="(gap, index) in review.chapterGaps" :key="index">{{ gap.name }} · {{ gap.range }} · {{ gap.status }}</li>
              </ul>
              <ul v-if="review.notes?.length" aria-label="待人工核对">
                <li v-for="note in review.notes" :key="note">{{ note }}</li>
              </ul>
              <p v-else>加入路径前，请确认内容符合你的学习目标。</p>
            </div>
          </details>
          <div class="learning-draft-page-bar">
            <span class="learning-flow-hint">第 {{ activeIndex + 1 }} 节 / 共 {{ nodes.length }} 节</span>
            <button ref="editButton" type="button" class="learning-flow-secondary" @click="toggleEditing">
              <i :class="editing ? 'ri-book-open-line' : 'ri-edit-line'" aria-hidden="true" />
              {{ editing ? '返回预览' : '编辑知识点' }}
            </button>
          </div>
          <LearningConceptResolver v-if="show" :key="activeIndex" :goal-id="goalId" :title="activeNode.title" :choice="activeNode" @resolve="updateNode($event)" @open-usage="emit('open-usage', $event)" />
          <div v-if="editing" class="learning-flow-fields">
            <div class="learning-flow-field">
              <label for="learning-draft-title">知识点标题</label>
              <input id="learning-draft-title" ref="titleInput" class="learning-field" :value="activeNode.title" maxlength="160"
                :aria-invalid="!activeNode.title?.trim()" @input="updateNode({ title: $event.target.value })">
            </div>
            <div class="learning-flow-field">
              <label for="learning-draft-summary">学习重点</label>
              <textarea id="learning-draft-summary" class="learning-field" rows="2" :value="activeNode.summary" maxlength="800"
                @input="updateNode({ summary: $event.target.value })" />
            </div>
            <div class="learning-flow-field">
              <label for="learning-draft-lecture">讲义 <small>Markdown</small></label>
              <textarea id="learning-draft-lecture" class="learning-field" rows="6" :value="activeNode.lecture" maxlength="20000"
                @input="updateNode({ lecture: $event.target.value })" />
            </div>
            <fieldset v-if="activeIndex" class="learning-draft-dependencies">
              <legend>前置知识点</legend>
              <p class="learning-flow-hint">可从目录中排在当前知识点之前的条目选择。</p>
              <label v-for="(parent, index) in nodes.slice(0, activeIndex)" :key="index">
                <input type="checkbox" :checked="activeNode.dependsOn?.includes(index)" @change="toggleDependency(index)">
                <span>{{ parent.title || `知识点 ${index + 1}` }}</span>
              </label>
            </fieldset>
            <fieldset v-if="existingNodes.length" class="learning-draft-dependencies">
              <legend>本目标已有的前置知识</legend>
              <label v-for="parent in existingNodes" :key="parent.id">
                <input type="checkbox" :checked="activeNode.dependsOnNodeIds?.includes(parent.id)"
                  @change="updateNode({ dependsOnNodeIds: activeNode.dependsOnNodeIds?.includes(parent.id) ? activeNode.dependsOnNodeIds.filter(id => id !== parent.id) : [...(activeNode.dependsOnNodeIds || []), parent.id] })">
                <span>{{ parent.title }}</span>
              </label>
            </fieldset>
          </div>
          <template v-else>
            <h3 ref="pageHeading" tabindex="-1" class="learning-draft-chapter">{{ activeNode.title?.trim() || '未填写标题' }}</h3>
            <p v-if="activeNode.summary" class="learning-draft-summary">{{ activeNode.summary }}</p>
            <div v-if="activeNode.dependsOn?.length" class="learning-draft-prerequisites">
              <span>先学</span>
              <button v-for="index in [...new Set(activeNode.dependsOn)]" :key="index" type="button" class="learning-flow-secondary" @click="openPrerequisite(index)">
                {{ nodes[index]?.title || `知识点 ${index + 1}` }}
              </button>
            </div>
            <div v-if="lectureHtml" class="learning-draft-lecture markdown-content" v-html="lectureHtml" />
            <p v-else class="learning-draft-empty">这一节还没有讲义。可以点击「编辑知识点」补充。</p>
          </template>
        </div>
        <p v-else class="learning-draft-empty">草稿里已经没有知识点。关闭后可以重新生成或手动添加。</p>
      </div>
    </fieldset>

    <template #footer-leading>
      <span v-if="saving" class="learning-flow-hint" role="status">正在保存已确认的草稿，请稍候。</span>
      <div v-else-if="error" class="learning-task-inline-error" role="alert">
        <i class="ri-error-warning-line" aria-hidden="true" />
        <div><strong>保存失败，草稿已保留</strong><p>{{ error }}</p></div>
      </div>
      <button v-else-if="missingTitle" type="button" class="learning-flow-secondary" :disabled="busy" @click="completeMissingTitle">
        <i class="ri-error-warning-line" aria-hidden="true" /><span>第 {{ missingTitleIndex + 1 }} 节缺少标题，去补齐</span>
      </button>
      <span v-else class="learning-flow-hint">{{ review?.notes?.length ? '草稿待确认，可展开查看待核对项' : '草稿待确认 · 保存后才会加入路径' }}</span>
    </template>
    <template #footer="{ close }">
      <button type="button" class="learning-flow-secondary" :disabled="busy" @click="close">放弃草稿</button>
      <button type="button" class="learning-submit-button" :aria-busy="saving" :disabled="!nodes.length || missingTitle || unresolved || busy" @click="emit('save')">
        <i v-if="saving" class="ri-loader-4-line learning-task-spinner" aria-hidden="true" />
        <span>{{ saving ? '正在保存路径…' : error ? '重试保存' : '加入学习路径' }}</span>
      </button>
    </template>
  </LearningSpaceDialog>
</template>
