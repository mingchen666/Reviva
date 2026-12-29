<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { createLearningDocumentAnchor, getLearningDocumentImageSources, hydrateLearningDocumentDiagrams, locateLearningDocumentAnchor, renderLearningDocument } from '@/utils/learningDocumentRenderer.js'
import LearningSelect from './LearningSelect.vue'
import LearningDocumentSource from './LearningDocumentSource.vue'
import LearningDocumentImageWidth from './LearningDocumentImageWidth.vue'
import LearningTooltip from './LearningTooltip.vue'
import LearningImagePreview from './LearningTutorImagePreview.vue'

const props = defineProps({
  goalId: { type: String, required: true },
  node: { type: Object, default: null },
  note: { type: Object, default: null },
  returnToConcept: Boolean,
  documents: { type: Array, default: () => [] },
  readDocument: { type: Function, required: true },
  isDark: Boolean,
  edits: { type: Object, required: true },
  resolveDocumentAsset: { type: Function, required: true },
  readViewState: { type: Function, required: true },
  writeViewState: { type: Function, required: true },
})
const emit = defineEmits(['selection', 'open-link', 'return-concept'])

const sourceMode = ref(false)
const split = ref(false)
const splitRatio = ref(50)
const secondDocumentId = ref('')
const splitPanesEl = ref(null)
const splitDragging = ref(false)
const lectureEl = ref(null)
const mainEditor = ref(null)
const sourceEl = computed(() => mainEditor.value?.textarea)
const secondaryPreviewEl = ref(null)
const secondaryEditor = ref(null)
const secondarySourceEl = computed(() => secondaryEditor.value?.textarea)
const mainImageDataUrls = ref({})
const secondaryImageDataUrls = ref({})
const loadedDocuments = reactive(new Map())
const loadingDocumentIds = reactive(new Set())
const documentLoadErrors = reactive(new Map())
const documentLoads = new Map()
const previewImage = ref(null)
const imageTargets = ref([])
let imageId = 0
let mainAssetRevision = 0
let secondaryAssetRevision = 0
let viewRestoreRevision = 0
let persistViewTimer
let mainDiagramCleanup = null
let secondaryDiagramCleanup = null
const codeCopyTimers = new Map()
let unmounted = false
let documentSetRevision = 0
const documents = computed(() => props.documents.map(document =>
  document.content !== undefined ? document : loadedDocuments.get(document.id) || document,
))
const documentMetadataKey = computed(() => props.documents.map(document => [
  document.id, document.node_id, document.node_title, document.relative_path, document.content_hash,
  document.status, document.use_type, document.created_goal_id, document.created_node_id, document.usage_count,
].join(':')).join('|'))

function virtualKey(node) { return node?.documentId || `node:${node?.id || ''}` }
function currentDocumentForNode(node = props.node) {
  if (!node) return null
  const id = node.documentId || ''
  return documents.value.find(document => document.id === id)
    || documents.value.find(document => document.node_id === node.id && document.use_type === 'primary_lecture')
    || loadedDocuments.get(id)
    || {
      id: id || virtualKey(node), documentId: id, goal_id: props.goalId, node_id: node.id, use_type: 'primary_lecture',
      node_title: node.title, content: id ? undefined : String(node.lecture || ''), content_hash: node.lectureHash || '',
      status: node.documentMissing ? 'missing' : 'available', missing: !!node.documentMissing,
      created_goal_id: props.goalId, created_node_id: node.id, usage_count: 1,
    }
}
const currentDocument = computed(() => currentDocumentForNode())
const documentsById = computed(() => new Map(documents.value.map(document => [document.id, document])))
const goalDocuments = computed(() => {
  const known = new Set()
  return documents.value.filter(document => {
    if (!document?.id || known.has(document.id)) return false
    known.add(document.id)
    return true
  })
})
const secondaryDocument = computed(() => documentsById.value.get(secondDocumentId.value) || null)
const mainDocumentLoading = computed(() => !!currentDocument.value?.documentId && loadingDocumentIds.has(currentDocument.value.documentId))
const mainDocumentLoadError = computed(() => currentDocument.value?.documentId ? documentLoadErrors.get(currentDocument.value.documentId) || '' : '')
const secondaryDocumentLoading = computed(() => !!secondaryDocument.value?.documentId && loadingDocumentIds.has(secondaryDocument.value.documentId))
const secondaryDocumentLoadError = computed(() => secondaryDocument.value?.documentId ? documentLoadErrors.get(secondaryDocument.value.documentId) || '' : '')
const secondaryOptions = computed(() => goalDocuments.value
  .filter(document => document.id !== currentDocument.value?.documentId)
  .map(document => ({ value: document.id, label: document.node_title || '学习讲义' })))
const canSplit = computed(() => secondaryOptions.value.length > 0)
const mainEdit = computed(() => props.edits.forDocument(currentDocument.value))
const secondaryEdit = computed(() => props.edits.forDocument(secondaryDocument.value))
const mainContent = computed(() => mainEdit.value?.content || '')
const secondaryContent = computed(() => secondaryEdit.value?.content || '')
const mainHtml = computed(() => sourceMode.value ? '' : renderLearningDocument(mainContent.value, currentDocument.value?.node_title || props.node?.title, mainImageDataUrls.value))
const secondaryHtml = computed(() => sourceMode.value || !split.value ? '' : renderLearningDocument(secondaryContent.value, secondaryDocument.value?.node_title || '', secondaryImageDataUrls.value))
const secondaryReadonly = computed(() => isReadonly(secondaryDocument.value))
const mainReadonly = computed(() => isReadonly(currentDocument.value))
const canEdit = computed(() => !mainReadonly.value || (split.value && secondaryDocument.value && !secondaryReadonly.value))
const problems = computed(() => props.edits.problems.value)

function ensureDocumentLoaded(document, { force = false } = {}) {
  const documentId = document?.documentId || document?.id || ''
  if (!documentId || (!force && (document.content !== undefined || loadedDocuments.get(documentId)?.content !== undefined))) return Promise.resolve()
  if (documentLoads.has(documentId)) return documentLoads.get(documentId)

  const goalId = props.goalId
  const revision = documentSetRevision
  if (force) loadedDocuments.delete(documentId)
  loadingDocumentIds.add(documentId)
  documentLoadErrors.delete(documentId)
  let request
  request = Promise.resolve().then(() => props.readDocument(documentId)).then(result => {
    if (unmounted || revision !== documentSetRevision || goalId !== props.goalId) return
    if (result?.id !== documentId || typeof result.content !== 'string') throw new Error('未能读取讲义正文，请重试。')
    loadedDocuments.set(documentId, { ...document, ...result, documentId })
  }).catch(error => {
    if (unmounted || revision !== documentSetRevision || goalId !== props.goalId) return
    if (error?.code === 'ENOENT' || /ENOENT|no such file/i.test(error?.message || '')) {
      loadedDocuments.set(documentId, { ...document, content: '', status: 'missing', missing: true, documentId })
      documentLoadErrors.delete(documentId)
      return
    }
    documentLoadErrors.set(documentId, error?.message || '读取讲义失败。')
  }).finally(() => {
    if (documentLoads.get(documentId) === request) {
      loadingDocumentIds.delete(documentId)
      documentLoads.delete(documentId)
    }
  })
  documentLoads.set(documentId, request)
  return request
}

function retryMainDocument() {
  if (!currentDocument.value?.documentId) return
  return ensureDocumentLoaded(currentDocument.value, { force: true })
}

watch(documentMetadataKey, () => {
  documentSetRevision += 1
  loadedDocuments.clear()
  documentLoadErrors.clear()
  loadingDocumentIds.clear()
  documentLoads.clear()
}, { flush: 'sync' })
watch(currentDocument, document => { void ensureDocumentLoaded(document) }, { immediate: true, flush: 'sync' })
watch(() => split.value ? secondaryDocument.value : null, document => { void ensureDocumentLoaded(document) }, { immediate: true, flush: 'sync' })

let lastHydratedMainHtml
let lastHydratedSecondaryHtml
let lastHydratedSourceMode
let lastHydratedTheme
let lastHydratedSplit
function hydratePreviewDiagrams() {
  const mainChanged = lastHydratedMainHtml !== mainHtml.value
    || lastHydratedSourceMode !== sourceMode.value
    || lastHydratedTheme !== props.isDark
  const secondaryChanged = lastHydratedSecondaryHtml !== secondaryHtml.value
    || lastHydratedSourceMode !== sourceMode.value
    || lastHydratedTheme !== props.isDark
    || lastHydratedSplit !== split.value

  lastHydratedMainHtml = mainHtml.value
  lastHydratedSecondaryHtml = secondaryHtml.value
  lastHydratedSourceMode = sourceMode.value
  lastHydratedTheme = props.isDark
  lastHydratedSplit = split.value

  if (mainChanged) {
    mainDiagramCleanup?.()
    mainDiagramCleanup = null
    if (!sourceMode.value && lectureEl.value) {
      mainDiagramCleanup = hydrateLearningDocumentDiagrams(lectureEl.value, { isDark: props.isDark })
    }
  }
  if (secondaryChanged) {
    secondaryDiagramCleanup?.()
    secondaryDiagramCleanup = null
    if (!sourceMode.value && split.value && secondaryPreviewEl.value) {
      secondaryDiagramCleanup = hydrateLearningDocumentDiagrams(secondaryPreviewEl.value, { isDark: props.isDark })
    }
  }
}

watch([mainHtml, secondaryHtml, sourceMode, split, () => props.isDark], hydratePreviewDiagrams, { flush: 'post' })
onMounted(hydratePreviewDiagrams)

function isReadonly(document) {
  if (typeof document?.content !== 'string') return true
  if (document?.status === 'missing' || document?.missing) return true
  if (document?.use_type && document.use_type !== 'primary_lecture') return true
  if (!document?.documentId && !document?.content_hash) return false
  return document?.created_goal_id !== props.goalId
    || document?.created_node_id !== document?.node_id
    || Number(document?.usage_count || 1) > 1
}

watch(() => [currentDocument.value?.documentId, sourceMode.value ? null : mainContent.value], async ([documentId, content]) => {
  const revision = ++mainAssetRevision
  if (!documentId || !content) { mainImageDataUrls.value = {}; return }
  const sources = getLearningDocumentImageSources(content)
  const entries = await Promise.all(sources.map(async source => {
    try { return [source, await props.resolveDocumentAsset(documentId, source)] } catch { return [source, ''] }
  }))
  if (revision !== mainAssetRevision) return
  mainImageDataUrls.value = Object.fromEntries(entries.filter(([, value]) => value))
}, { immediate: true })
watch(() => [secondaryDocument.value?.documentId, !split.value || sourceMode.value ? null : secondaryContent.value], async ([documentId, content]) => {
  const revision = ++secondaryAssetRevision
  if (!documentId || !content) { secondaryImageDataUrls.value = {}; return }
  const sources = getLearningDocumentImageSources(content)
  const entries = await Promise.all(sources.map(async source => {
    try { return [source, await props.resolveDocumentAsset(documentId, source)] } catch { return [source, ''] }
  }))
  if (revision !== secondaryAssetRevision) return
  secondaryImageDataUrls.value = Object.fromEntries(entries.filter(([, value]) => value))
}, { immediate: true })

function saveViewState() {
  const documentId = currentDocument.value?.documentId || ''
  if (!documentId) return
  props.writeViewState(props.goalId, documentId, {
    sourceMode: sourceMode.value,
    secondaryDocumentId: split.value ? secondDocumentId.value : '',
    splitRatio: splitRatio.value,
    primaryScrollTop: sourceMode.value ? sourceEl.value?.scrollTop || 0 : lectureEl.value?.scrollTop || 0,
    secondaryScrollTop: sourceMode.value ? secondarySourceEl.value?.scrollTop || 0 : secondaryPreviewEl.value?.scrollTop || 0,
  })
}

function persistViewState() {
  clearTimeout(persistViewTimer)
  persistViewTimer = setTimeout(saveViewState, 300)
}

function onPreviewScroll() {
  persistViewState()
  emit('selection', {})
}

watch([mainHtml, secondaryHtml], () => {
  imageTargets.value = imageTargets.value.filter(target => target.image.isConnected)
}, { flush: 'post' })

function preparePreviewImage(event) {
  const image = event.target
  if (!image.matches('img[src]') || !image.naturalWidth || !image.naturalHeight || image.parentElement.classList.contains('learning-document-image')) return
  if (!image.alt) image.alt = image.title || '讲义图片'
  image.removeAttribute('title')
  image.setAttribute('role', 'button')
  image.tabIndex = 0
  image.setAttribute('aria-haspopup', 'dialog')
  image.setAttribute('aria-label', `查看大图：${image.alt}`)
  const frame = document.createElement('span')
  frame.className = 'learning-document-image'
  frame.style.setProperty('--learning-image-ratio', String(image.naturalWidth / image.naturalHeight))
  image.before(frame)
  frame.append(image)
  imageTargets.value.push({ id: ++imageId, frame, image })
}

async function copyCodeText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {}

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.left = '-9999px'
  textarea.style.top = '0'
  document.body.appendChild(textarea)
  textarea.select()
  let copied = false
  try { copied = document.execCommand('copy') } catch {}
  textarea.remove()
  return copied
}

function setCodeBlockCollapsed(block, collapsed) {
  block.classList.toggle('is-collapsed', collapsed)
  const button = block.querySelector('[data-learning-code-action="toggle"]')
  if (!button) return
  button.setAttribute('aria-expanded', String(!collapsed))
  button.setAttribute('aria-label', collapsed ? '展开代码' : '折叠代码')
  button.title = collapsed ? '展开代码' : '折叠代码'
  const icon = button.querySelector('i')
  if (icon) icon.className = collapsed ? 'ri-expand-up-down-line' : 'ri-contract-up-down-line'
}

function setCodeCopyState(button, copied) {
  const previousTimer = codeCopyTimers.get(button)
  if (previousTimer) clearTimeout(previousTimer)
  button.classList.toggle('is-copied', copied)
  button.classList.toggle('is-error', !copied)
  button.setAttribute('aria-label', copied ? '代码已复制' : '复制失败')
  button.title = copied ? '代码已复制' : '复制失败'
  const icon = button.querySelector('i')
  if (icon) icon.className = copied ? 'ri-check-line' : 'ri-error-warning-line'
  const timer = window.setTimeout(() => {
    if (button.isConnected) {
      button.classList.remove('is-copied', 'is-error')
      button.setAttribute('aria-label', '复制代码')
      button.title = '复制代码'
      if (icon) icon.className = 'ri-file-copy-line'
    }
    codeCopyTimers.delete(button)
  }, 1400)
  codeCopyTimers.set(button, timer)
}

async function onPreviewAction(event) {
  const target = event.target
  if (!(target instanceof Element)) return

  const codeButton = target.closest('[data-learning-code-action]')
  if (codeButton && event.type === 'click') {
    const block = codeButton.closest('[data-learning-code-block]')
    if (!block) return
    event.preventDefault()
    event.stopPropagation()
    const action = codeButton.getAttribute('data-learning-code-action')
    if (action === 'toggle') {
      setCodeBlockCollapsed(block, !block.classList.contains('is-collapsed'))
      return
    }
    if (action === 'expand') {
      setCodeBlockCollapsed(block, false)
      block.querySelector('[data-learning-code-action="toggle"]')?.focus({ preventScroll: true })
      return
    }
    if (action === 'copy') {
      const code = block.querySelector('pre code')
      const copied = await copyCodeText(code?.textContent || '')
      if (document.activeElement !== codeButton) codeButton.focus({ preventScroll: true })
      setCodeCopyState(codeButton, copied)
      return
    }
  }

  const image = target.closest('img[role="button"][src]')
  if (!image) {
    if (event.type === 'click') emit('open-link', event)
    return
  }
  if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  if (event.repeat || !image.naturalWidth) return
  emit('selection', {})
  image.focus({ preventScroll: true })
  previewImage.value = { name: image.alt, dataUrl: image.currentSrc || image.src }
}

async function restoreViewState() {
  const revision = ++viewRestoreRevision
  const document = currentDocument.value
  const documentId = document?.documentId || ''
  if (!documentId) return
  const state = props.readViewState(props.goalId, documentId) || {}
  sourceMode.value = state.sourceMode === true
  splitRatio.value = Math.max(30, Math.min(70, Math.round(Number(state.splitRatio) || 50)))
  const splitId = String(state.secondaryDocumentId || '')
  split.value = !!splitId && splitId !== documentId && goalDocuments.value.some(item => item.id === splitId)
  secondDocumentId.value = split.value ? splitId : ''
  await nextTick()
  await nextTick()
  if (revision !== viewRestoreRevision || currentDocument.value?.documentId !== documentId) return
  if (sourceMode.value && sourceEl.value) sourceEl.value.scrollTop = Number(state.primaryScrollTop) || 0
  else if (lectureEl.value) lectureEl.value.scrollTop = Number(state.primaryScrollTop) || 0
  if (sourceMode.value && secondarySourceEl.value) secondarySourceEl.value.scrollTop = Number(state.secondaryScrollTop) || 0
  else if (secondaryPreviewEl.value) secondaryPreviewEl.value.scrollTop = Number(state.secondaryScrollTop) || 0
}

watch(() => props.node?.id, () => {
  previewImage.value = null
  split.value = false
  secondDocumentId.value = ''
  sourceMode.value = false
  restoreViewState()
}, { immediate: true })
watch(() => currentDocument.value?.documentId, (id, previous) => { if (id && !previous) persistViewState() })
watch([sourceMode, split, secondDocumentId, splitRatio], persistViewState)

async function toggleSplit() {
  if (!split.value && !canSplit.value) return
  const reader = splitPanesEl.value?.closest('.learning-reader--lecture')
  const previous = split.value ? lectureEl.value : reader
  const top = previous?.scrollTop || 0
  if (!split.value && !secondaryOptions.value.some(option => option.value === secondDocumentId.value)) {
    secondDocumentId.value = secondaryOptions.value[0].value
  }
  split.value = !split.value
  await nextTick()
  const current = split.value ? lectureEl.value : reader
  if (!sourceMode.value && current) current.scrollTop = top
}

function selectSecondaryDocument(documentId) {
  if (documentId === secondDocumentId.value) return
  secondDocumentId.value = documentId
  const pane = sourceMode.value ? secondarySourceEl.value : secondaryPreviewEl.value
  if (pane) pane.scrollTop = 0
}

function setSplitRatio(value) {
  splitRatio.value = Math.max(30, Math.min(70, Math.round(value)))
}

function updateSplitRatioFromPointer(event) {
  const container = splitPanesEl.value
  const separator = event.currentTarget
  if (!container || !separator || getComputedStyle(separator).display === 'none') return
  const bounds = container.getBoundingClientRect()
  const separatorWidth = separator.getBoundingClientRect().width
  const availableWidth = bounds.width - separatorWidth
  if (availableWidth <= 0) return
  const mainWidth = event.clientX - bounds.left - separatorWidth / 2
  setSplitRatio(mainWidth / availableWidth * 100)
}

function startSplitDrag(event) {
  if (event.button !== 0 || event.isPrimary === false) return
  event.preventDefault()
  splitDragging.value = true
  event.currentTarget.setPointerCapture?.(event.pointerId)
  updateSplitRatioFromPointer(event)
}

function moveSplitDrag(event) {
  if (splitDragging.value) updateSplitRatioFromPointer(event)
}

function endSplitDrag(event) {
  if (!splitDragging.value) return
  splitDragging.value = false
  if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
    event.currentTarget.releasePointerCapture(event.pointerId)
  }
  persistViewState()
}

function onSplitKeydown(event) {
  const adjustments = { ArrowLeft: -5, ArrowRight: 5, Home: 30 - splitRatio.value, End: 70 - splitRatio.value }
  if (!Object.hasOwn(adjustments, event.key)) return
  event.preventDefault()
  setSplitRatio(splitRatio.value + adjustments[event.key])
  persistViewState()
}

function setSourceMode(value) {
  if (sourceMode.value === value) return
  const reader = splitPanesEl.value?.closest('.learning-reader--lecture')
  const preview = split.value ? lectureEl.value : reader
  const primaryScrollTop = sourceMode.value ? sourceEl.value?.scrollTop || 0 : preview?.scrollTop || 0
  const secondaryScrollTop = sourceMode.value ? secondarySourceEl.value?.scrollTop || 0 : secondaryPreviewEl.value?.scrollTop || 0
  if (!value) void props.edits.flush()
  emit('selection', {})
  sourceMode.value = value
  nextTick(() => {
    if (value && sourceEl.value) {
      sourceEl.value.focus({ preventScroll: true })
      sourceEl.value.scrollTop = primaryScrollTop
    } else if (!value) {
      const target = split.value ? lectureEl.value : reader
      if (target) target.scrollTop = primaryScrollTop
    }
    if (value && secondarySourceEl.value) secondarySourceEl.value.scrollTop = secondaryScrollTop
    else if (!value && secondaryPreviewEl.value) secondaryPreviewEl.value.scrollTop = secondaryScrollTop
    persistViewState()
  })
}

function insertNoteLink() {
  if (!props.note?.id || !currentDocument.value?.documentId || mainReadonly.value || !mainEdit.value) return
  const href = `reviva-note://open?goalId=${encodeURIComponent(props.goalId)}&nodeId=${encodeURIComponent(props.note.node_id || props.node?.id || '')}&noteId=${encodeURIComponent(props.note.id)}`
  const line = `[${String(props.note.title || '学习笔记').replace(/[\[\]]/g, '')}](${href})`
  const content = mainContent.value.trimEnd()
  props.edits.edit(mainEdit.value, content ? `${content}\n\n${line}\n` : `${line}\n`)
  setSourceMode(true)
  nextTick(() => {
    sourceEl.value?.focus({ preventScroll: true })
    sourceEl.value?.setSelectionRange(mainContent.value.length, mainContent.value.length)
    if (sourceEl.value) sourceEl.value.scrollTop = sourceEl.value.scrollHeight
  })
}

function captureSelection() {
  const selection = window.getSelection?.()
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null
  if (!range || !lectureEl.value?.contains(range.commonAncestorContainer)) {
    emit('selection', { text: '', anchor: null, rect: null })
    return
  }
  const quote = selection.toString().trim().slice(0, 500)
  if (!quote) { emit('selection', { text: '', anchor: null, rect: null }); return }
  const prefixRange = document.createRange()
  prefixRange.selectNodeContents(lectureEl.value)
  prefixRange.setEnd(range.startContainer, range.startOffset)
  const startElement = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentElement
  const mappedBlock = startElement?.closest?.('[data-source-line]')
  const sourceLine = Number(mappedBlock?.getAttribute('data-source-line') || 0)
  const sourceStart = Number(mappedBlock?.getAttribute('data-source-start') || 0)
  const sourceEnd = Number(mappedBlock?.getAttribute('data-source-end') || 0)
  const hasSourceRange = sourceEnd > sourceStart && mappedBlock?.hasAttribute('data-source-start')
  const sourceHint = hasSourceRange
    ? sourceStart
    : sourceLine > 0
      ? mainContent.value.split('\n').slice(0, sourceLine - 1).join('\n').length + (sourceLine > 1 ? 1 : 0)
      : prefixRange.toString().length
  const anchor = createLearningDocumentAnchor(mainContent.value, quote, sourceHint, {
    start: hasSourceRange ? sourceStart : undefined,
    end: hasSourceRange ? sourceEnd : undefined,
  })
  const rect = range.getBoundingClientRect()
  emit('selection', {
    text: quote,
    anchor: { ...anchor, documentId: currentDocument.value?.documentId || '', documentHash: currentDocument.value?.content_hash || '' },
    rect: { left: rect.left, top: rect.top, bottom: rect.bottom },
  })
}

function focusLecture() { lectureEl.value?.focus({ preventScroll: true }) }
async function locate(anchor) {
  if (!anchor?.quote) return { status: 'missing' }
  if (sourceMode.value) setSourceMode(false)
  await ensureDocumentLoaded(currentDocument.value)
  await nextTick()
  if (!lectureEl.value) return { status: 'missing' }
  const walker = document.createTreeWalker(lectureEl.value, NodeFilter.SHOW_TEXT)
  const nodes = []
  let textNode
  while ((textNode = walker.nextNode())) nodes.push(textNode)
  const combined = nodes.map(item => item.nodeValue).join('')
  const matches = []
  let offset = 0
  while ((offset = combined.indexOf(anchor.quote, offset)) >= 0) { matches.push(offset); offset += anchor.quote.length }
  if (!matches.length) return { status: 'missing' }
  const contextual = matches.filter(start => {
    const prefix = String(anchor.prefix || '')
    const suffix = String(anchor.suffix || '')
    return (!prefix || combined.slice(Math.max(0, start - prefix.length), start) === prefix)
      && (!suffix || combined.slice(start + anchor.quote.length, start + anchor.quote.length + suffix.length) === suffix)
  })
  const candidates = contextual.length ? contextual : matches
  if (candidates.length !== 1) return { status: 'ambiguous', candidates: candidates.length }
  const start = candidates[0]
  let cursor = 0, startNode = null, endNode = null, startOffset = 0, endOffset = 0
  for (const item of nodes) {
    const next = cursor + item.nodeValue.length
    if (!startNode && start >= cursor && start <= next) { startNode = item; startOffset = start - cursor }
    if (!endNode && start + anchor.quote.length >= cursor && start + anchor.quote.length <= next) { endNode = item; endOffset = start + anchor.quote.length - cursor }
    cursor = next
  }
  if (!startNode || !endNode) return { status: 'missing' }
  const range = document.createRange()
  range.setStart(startNode, startOffset); range.setEnd(endNode, endOffset)
  const selection = window.getSelection()
  selection.removeAllRanges(); selection.addRange(range)
  const rect = range.getBoundingClientRect()
  lectureEl.value.scrollIntoView({ block: 'nearest' })
  focusLecture()
  return { ...locateLearningDocumentAnchor(mainContent.value, anchor), rect: { left: rect.left, top: rect.top, bottom: rect.bottom } }
}

onBeforeUnmount(() => {
  unmounted = true
  void props.edits.flush()
  for (const timer of codeCopyTimers.values()) clearTimeout(timer)
  codeCopyTimers.clear()
  clearTimeout(persistViewTimer)
  mainDiagramCleanup?.()
  secondaryDiagramCleanup?.()
  saveViewState()
})
defineExpose({ focusLecture, locate })
</script>

<template>
  <section class="learning-document-workspace learning-page-width" :class="{ 'is-split': split }" aria-label="学习文档工作区"
    :style="split ? { '--learning-document-main-ratio': `${splitRatio}fr`, '--learning-document-secondary-ratio': `${100 - splitRatio}fr` } : undefined">
    <header class="learning-document-toolbar" :class="{ 'is-split': split }">
      <div class="learning-document-actions">
        <LearningTooltip v-if="returnToConcept" type="button" class="learning-quiet-button learning-document-optional" label="返回概念选择" aria-label="返回概念选择" @click="emit('return-concept')"><i class="ri-arrow-go-back-line" aria-hidden="true" /><span>返回概念选择</span></LearningTooltip>
        <div class="learning-document-mode" role="group" aria-label="讲义查看方式">
          <button type="button" :aria-pressed="!sourceMode" @click="setSourceMode(false)"><i class="ri-eye-line" aria-hidden="true" />预览</button>
          <button type="button" :aria-pressed="sourceMode" @click="setSourceMode(true)"><i :class="canEdit ? 'ri-edit-line' : 'ri-code-line'" aria-hidden="true" />{{ canEdit ? '编辑' : '源码' }}</button>
        </div>
        <span v-if="sourceMode && mainReadonly" class="learning-document-readonly">只读</span>
        <button v-if="canSplit || split" type="button" class="learning-quiet-button learning-document-split-toggle" :aria-pressed="split" aria-controls="learning-document-panes" @click="toggleSplit">
          <i class="ri-layout-column-line" aria-hidden="true" />{{ split ? '关闭分屏' : '双文档' }}
        </button>
        <LearningTooltip v-if="sourceMode && mainEdit && note?.id && currentDocument?.documentId && !mainReadonly" type="button" class="learning-quiet-button learning-document-optional" label="插入笔记链接" aria-label="插入笔记链接" :disabled="mainEdit.importing" @click="insertNoteLink"><i class="ri-sticky-note-line" aria-hidden="true" /><span>插入笔记链接</span></LearningTooltip>
      </div>
      <div v-if="split" class="learning-document-secondary-toolbar">
        <label for="learning-document-secondary">对照讲义</label>
        <LearningSelect id="learning-document-secondary" :model-value="secondDocumentId" :options="secondaryOptions" :menu-width="320" label="分屏文档" placeholder="选择另一份讲义" @update:model-value="selectSecondaryDocument" />
        <span v-if="sourceMode && secondaryReadonly" class="learning-document-readonly">只读</span>
      </div>
    </header>

    <div v-if="problems.length" class="learning-document-problems thin-scroll">
      <div v-for="problem in problems" :key="problem.key" class="learning-document-error" role="alert">
        <i class="ri-error-warning-line" aria-hidden="true" />
        <span>《{{ problem.title }}》{{ problem.saveError || problem.imageError }}</span>
        <button v-if="problem.saveError" type="button" class="learning-quiet-button learning-document-retry" @click="edits.save(problem)">重试保存</button>
        <button v-else type="button" class="learning-quiet-button" @click="problem.imageError = ''">知道了</button>
      </div>
    </div>

    <div id="learning-document-panes" ref="splitPanesEl" class="learning-document-panes" :class="{ 'is-split': split, 'is-resizing': splitDragging }">
      <section class="learning-document-pane" :aria-label="`${currentDocument?.node_title || node?.title || '当前'}讲义`">
        <div v-if="mainDocumentLoading" class="learning-empty-card learning-document-empty" role="status"><i class="ri-loader-4-line animate-spin" aria-hidden="true" /><p>正在加载讲义…</p></div>
        <div v-else-if="mainDocumentLoadError" class="learning-empty-card learning-document-empty" role="alert"><i class="ri-error-warning-line" aria-hidden="true" /><p>{{ mainDocumentLoadError }}</p><button type="button" class="learning-page-button" @click="retryMainDocument">重试读取</button></div>
        <LearningDocumentSource v-else-if="sourceMode && mainEdit" :key="mainEdit.key" ref="mainEditor" :state="mainEdit" :edits="edits"
          :readonly="mainReadonly" label="讲义 Markdown 源码" @scroll="persistViewState" />
        <div v-else-if="mainContent.trim()" ref="lectureEl" class="learning-lecture learning-markdown markdown-content learning-document-preview thin-scroll" tabindex="0" aria-label="当前讲义预览" @scroll.passive="onPreviewScroll" @mouseup="captureSelection" @keyup.shift="captureSelection"
          @load.capture="preparePreviewImage" @click="onPreviewAction" @keydown="onPreviewAction" v-html="mainHtml" />
        <div v-else class="learning-empty-card learning-document-empty">
          <span class="learning-empty-icon"><i class="ri-book-open-line" aria-hidden="true" /></span>
          <h3>{{ currentDocument?.missing || currentDocument?.status === 'missing' ? '正式讲义文件暂时无法读取' : '这部分的讲义还没写' }}</h3>
          <p>{{ currentDocument?.missing || currentDocument?.status === 'missing' ? '请检查授权目录中的 Markdown 文件。' : mainReadonly ? '这份共享讲义为只读。' : '用 Markdown 编写，修改会自动保存。' }}</p>
          <button v-if="!mainReadonly" type="button" class="learning-page-button" @click="setSourceMode(true)"><i class="ri-edit-line" aria-hidden="true" />编写讲义</button>
        </div>
      </section>

      <div v-if="split" class="learning-document-splitter" role="separator" tabindex="0" aria-orientation="vertical"
        aria-label="调整两份讲义的宽度" :aria-valuenow="splitRatio" aria-valuemin="30" aria-valuemax="70"
        :aria-valuetext="`主讲义 ${splitRatio}%，第二份讲义 ${100 - splitRatio}%`"
        @pointerdown="startSplitDrag" @pointermove="moveSplitDrag" @pointerup="endSplitDrag"
        @pointercancel="endSplitDrag" @lostpointercapture="endSplitDrag" @keydown="onSplitKeydown">
        <span aria-hidden="true" />
      </div>

      <section v-if="split" class="learning-document-pane learning-document-pane-secondary" aria-label="第二份学习文档">
        <template v-if="secondaryDocument">
          <div v-if="secondaryDocumentLoading" class="learning-document-secondary-empty" role="status"><i class="ri-loader-4-line animate-spin" aria-hidden="true" /><span>正在加载讲义…</span></div>
          <div v-else-if="secondaryDocumentLoadError" class="learning-document-secondary-empty" role="alert"><span>{{ secondaryDocumentLoadError }}</span><button type="button" class="learning-quiet-button" @click="ensureDocumentLoaded(secondaryDocument, { force: true })">重试</button></div>
          <LearningDocumentSource v-else-if="sourceMode && secondaryEdit" :key="secondaryEdit.key" ref="secondaryEditor" :state="secondaryEdit" :edits="edits"
            :readonly="secondaryReadonly" :label="`${secondaryDocument.node_title}讲义 Markdown 源码`" @scroll="persistViewState" />
          <div v-else-if="secondaryContent.trim()" ref="secondaryPreviewEl" class="learning-lecture learning-markdown markdown-content learning-document-preview thin-scroll" tabindex="0" :aria-label="`${secondaryDocument.node_title}讲义预览`" @scroll.passive="persistViewState"
            @load.capture="preparePreviewImage" @click="onPreviewAction" @keydown="onPreviewAction" v-html="secondaryHtml" />
          <div v-else class="learning-document-secondary-empty"><i class="ri-file-text-line" aria-hidden="true" /><span>{{ secondaryDocument.missing ? '找不到这份讲义的文件' : '这份讲义还没有正文' }}</span></div>
        </template>
        <div v-else class="learning-document-secondary-empty"><i class="ri-layout-column-line" aria-hidden="true" /><span>选择另一份讲义并排阅读</span></div>
      </section>
    </div>
    <Teleport v-for="target in imageTargets" :key="target.id" :to="target.frame">
      <LearningDocumentImageWidth :image="target.image" />
    </Teleport>
    <LearningImagePreview :image="previewImage" :fallback-focus="focusLecture" @close="previewImage = null" />
  </section>
</template>

<style scoped>
.learning-document-workspace { display: flex; min-height: 100%; flex-direction: column; color: var(--ui-text-main); container: learning-document / inline-size; }
.learning-document-workspace.is-split { box-sizing: border-box; height: 100%; min-height: 0; overflow: hidden; }
.learning-document-workspace.is-split .learning-document-toolbar::before { display: none; }
.learning-document-toolbar { position: sticky; z-index: 2; top: 0; display: grid; flex: none; grid-template-columns: minmax(0, 1fr); align-items: center; padding-block: 0 8px; background: var(--learning-page-bg); }
/* Cover the reader's top padding while the toolbar is pinned during scrolling. */
.learning-document-toolbar::before { content: ''; position: absolute; right: 0; bottom: 100%; left: 0; height: 8px; background: var(--learning-page-bg); pointer-events: none; }
.learning-document-toolbar.is-split::after { content: ''; grid-column: 2; grid-row: 1; width: 1px; align-self: stretch; justify-self: center; background: var(--ui-border-card); }
.learning-document-actions { display: flex; min-width: 0; flex-wrap: wrap; align-items: center; gap: 6px; container: lecture-actions / inline-size; }
.learning-document-mode { display: inline-flex; gap: 2px; padding: 2px; border-radius: 7px; background: var(--ui-fill-hover); }
.learning-document-mode button { display: inline-flex; min-height: 28px; align-items: center; gap: 5px; padding-inline: 10px; border-radius: 5px; color: var(--ui-text-sub); font-size: 12px; white-space: nowrap; }
.learning-document-mode button:hover { color: var(--ui-accent-soft-text); }
.learning-document-mode button[aria-pressed='true'] { background: var(--learning-paper); color: var(--ui-accent-soft-text); font-weight: 600; box-shadow: 0 0 0 1px var(--ui-border-card); }
.learning-document-actions .learning-quiet-button { min-height: 32px; gap: 5px; padding-inline: 8px; font-size: 12px; }
.learning-document-readonly { flex: none; color: var(--ui-text-sub); font-size: 12px; }
.learning-document-split-toggle[aria-pressed='true'] { color: var(--ui-accent-soft-text); }
.learning-document-panes { display: grid; min-height: 0; flex: 1; grid-template-columns: minmax(0, 1fr); background: var(--learning-page-bg); }
.learning-document-panes:has(.learning-document-source-editor), .learning-document-panes.is-split { grid-template-rows: minmax(0, 1fr); }
.learning-document-toolbar.is-split, .learning-document-panes.is-split { grid-template-columns: minmax(0, var(--learning-document-main-ratio, 50fr)) 20px minmax(0, var(--learning-document-secondary-ratio, 50fr)); }
.learning-document-panes.is-resizing, .learning-document-panes.is-resizing * { cursor: col-resize !important; user-select: none !important; }
.learning-document-pane { display: flex; min-width: 0; min-height: 0; flex-direction: column; background: var(--learning-page-bg); }
.learning-document-splitter { position: relative; display: flex; min-width: 14px; align-items: center; justify-content: center; cursor: col-resize; touch-action: none; }
.learning-document-splitter::before { position: absolute; inset-block: 0; left: 50%; width: 1px; background: var(--ui-border-card); content: ''; transform: translateX(-50%); transition: background-color 120ms ease; }
.learning-document-splitter > span { position: relative; width: 4px; height: 30px; border: 1px solid var(--ui-border-card); border-radius: 999px; background: var(--learning-paper); box-shadow: 0 1px 3px #0002; transition: border-color 120ms ease, background-color 120ms ease; }
.learning-document-splitter:hover::before, .learning-document-splitter:focus-visible::before, .learning-document-panes.is-resizing .learning-document-splitter::before { background: color-mix(in srgb, var(--ui-accent) 68%, var(--learning-paper)); }
.learning-document-splitter:hover > span, .learning-document-splitter:focus-visible > span, .learning-document-panes.is-resizing .learning-document-splitter > span { border-color: color-mix(in srgb, var(--ui-accent) 68%, var(--ui-border-card)); background: color-mix(in srgb, var(--ui-accent-soft) 76%, var(--learning-paper)); }
.learning-document-splitter:focus-visible { outline: none; }
.learning-document-preview { --learning-image-max-height: min(520px, 75cqh); min-height: 100%; background: var(--learning-page-bg); }
.learning-document-preview :deep(.learning-code-block) {
  position: relative;
  max-width: 100%;
  margin: 1rem 0;
  overflow: hidden;
  border: 1px solid var(--ui-border-card);
  border-radius: 10px;
  background: var(--learning-paper);
  color: var(--ui-text-main);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .035);
}
.learning-document-preview :deep(.learning-code-toolbar) {
  display: grid;
  min-height: 38px;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-bottom: 1px solid var(--ui-border-card);
  background: color-mix(in srgb, var(--ui-fill-hover) 72%, var(--learning-paper));
}
.learning-document-preview :deep(.learning-code-action) {
  display: inline-flex;
  width: 30px;
  min-width: 30px;
  min-height: 28px;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--ui-text-sub);
  font: inherit;
  font-size: 12px;
  line-height: 1;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}
.learning-document-preview :deep(.learning-code-action:first-child) { justify-self: start; }
.learning-document-preview :deep(.learning-code-action:last-child) { justify-self: end; }
.learning-document-preview :deep(.learning-code-action:hover),
.learning-document-preview :deep(.learning-code-action:focus-visible) {
  border-color: transparent;
  background: transparent;
  color: var(--ui-accent);
  box-shadow: none;
}
.learning-document-preview :deep(.learning-code-action:focus-visible),
.learning-document-preview :deep(.learning-code-expand:focus-visible) {
  outline: 2px solid var(--ui-focus-ring);
  outline-offset: 2px;
}
.learning-document-preview :deep(.learning-code-action i),
.learning-document-preview :deep(.learning-code-expand i) { font-size: 14px; }
.learning-document-preview :deep(.learning-code-action.is-copied) { color: var(--success); }
.learning-document-preview :deep(.learning-code-action.is-error) { color: var(--error); }
.learning-document-preview :deep(.learning-code-language) {
  min-width: 0;
  max-width: min(44vw, 360px);
  overflow: hidden;
  color: var(--ui-text-sub);
  font-family: var(--ui-font-mono, 'SF Mono', Consolas, monospace);
  font-size: 12.5px;
  line-height: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.learning-document-preview :deep(.learning-code-block pre) {
  position: relative;
  max-width: 100%;
  margin: 0;
  overflow: auto;
  padding: 14px 16px;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  scrollbar-width: thin;
}
.learning-document-preview :deep(.learning-code-block.is-collapsed pre) { max-height: 210px; overflow: hidden; }
.learning-document-preview :deep(.learning-code-block.is-collapsed pre::after) {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 48px;
  background: linear-gradient(to bottom, transparent, var(--learning-paper));
  content: '';
  pointer-events: none;
}
.learning-document-preview :deep(.learning-code-block pre code) {
  display: block;
  width: max-content;
  min-width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font-family: var(--ui-font-mono, 'SF Mono', ui-monospace, Consolas, monospace);
  font-size: .92em;
  line-height: 1.65;
  white-space: pre;
  word-break: normal;
  overflow-wrap: normal;
  tab-size: 2;
}
.learning-document-preview :deep(.learning-code-expand) {
  position: absolute;
  z-index: 1;
  right: 0;
  bottom: 10px;
  left: 0;
  display: none;
  width: max-content;
  min-height: 30px;
  align-items: center;
  justify-content: center;
  gap: 5px;
  margin-inline: auto;
  padding: 0 11px;
  border: 1px solid var(--ui-border-card);
  border-radius: 999px;
  background: color-mix(in srgb, var(--learning-paper) 88%, transparent);
  color: var(--ui-text-sub);
  box-shadow: 0 6px 18px rgba(0, 0, 0, .12);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  backdrop-filter: blur(8px);
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, box-shadow 140ms ease, transform 140ms ease;
}
.learning-document-preview :deep(.learning-code-expand:hover),
.learning-document-preview :deep(.learning-code-expand:focus-visible) {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--ui-accent) 42%, var(--ui-border-card));
  background: color-mix(in srgb, var(--ui-accent) 12%, var(--learning-paper));
  color: var(--ui-accent);
  box-shadow: 0 8px 22px color-mix(in srgb, var(--ui-accent) 20%, transparent);
}
.learning-document-preview :deep(.learning-code-block.is-collapsed .learning-code-expand) { display: inline-flex; }
.learning-document-panes.is-split :is(.learning-document-preview, .learning-document-secondary-empty, .learning-document-empty) { min-height: 0; flex: 1; overflow: auto; overscroll-behavior-y: contain; }
.learning-document-panes.is-split .learning-document-preview { padding: 4px 12px 20px 0; scrollbar-gutter: stable; }
.learning-document-panes.is-split .learning-document-preview:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: -2px; }
.learning-document-preview :deep(img) { max-height: var(--learning-image-max-height); }
.learning-document-preview :deep(.learning-document-image) {
  display: flex;
  max-width: min(100%, 860px, calc(var(--learning-image-max-height) * var(--learning-image-ratio)));
  align-items: center;
  justify-content: center;
  margin: .75em auto;
}
.learning-document-preview :deep(.learning-document-image > img) { min-width: 0; max-width: 100%; height: auto; margin: 0; cursor: zoom-in; }
.learning-document-preview :deep(img[role='button']:focus-visible) { outline: 2px solid var(--ui-focus-ring); outline-offset: 3px; }
.learning-document-preview :deep(.learning-mermaid), .learning-document-preview :deep(.learning-mindmap) { margin: 1.5rem 0; overflow: hidden; border: 1px solid var(--ui-border-card); border-radius: 10px; background: var(--learning-paper); }
.learning-document-preview :deep(.learning-diagram-stage) { overflow: hidden; padding: 0; text-align: center; }
.learning-document-preview :deep(.learning-diagram-stage svg) { display: block; max-width: none; margin: 0; }
.learning-document-preview :deep(.learning-mermaid-status) { margin: 0; padding: 8px 12px; color: var(--ui-text-sub); font-size: 12px; text-align: center; }
.learning-document-preview :deep(.learning-mindmap-status) { margin: 0; padding: 8px 12px; color: var(--ui-text-sub); font-size: 12px; text-align: center; }
.learning-document-preview :deep(.learning-mermaid-error .learning-mermaid-status) { color: var(--error); }
.learning-document-preview :deep(.learning-mindmap-error .learning-mindmap-status) { color: var(--error); }
.learning-document-preview :deep(.learning-mermaid-source) { display: none; margin: 0; border-top: 1px solid var(--ui-border-card); border-radius: 0; }
.learning-document-preview :deep(.learning-mermaid-error .learning-mermaid-source) { display: block; }
.learning-document-preview :deep(.learning-mindmap-source) { display: none; margin: 0; border-top: 1px solid var(--ui-border-card); border-radius: 0; }
.learning-document-preview :deep(.learning-mindmap-error .learning-mindmap-source) { display: block; }
.learning-document-secondary-toolbar { display: flex; grid-column: 3; min-width: 0; align-items: center; gap: 8px; color: var(--ui-text-sub); font-size: 12px; }
.learning-document-secondary-toolbar label { flex: none; }
.learning-document-secondary-toolbar :deep(.learning-select) { min-width: 0; flex: 0 1 300px; }
.learning-document-secondary-toolbar :deep(.learning-select-trigger) { min-height: 32px; padding: 0 10px; border-color: var(--ui-border-card); border-radius: 7px; background: var(--learning-paper); font-size: 13px; }
.learning-document-secondary-toolbar :deep(.learning-select-trigger:hover) { background: var(--ui-fill-hover); }
.learning-document-secondary-empty { display: grid; min-height: 200px; flex: 1; align-content: center; justify-items: center; gap: 10px; border: 1px dashed var(--ui-border-card); border-radius: 10px; background: var(--learning-paper); color: var(--ui-text-dim); font-size: 12px; }
.learning-document-secondary-empty i { font-size: 24px; }
.learning-document-problems { flex: none; max-height: 96px; overflow: auto; margin-bottom: 8px; }
.learning-document-error { display: flex; align-items: center; gap: 6px; padding: 2px 8px; border-radius: 6px; background: color-mix(in srgb, var(--error) 8%, var(--learning-paper)); color: var(--error); font-size: 12px; }
.learning-document-error span { min-width: 0; overflow-wrap: anywhere; }
.learning-document-error button { margin-inline-start: auto; color: inherit; font-weight: 600; }
.learning-document-empty { align-self: center; justify-self: center; max-width: 540px; margin: auto; }
.learning-document-empty .learning-page-button { min-height: 34px; margin-top: 4px; padding-inline: 10px; }
@container lecture-actions (max-width: 460px) {
  .learning-document-optional span { display: none; }
  .learning-document-actions .learning-document-optional { padding-inline: 6px; }
}
@container learning-document (max-width: 1040px) {
  .learning-document-workspace .learning-document-actions .learning-document-split-toggle, .learning-document-secondary-toolbar { display: none; }
  .learning-document-toolbar.is-split, .learning-document-panes.is-split { grid-template-columns: minmax(0, 1fr); }
  .learning-document-panes.is-split > .learning-document-splitter,
  .learning-document-panes.is-split > .learning-document-pane-secondary { display: none; }
}
@container learning-document (max-width: 520px) {
  .learning-document-preview :deep(.learning-code-action) { width: 30px; min-width: 30px; padding: 0; }
  .learning-document-preview :deep(.learning-code-language) { max-width: 32vw; }
}
@media (prefers-reduced-motion: reduce) { .learning-document-splitter::before,.learning-document-splitter > span,.learning-document-mode button,.learning-document-preview :deep(.learning-code-expand) { transition: none; } }
</style>
