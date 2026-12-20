import { createMarkdownRenderer } from './markdown.js'
import DOMPurify from 'dompurify'

const cssColor = /^(?:#[\da-f]{3,8}|rgba?\(\s*[\d.%]+\s*,\s*[\d.%]+\s*,\s*[\d.%]+(?:\s*,\s*[\d.%]+)?\s*\)|hsla?\(\s*[\d.%]+\s*,\s*[\d.%]+\s*,\s*[\d.%]+(?:\s*,\s*[\d.%]+)?\s*\)|transparent|currentcolor|inherit|[a-z]{1,24})$/i
const lengthValue = /^(?:auto|0|(?:\d*\.)?\d+(?:px|em|rem|%|vw|vh|pt))$/i
const lengthList = /^(?:auto|0|-?(?:\d*\.)?\d+(?:px|em|rem|%|vw|vh|pt))(?:\s+(?:auto|0|-?(?:\d*\.)?\d+(?:px|em|rem|%|vw|vh|pt))){0,3}$/i
const borderValue = /^(?:none|0|-?(?:\d*\.)?\d+(?:px|em|rem|pt)\s+(?:solid|dashed|dotted|double)\s+(?:#[\da-f]{3,8}|[a-z]{1,24}))$/i
const safeSvgPaint = value => cssColor.test(value) || /^var\(--(?:ui|learning)-[a-z0-9-]+\)$/i.test(value) ? value : ''
const learningHtmlTags = [
  'address', 'article', 'aside', 'footer', 'header', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hgroup', 'main', 'nav', 'section',
  'blockquote', 'dd', 'div', 'dl', 'dt', 'figcaption', 'figure', 'hr', 'li', 'ol', 'p', 'pre', 'ul',
  'a', 'abbr', 'b', 'bdi', 'bdo', 'br', 'cite', 'code', 'data', 'dfn', 'em', 'i', 'kbd', 'mark', 'q', 'rb', 'rp', 'rt', 'rtc', 'ruby', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr',
  'caption', 'col', 'colgroup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'img', 'input', 'details', 'summary',
  'svg', 'g', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'text', 'defs', 'title', 'desc',
  'button',
]
const MAX_LEARNING_MERMAID_SOURCE = 8000
const MAX_LEARNING_MINDMAP_NODES = 100
const MAX_LEARNING_MINDMAP_DEPTH = 8
const globalLearningHtmlAttributes = [
  'class', 'style', 'role', 'aria-label', 'aria-hidden',
  'aria-live', 'tabindex',
  'data-source-line', 'data-source-line-end', 'data-source-start', 'data-source-end',
  'data-learning-code-block',
  'data-learning-mermaid',
  'data-learning-mindmap',
]
const learningHtmlAttributes = {
  a: ['href', 'name', 'target', 'rel'],
  img: ['src', 'alt', 'title', 'width', 'height'],
  input: ['type', 'checked', 'disabled'],
  svg: ['xmlns', 'viewbox', 'width', 'height', 'fill', 'stroke', 'stroke-width', 'role', 'aria-label'],
  g: ['fill', 'stroke', 'stroke-width', 'transform'],
  path: ['d', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'transform'],
  circle: ['cx', 'cy', 'r', 'fill', 'stroke', 'stroke-width'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry', 'fill', 'stroke', 'stroke-width'],
  line: ['x1', 'y1', 'x2', 'y2', 'stroke', 'stroke-width'],
  polyline: ['points', 'fill', 'stroke', 'stroke-width'],
  polygon: ['points', 'fill', 'stroke', 'stroke-width'],
  ellipse: ['cx', 'cy', 'rx', 'ry', 'fill', 'stroke', 'stroke-width'],
  text: ['x', 'y', 'dx', 'dy', 'fill', 'font-size', 'text-anchor'],
  button: ['type', 'title', 'aria-expanded', 'data-learning-diagram-action', 'data-learning-code-action'],
}
const allowedLearningStyleValues = {
  color: cssColor,
  'background-color': cssColor,
  'text-align': /^(?:left|right|center|justify)$/i,
  'font-size': lengthValue,
  'font-weight': /^(?:normal|bold|[1-9]00)$/i,
  width: lengthValue,
  'max-width': lengthValue,
  height: lengthValue,
  'min-height': lengthValue,
  margin: lengthList,
  padding: lengthList,
  gap: lengthValue,
  display: /^(?:block|inline|inline-block|flex|grid|none)$/i,
  'grid-template-columns': /^(?:(?:\d*\.)?\d+(?:fr|px|em|rem|%|vw|vh)|auto|min-content|max-content)(?:\s+(?:(?:\d*\.)?\d+(?:fr|px|em|rem|%|vw|vh)|auto|min-content|max-content)){0,7}$/i,
  border: borderValue,
  'border-radius': lengthList,
  'border-left': borderValue,
}
const learningUriPattern = /^(?:(?:(?:https?|mailto|tel|reviva-document|reviva-note|reviva-source):)|(?!\/\/)[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i

function sanitizeLearningStyle(style) {
  return String(style || '').split(';').flatMap(declaration => {
    const separator = declaration.indexOf(':')
    if (separator < 0) return []
    const property = declaration.slice(0, separator).trim().toLowerCase()
    const value = declaration.slice(separator + 1).trim()
    return allowedLearningStyleValues[property]?.test(value) ? [`${property}: ${value}`] : []
  }).join('; ')
}

function createLearningHtmlSanitizer() {
  if (typeof window === 'undefined' || !window.document) return null
  const sanitizer = DOMPurify(window)
  sanitizer.addHook('uponSanitizeAttribute', (node, event) => {
    const tag = node.nodeName.toLowerCase()
    const name = event.attrName.toLowerCase()
    const isGlobal = globalLearningHtmlAttributes.includes(name)
    const isTagAttribute = learningHtmlAttributes[tag]?.includes(name)
    if (!isGlobal && !isTagAttribute) {
      event.keepAttr = false
      return
    }

    if (name === 'style') {
      event.attrValue = sanitizeLearningStyle(event.attrValue)
      if (!event.attrValue) event.keepAttr = false
    }
    if (name === 'href' && !learningUriPattern.test(event.attrValue)) event.keepAttr = false
    if (name === 'src' && tag === 'img') {
      const source = event.attrValue
      if (/^data:/i.test(source) && (!/^data:image\/(?:png|jpeg|webp|gif);base64,[a-z\d+/]+=*$/i.test(source) || source.length > 11 * 1024 * 1024)) {
        event.keepAttr = false
      }
    }
    if ((name === 'fill' || name === 'stroke') && !safeSvgPaint(event.attrValue)) event.keepAttr = false
  })
  return sanitizer
}

const learningHtmlSanitizer = createLearningHtmlSanitizer()
let mermaidModulePromise
let mermaidRenderId = 0

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]))
}

function learningMermaidFence(renderer, token, title = '') {
  const source = String(token.content || '').trim()
  if (!source || source.length > MAX_LEARNING_MERMAID_SOURCE) return null
  token.attrJoin('class', 'learning-mermaid')
  token.attrSet('data-learning-mermaid', encodeURIComponent(source))
  return `<section${renderer.renderAttrs(token)} role="region" aria-label="Mermaid 图表"><div class="learning-diagram-toolbar" role="toolbar" aria-label="图表操作">${learningDiagramToolbar(title)}</div><div class="learning-mermaid-stage learning-diagram-stage" tabindex="0"><div class="learning-diagram-canvas"></div></div><p class="learning-mermaid-status" role="status">正在绘制关系图…</p><pre class="learning-mermaid-source"><code>${escapeHtml(source)}</code></pre></section>`
}

function learningDiagramToolbar(title = '') {
  const titleMarkup = title
    ? `<span class="learning-diagram-title">${escapeHtml(title)}</span>`
    : '<span class="learning-diagram-title" aria-hidden="true"></span>'
  return `<button type="button" data-learning-diagram-action="toggle-collapse" aria-expanded="true" aria-label="折叠图表" title="折叠"><i class="ri-arrow-up-s-line" aria-hidden="true"></i></button>${titleMarkup}<div class="learning-diagram-toolbar-actions"><button type="button" data-learning-diagram-action="zoom-out" aria-label="缩小图表" title="缩小">−</button><span class="learning-diagram-zoom" aria-live="polite">100%</span><button type="button" data-learning-diagram-action="zoom-in" aria-label="放大图表" title="放大">+</button><button type="button" data-learning-diagram-action="reset" aria-label="还原图表" title="还原">↺</button><button type="button" data-learning-diagram-action="enlarge" aria-label="弹窗放大查看图表" title="弹窗放大">⤢</button><button type="button" data-learning-diagram-action="close" aria-label="关闭放大视图" title="关闭">×</button></div>`
}

function learningMindmapLabel(line) {
  const normalized = line.trim().replace(/::icon\([^)]*\)/g, '').replace(/:::[\w-]+/g, '').trim()
  const wrappedLabels = [
    /^[\w-]+\(\((.*)\)\)$/,
    /^[\w-]+\{\{(.*)\}\}$/,
    /^[\w-]+\[(.*)\]$/,
    /^[\w-]+\((.*)\)$/,
    /^\(\((.*)\)\)$/,
    /^\{\{(.*)\}\}$/,
    /^\[(.*)\]$/,
    /^\((.*)\)$/,
  ]
  const wrapper = wrappedLabels.find(pattern => pattern.test(normalized))
  const match = wrapper?.exec(normalized)
  const label = (match?.[1] || normalized).replace(/^['"]|['"]$/g, '').trim()
  if (!label || label.length > 160) return ''
  return label.replace(/</g, '‹').replace(/>/g, '›')
}

function parseLearningMindmap(source) {
  const lines = String(source || '').replace(/\r/g, '').split('\n')
  const firstContentLine = lines.find(line => line.trim())
  if (!/^mindmap\s*$/i.test(firstContentLine?.trim() || '')) return null

  let root = null
  let rootIndent = -1
  let nodeCount = 0
  const parents = []

  for (const sourceLine of lines) {
    const line = sourceLine.replace(/\t/g, '  ')
    const content = line.trim()
    if (!content || /^mindmap\s*$/i.test(content) || content.startsWith('%%')) continue
    if (/^(?:direction|click|class|style|linkStyle)\b/i.test(content)) return null

    const indent = line.length - line.trimStart().length
    const label = learningMindmapLabel(content)
    if (!label) return null

    const node = { data: { text: label }, children: [] }
    nodeCount += 1
    if (nodeCount > MAX_LEARNING_MINDMAP_NODES) return null

    if (!root) {
      root = node
      rootIndent = indent
      parents.push({ indent, node })
      continue
    }

    if (indent <= rootIndent) return null
    while (parents.length && parents[parents.length - 1].indent >= indent) parents.pop()
    if (!parents.length || parents.length >= MAX_LEARNING_MINDMAP_DEPTH) return null
    const parent = parents[parents.length - 1].node
    parent.children.push(node)
    parents.push({ indent, node })
  }

  return root
}

function learningMindmapFence(renderer, token, title = '') {
  const source = String(token.content || '').trim()
  if (!source || source.length > MAX_LEARNING_MERMAID_SOURCE || !parseLearningMindmap(source)) return null
  token.attrJoin('class', 'learning-mindmap')
  token.attrSet('data-learning-mindmap', encodeURIComponent(source))
  return `<section${renderer.renderAttrs(token)} role="region" aria-label="思维导图"><div class="learning-diagram-toolbar" role="toolbar" aria-label="思维导图操作">${learningDiagramToolbar(title)}</div><div class="learning-mindmap-stage learning-diagram-stage" tabindex="0" aria-label="可拖动缩放的思维导图"></div><p class="learning-mindmap-status" role="status">正在绘制思维导图…</p><pre class="learning-mindmap-source"><code>${escapeHtml(source)}</code></pre></section>`
}

function loadLearningMermaid() {
  if (!mermaidModulePromise) {
    mermaidModulePromise = import('mermaid').then(module => {
      const mermaid = module?.default || module
      if (typeof mermaid?.initialize !== 'function' || typeof mermaid?.render !== 'function') {
        throw new Error('Mermaid 绘图库接口不可用')
      }
      return mermaid
    }).catch(cause => {
      mermaidModulePromise = null
      throw cause
    })
  }
  return mermaidModulePromise
}

function learningMindmapSvg(root, colors) {
  const nodes = []
  const leaves = []
  const walk = (node, depth, parent = null) => {
    const item = { node, depth, parent, children: [], x: 0, y: 0 }
    nodes.push(item)
    item.children = (node.children || []).map(child => walk(child, depth + 1, item))
    if (!item.children.length) leaves.push(item)
    return item
  }
  const tree = walk(root, 0)
  const depthWidth = 180
  const rowHeight = 54
  leaves.forEach((leaf, index) => { leaf.y = 42 + index * rowHeight })
  const position = item => {
    item.x = 70 + item.depth * depthWidth
    if (item.children.length) item.y = item.children.reduce((sum, child) => sum + position(child), 0) / item.children.length
    return item.y
  }
  position(tree)
  const width = Math.max(620, 100 + (Math.max(...nodes.map(item => item.depth)) + 1) * depthWidth)
  const height = Math.max(180, leaves.length * rowHeight + 30)
  const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
  const box = (item, fill, stroke, textColor, fontSize, weight) => `<g><rect x="${item.x - 58}" y="${item.y - 18}" width="116" height="36" rx="8" fill="${fill}" stroke="${stroke}"/><text x="${item.x}" y="${item.y + 5}" text-anchor="middle" fill="${textColor}" font-size="${fontSize}" font-family="inherit" font-weight="${weight}">${esc(item.node.data.text)}</text></g>`
  const edges = nodes.flatMap(item => item.children.map(child => `<path d="M ${item.x + 58} ${item.y} C ${item.x + 105} ${item.y}, ${child.x - 105} ${child.y}, ${child.x - 58} ${child.y}" fill="none" stroke="${colors.line}" stroke-width="2"/>`)).join('')
  const boxes = nodes.map(item => item.depth === 0
    ? box(item, colors.root, colors.root, colors.rootText, 16, 700)
    : box(item, item.children.length ? colors.branch : colors.node, item.children.length ? colors.branchBorder : colors.nodeBorder, item.children.length ? colors.branchText : colors.nodeText, item.children.length ? 14 : 13, item.children.length ? 600 : 500)).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="讲义中的思维导图" style="background:${colors.background};font-family:inherit">${edges}${boxes}</svg>`
}

function sanitizeLearningMermaidSvg(svg) {
  if (typeof window === 'undefined' || !window.document) return ''
  const sanitizer = DOMPurify(window)
  const removeExternalSvgReference = (_node, attribute) => {
    if (['href', 'xlink:href'].includes(attribute.attrName.toLowerCase()) && !attribute.attrValue.startsWith('#')) {
      attribute.keepAttr = false
    }
  }
  sanitizer.addHook('uponSanitizeAttribute', removeExternalSvgReference)
  try {
    return sanitizer.sanitize(svg, {
      USE_PROFILES: { svg: true },
      FORBID_TAGS: ['foreignObject', 'script', 'iframe', 'object', 'embed'],
      ALLOW_ARIA_ATTR: true,
      ALLOW_DATA_ATTR: false,
    })
  } finally {
    sanitizer.removeHook('uponSanitizeAttribute', removeExternalSvgReference)
  }
}

function sanitizeLearningHtml(html) {
  if (!learningHtmlSanitizer?.isSupported) {
    throw new Error('学习文档 HTML 清理需要浏览器 DOM')
  }
  return learningHtmlSanitizer.sanitize(html, {
    ALLOWED_TAGS: learningHtmlTags,
    ALLOWED_ATTR: [...globalLearningHtmlAttributes, ...new Set(Object.values(learningHtmlAttributes).flat())],
    ALLOWED_URI_REGEXP: learningUriPattern,
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    ADD_DATA_URI_TAGS: ['img'],
  })
}

function lineStarts(source) {
  const starts = [0]
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\n') starts.push(index + 1)
  }
  return starts
}

function sourceRangeForToken(token, source, starts, sourceLineOffset = 0) {
  if (!token?.map || token.map.length < 2) return null
  const startLine = Math.max(0, Number(token.map[0]) + sourceLineOffset)
  const endLine = Math.max(startLine, Number(token.map[1]) + sourceLineOffset)
  const start = starts[Math.min(startLine, starts.length - 1)] ?? 0
  const end = endLine < starts.length ? starts[endLine] : source.length
  // These offsets use JavaScript string indexing (UTF-16), matching DOM
  // selection offsets and the persisted anchor start/end fields.
  const boundedStart = Math.max(0, Math.min(source.length, start))
  return { start: boundedStart, end: Math.max(boundedStart, Math.min(source.length, end)) }
}

export function stripLearningDocumentTitle(content, title = '') {
  const source = String(content || '')
  const heading = source.match(/^(?:[ \t]*\r?\n)* {0,3}#{1,2}[ \t]+([^\r\n]+)(?:\r?\n|$)/)
  return heading && heading[1].trim() === String(title || '').trim()
    ? source.slice(heading[0].length)
    : source
}

export function getLearningDocumentImageSources(content, title = '') {
  const source = stripLearningDocumentTitle(content, title)
  const renderer = createMarkdownRenderer()
  const environment = {}
  const tokens = renderer.parse(source, environment)
  const sources = new Set()
  for (const token of tokens) for (const child of token.children || []) {
    if (child.type === 'image') {
      const value = child.attrGet('src') || ''
      if (value) sources.add(value)
    }
  }
  return [...sources].slice(0, 8)
}

let learningDiagramCloneId = 0

function isolateLearningDiagramSvgIds(root) {
  for (const svg of root.querySelectorAll('svg')) {
    const prefix = 'learning-diagram-copy-' + (++learningDiagramCloneId) + '-'
    const idMap = new Map()
    const elements = [svg, ...svg.querySelectorAll('[id]')]
    for (const element of elements) {
      if (!element.id) continue
      const originalId = element.id
      const nextId = prefix + originalId
      idMap.set(originalId, nextId)
      element.id = nextId
    }
    for (const element of [svg, ...svg.querySelectorAll('*')]) {
      for (const attribute of [...element.attributes]) {
        let value = attribute.value.replace(/url\(#([^)]+)\)/g, (_match, id) => 'url(#' + (idMap.get(id) || prefix + id) + ')')
        if ((attribute.name === 'href' || attribute.name === 'xlink:href') && value.startsWith('#')) {
          const id = value.slice(1)
          value = '#' + (idMap.get(id) || prefix + id)
        }
        if (value !== attribute.value) element.setAttribute(attribute.name, value)
      }
    }
  }
}

function parseDiagramViewBox(svg) {
  const values = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number)
  if (values.length === 4 && values.every(Number.isFinite) && values[2] > 0 && values[3] > 0) return values
  const width = Number.parseFloat(svg.getAttribute('width'))
  const height = Number.parseFloat(svg.getAttribute('height'))
  return [0, 0, Number.isFinite(width) && width > 0 ? width : 800, Number.isFinite(height) && height > 0 ? height : 500]
}

function attachLearningDiagramControls(root) {
  const controls = []
  let activeOverlay = null
  let activeOverlayControlsCleanup = null
  let restoreFocus = null
  let bodyOverflowBeforeOverlay = ''

  const closeActiveOverlay = () => {
    if (!activeOverlay) return
    const overlay = activeOverlay
    activeOverlay = null
    activeOverlayControlsCleanup?.()
    activeOverlayControlsCleanup = null
    overlay.removeEventListener('click', closeOnBackdrop)
    overlay.removeEventListener('keydown', closeOnEscape)
    overlay.remove()
    document.body.style.overflow = bodyOverflowBeforeOverlay
    bodyOverflowBeforeOverlay = ''
    restoreFocus?.focus?.({ preventScroll: true })
    restoreFocus = null
  }

  const closeOnBackdrop = event => {
    if (event.target === activeOverlay) closeActiveOverlay()
  }

  const closeOnEscape = event => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeActiveOverlay()
      return
    }
    if (event.key !== 'Tab' || !activeOverlay) return
    const focusable = [...activeOverlay.querySelectorAll('button:not([disabled]), [tabindex="0"]')]
      .filter(element => element.getClientRects().length > 0)
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (!first || !last) return
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  const openEnlarged = (section, trigger) => {
    if (root.classList.contains('learning-diagram-overlay')) return
    closeActiveOverlay()
    const overlay = document.createElement('div')
    overlay.className = 'learning-diagram-overlay markdown-content learning-document-preview'
    overlay.setAttribute('role', 'presentation')
    const theme = getComputedStyle(section)
    for (const token of [
      '--learning-paper', '--ui-bg-0', '--ui-bg-1', '--ui-bg-2', '--ui-text-main', '--ui-text-sub', '--ui-text-dim',
      '--ui-text-main-rgb', '--ui-border-card', '--ui-accent', '--ui-accent-text', '--ui-accent-secondary',
      '--ui-accent-soft', '--ui-accent-soft-border', '--ui-accent-soft-text', '--ui-on-accent', '--ui-focus-ring',
      '--ui-radius-card', '--ui-content-font-family', '--ui-shadow-dialog',
    ]) {
      const value = theme.getPropertyValue(token).trim()
      if (value) overlay.style.setProperty(token, value)
    }
    const enlarged = section.cloneNode(true)
    enlarged.classList.remove('is-collapsed')
    enlarged.setAttribute('role', 'dialog')
    enlarged.setAttribute('aria-modal', 'true')
    enlarged.setAttribute('aria-label', section.classList.contains('learning-mindmap') ? '放大思维导图' : '放大 Mermaid 图表')
    enlarged.setAttribute('tabindex', '-1')
    isolateLearningDiagramSvgIds(enlarged)
    overlay.append(enlarged)
    overlay.__learningDiagramClose = closeActiveOverlay
    overlay.addEventListener('click', closeOnBackdrop)
    overlay.addEventListener('keydown', closeOnEscape)
    bodyOverflowBeforeOverlay = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.body.append(overlay)
    activeOverlay = overlay
    restoreFocus = trigger
    activeOverlayControlsCleanup = attachLearningDiagramControls(overlay)
    overlay.querySelector('[data-learning-diagram-action="close"]')?.focus({ preventScroll: true })
  }

  const updateCollapseButtons = () => {
    for (const control of controls) {
      const collapsed = control.section.classList.contains('is-collapsed')
      const button = control.section.querySelector('[data-learning-diagram-action="toggle-collapse"]')
      const icon = button?.querySelector('i')
      button?.setAttribute('aria-expanded', String(!collapsed))
      button?.setAttribute('aria-label', collapsed ? '展开图表' : '折叠图表')
      button?.setAttribute('title', collapsed ? '展开' : '折叠')
      icon?.classList.toggle('ri-arrow-up-s-line', !collapsed)
      icon?.classList.toggle('ri-arrow-down-s-line', collapsed)
    }
  }
  const onClick = event => {
    const button = event.target.closest?.('[data-learning-diagram-action]')
    if (!button || !root.contains(button)) return
    const control = controls.find(item => item.section.contains(button))
    if (!control) return
    event.preventDefault()
    event.stopPropagation()
    const action = button.dataset.learningDiagramAction
    if (action === 'toggle-collapse') {
      control.section.classList.toggle('is-collapsed')
      updateCollapseButtons()
    } else if (action === 'enlarge') openEnlarged(control.section, button)
    else if (action === 'close') root.__learningDiagramClose?.()
    else if (action === 'zoom-in') control.zoom(1.2)
    else if (action === 'zoom-out') control.zoom(1 / 1.2)
    else if (action === 'reset') control.reset()
  }
  const onWheel = event => {
    const stage = event.target.closest?.('.learning-diagram-stage')
    const control = controls.find(item => item.stage === stage)
    if (!control) return
    event.preventDefault()
    control.zoom(event.deltaY < 0 ? 1.12 : 1 / 1.12)
  }
  const registerDiagram = section => {
    const stage = section.querySelector('.learning-diagram-stage')
    const svg = stage?.querySelector('svg, .learning-diagram-canvas svg')
    if (!stage || !svg || controls.some(item => item.svg === svg)) return
    const [baseX, baseY, baseWidth, baseHeight] = parseDiagramViewBox(svg)
    let zoom = 1
    let x = baseX
    let y = baseY
    let pointer = null
    const update = () => {
      svg.setAttribute('viewBox', `${x} ${y} ${baseWidth / zoom} ${baseHeight / zoom}`)
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet')
      const label = section.querySelector('.learning-diagram-zoom')
      if (label) label.textContent = `${Math.round(zoom * 100)}%`
    }
    const onPointerDown = event => {
      if (event.button !== 0 || event.target.closest?.('button')) return
      pointer = { id: event.pointerId, clientX: event.clientX, clientY: event.clientY, x, y }
      stage.setPointerCapture?.(event.pointerId)
      stage.classList.add('is-panning')
    }
    const onPointerMove = event => {
      if (!pointer || pointer.id !== event.pointerId) return
      const rect = stage.getBoundingClientRect()
      x = pointer.x - (event.clientX - pointer.clientX) / Math.max(rect.width, 1) * (baseWidth / zoom)
      y = pointer.y - (event.clientY - pointer.clientY) / Math.max(rect.height, 1) * (baseHeight / zoom)
      update()
    }
    const onPointerEnd = event => {
      if (!pointer || pointer.id !== event.pointerId) return
      pointer = null
      stage.classList.remove('is-panning')
      stage.releasePointerCapture?.(event.pointerId)
    }
    stage.addEventListener('pointerdown', onPointerDown)
    stage.addEventListener('pointermove', onPointerMove)
    stage.addEventListener('pointerup', onPointerEnd)
    stage.addEventListener('pointercancel', onPointerEnd)
    controls.push({ section, stage, svg, zoom(factor) {
      const nextZoom = Math.max(0.6, Math.min(4, zoom * factor))
      if (nextZoom === zoom) return
      const centerX = x + baseWidth / (zoom * 2)
      const centerY = y + baseHeight / (zoom * 2)
      zoom = nextZoom
      x = centerX - baseWidth / (zoom * 2)
      y = centerY - baseHeight / (zoom * 2)
      update()
    }, reset() { zoom = 1; x = baseX; y = baseY; update() }, cleanup() {
      stage.classList.remove('is-panning')
      stage.removeEventListener('pointerdown', onPointerDown)
      stage.removeEventListener('pointermove', onPointerMove)
      stage.removeEventListener('pointerup', onPointerEnd)
      stage.removeEventListener('pointercancel', onPointerEnd)
    } })
    update()
  }
  const registerAll = () => root.querySelectorAll('.learning-mermaid, .learning-mindmap').forEach(registerDiagram)
  const observer = typeof MutationObserver === 'function' ? new MutationObserver(registerAll) : null
  observer?.observe(root, { childList: true, subtree: true })
  registerAll()
  updateCollapseButtons()
  root.addEventListener('click', onClick, true)
  root.addEventListener('wheel', onWheel, { passive: false })
  return () => {
    closeActiveOverlay()
    observer?.disconnect()
    root.removeEventListener('click', onClick, true)
    root.removeEventListener('wheel', onWheel)
    controls.forEach(control => control.cleanup())
  }
}

function learningDiagramTitle(tokens, index) {
  for (let tokenIndex = index - 1; tokenIndex >= 0; tokenIndex -= 1) {
    if (tokens[tokenIndex].type !== 'heading_open') continue
    const inlineToken = tokens[tokenIndex + 1]
    if (inlineToken?.type !== 'inline') return ''
    return (inlineToken.children || []).map(child => {
      if (child.type === 'text' || child.type === 'code_inline' || child.type === 'image') return child.content || ''
      if (child.type === 'softbreak' || child.type === 'hardbreak') return ' '
      return ''
    }).join('').replace(/\s+/g, ' ').trim()
  }
  return ''
}

function renderLearningCodeBlock(tokens, index, options, _environment, renderer) {
  const token = tokens[index]
  const language = String(token.info || '').trim().split(/\s+/, 1)[0]
  const languageClass = language ? ' language-' + language.replace(/[^A-Za-z0-9_-]/g, '') : ''
  const languageLabel = escapeHtml(language ? language.charAt(0).toUpperCase() + language.slice(1) : 'Text')
  const highlighted = options.highlight?.(token.content, language, '') || escapeHtml(token.content)

  token.attrJoin('class', 'learning-code-block')
  token.attrSet('data-learning-code-block', 'true')

  return [
    '<div' + renderer.renderAttrs(token) + '>',
    '<div class="learning-code-toolbar" role="toolbar" aria-label="代码块工具栏">',
    '<button type="button" class="learning-code-action" data-learning-code-action="toggle" aria-expanded="true" aria-label="折叠代码" title="折叠代码">',
    '<i class="ri-contract-up-down-line" aria-hidden="true"></i>',
    '</button>',
    '<span class="learning-code-language">' + languageLabel + '</span>',
    '<button type="button" class="learning-code-action" data-learning-code-action="copy" aria-label="复制代码" title="复制代码">',
    '<i class="ri-file-copy-line" aria-hidden="true"></i>',
    '</button>',
    '</div>',
    '<pre><code class="hljs' + languageClass + '">' + highlighted + '</code></pre>',
    '<button type="button" class="learning-code-expand" data-learning-code-action="expand" aria-label="展开完整代码">',
    '<i class="ri-arrow-down-s-line" aria-hidden="true"></i><span>展开代码</span>',
    '</button>',
    '</div>',
  ].join('')
}

export function renderLearningDocument(content, title = '', imageDataUrls = {}, missingImageLabel = '图片未加载') {
  const original = String(content || '')
  const source = stripLearningDocumentTitle(original, title)
  const sourceIndex = source ? original.indexOf(source) : -1
  const sourceLineOffset = sourceIndex >= 0 ? original.slice(0, sourceIndex).split('\n').length - 1 : 0
  const starts = lineStarts(original)
  const renderer = createMarkdownRenderer({ html: true })
  renderer.renderer.rules.fence = (tokens, index, options, environment, self) => {
    const token = tokens[index]
    const language = String(token.info || '').trim().split(/\s+/, 1)[0].toLowerCase()
    if (language === 'mermaid') {
      const source = String(token.content || '').trim()
      const diagramTitle = learningDiagramTitle(tokens, index)
      const diagram = /^mindmap(?:\s|$)/i.test(source)
        ? learningMindmapFence(self, token, diagramTitle)
        : learningMermaidFence(self, token, diagramTitle)
      if (diagram) return diagram
    }
    return renderLearningCodeBlock(tokens, index, options, environment, self)
  }
  renderer.renderer.rules.code_block = renderLearningCodeBlock
  const environment = {}
  const tokens = renderer.parse(source, environment)
  for (const token of tokens) {
    if (!token.block || !token.map || !token.tag) continue
    const range = sourceRangeForToken(token, original, starts, sourceLineOffset)
    if (!range) continue
    token.attrSet('data-source-line', String(token.map[0] + 1 + sourceLineOffset))
    token.attrSet('data-source-line-end', String(token.map[1] + sourceLineOffset))
    token.attrSet('data-source-start', String(range.start))
    token.attrSet('data-source-end', String(range.end))
  }
  for (const token of tokens) for (const child of token.children || []) {
    if (child.type !== 'image') continue
    const originalSource = child.attrGet('src') || ''
    const dataUrl = imageDataUrls[originalSource]
    if (/^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(dataUrl || '') && dataUrl.length <= 11 * 1024 * 1024) {
      child.attrSet('src', dataUrl)
    } else {
      child.type = 'text'
      child.tag = ''
      child.attrs = null
      child.children = null
      child.content = `[${missingImageLabel}：${child.content || '图片资源不可用'}]`
      child.nesting = 0
    }
  }
  return sanitizeLearningHtml(renderer.renderer.render(tokens, renderer.options, environment))
}

export function hydrateLearningDocumentDiagrams(root, { isDark = false } = {}) {
  if (!root?.querySelectorAll || typeof window === 'undefined' || !window.document) return () => {}
  const diagrams = [...root.querySelectorAll('.learning-mermaid[data-learning-mermaid]')]
  const mindmaps = [...root.querySelectorAll('.learning-mindmap[data-learning-mindmap]')]
  if (!diagrams.length && !mindmaps.length) return () => {}

  let disposed = false
  const cleanupDiagramControls = attachLearningDiagramControls(root)
  void (diagrams.length ? loadLearningMermaid() : Promise.resolve(null)).then(async mermaid => {
    if (!mermaid || disposed) return
    mermaid.initialize({
      startOnLoad: false,
      suppressErrorRendering: true,
      securityLevel: 'strict',
      htmlLabels: false,
      theme: isDark ? 'dark' : 'default',
      fontFamily: 'inherit',
      maxTextSize: MAX_LEARNING_MERMAID_SOURCE,
      maxEdges: 100,
      flowchart: { htmlLabels: false, useMaxWidth: true },
    })

    for (const element of diagrams) {
      if (disposed || !element.isConnected) continue
      const stage = element.querySelector('.learning-mermaid-stage')
      const status = element.querySelector('.learning-mermaid-status')
      if (!stage || !status) continue
      let source = ''
      const renderId = `reviva-learning-diagram-${++mermaidRenderId}`
      try {
        status.hidden = false
        status.textContent = '正在绘制关系图…'
        source = decodeURIComponent(element.dataset.learningMermaid || '')
        if (!source.trim() || source.length > MAX_LEARNING_MERMAID_SOURCE) throw new Error('图表内容为空或超过长度限制')
        const { svg } = await mermaid.render(renderId, source)
        if (disposed || !element.isConnected) continue
        const safeSvg = sanitizeLearningMermaidSvg(svg)
        if (!safeSvg.includes('<svg')) throw new Error('关系图 SVG 清理失败')
        const canvas = stage.querySelector('.learning-diagram-canvas') || stage
        canvas.innerHTML = safeSvg
        const svgElement = stage.querySelector('svg')
        if (!svgElement) throw new Error('关系图没有可显示的 SVG 内容')
        svgElement.setAttribute('role', 'img')
        svgElement.setAttribute('aria-label', '讲义中的关系图')
        svgElement.style.width = '100%'
        svgElement.style.maxWidth = 'none'
        svgElement.style.height = '100%'
        element.classList.remove('learning-mermaid-error')
        status.hidden = true
      } catch (cause) {
        if (disposed || !element.isConnected) continue
        element.classList.add('learning-mermaid-error')
        stage.replaceChildren()
        status.hidden = false
        status.textContent = '关系图渲染失败；源码仍保留在下方。'
        status.title = cause?.message || String(cause)
      } finally {
        // Mermaid may leave a temporary body container when parsing fails.
        window.document.getElementById(`d${renderId}`)?.remove()
      }
    }
  }).catch(cause => {
    if (disposed) return
    for (const element of diagrams) {
      if (!element.isConnected) continue
      const status = element.querySelector('.learning-mermaid-status')
      if (!status) continue
      element.classList.add('learning-mermaid-error')
      status.hidden = false
      status.textContent = '关系图绘图库暂时无法加载；源码仍保留在下方。'
      status.title = cause?.message || String(cause)
    }
  })

  for (const element of mindmaps) {
    const stage = element.querySelector('.learning-mindmap-stage')
    const status = element.querySelector('.learning-mindmap-status')
    if (!stage || !status) continue
    try {
      const data = parseLearningMindmap(decodeURIComponent(element.dataset.learningMindmap || ''))
      if (!data) throw new Error('思维导图语法无法解析')
      stage.innerHTML = learningMindmapSvg(data, {
        background: 'var(--learning-paper)',
        line: 'var(--ui-accent-secondary)',
        root: 'var(--ui-accent)',
        branch: 'var(--ui-accent-soft)',
        node: 'var(--learning-paper)',
        rootText: 'var(--ui-on-accent)',
        branchText: 'var(--ui-accent-soft-text)',
        nodeText: 'var(--ui-text-main)',
        branchBorder: 'var(--ui-accent-soft-border)',
        nodeBorder: 'var(--ui-border-card)',
      })
      status.hidden = true
      element.classList.remove('learning-mindmap-error')
    } catch (cause) {
      element.classList.add('learning-mindmap-error')
      status.hidden = false
      status.textContent = '思维导图渲染失败；源码仍保留在下方。'
      status.title = cause?.message || String(cause)
    }
  }

  return () => {
    if (disposed) return
    disposed = true
    cleanupDiagramControls()
  }
}

function occurrences(source, needle) {
  const positions = []
  if (!needle) return positions
  let offset = 0
  while ((offset = source.indexOf(needle, offset)) >= 0) {
    positions.push(offset)
    offset += Math.max(needle.length, 1)
  }
  return positions
}

export function createLearningDocumentAnchor(source, selectedText, startHint = 0, options = {}) {
  const content = String(source || '')
  const quote = String(selectedText || '').trim()
  if (!quote) return null
  const rangeStart = Number.isInteger(options?.start) ? Math.max(0, Math.min(content.length, options.start)) : 0
  const rangeEnd = Number.isInteger(options?.end) ? Math.max(rangeStart, Math.min(content.length, options.end)) : content.length
  const matches = occurrences(content.slice(rangeStart, rangeEnd), quote).map(position => position + rangeStart)
  const start = matches.length === 1
    ? matches[0]
    : matches.length > 1
      ? matches.reduce((closest, candidate) => Math.abs(candidate - startHint) < Math.abs(closest - startHint) ? candidate : closest, matches[0])
      : Math.max(0, Math.min(content.length, Number(startHint) || 0))
  const prefix = content.slice(Math.max(0, start - 80), start)
  const suffix = matches.length ? content.slice(start + quote.length, start + quote.length + 80) : ''
  const line = content.slice(0, start).split('\n').length
  return { quote, prefix, suffix, start, end: start + quote.length, line, exact: matches.length > 0 }
}

export function locateLearningDocumentAnchor(source, anchor = {}) {
  const content = String(source || '')
  const quote = String(anchor.quote || '')
  if (!quote) return { status: 'invalid', start: -1, end: -1, line: 0 }
  const matches = occurrences(content, quote)
  if (!matches.length) return { status: 'missing', start: -1, end: -1, line: 0 }
  const narrowed = matches.filter(start => {
    const prefix = String(anchor.prefix || '')
    const suffix = String(anchor.suffix || '')
    return (!prefix || content.slice(Math.max(0, start - prefix.length), start) === prefix)
      && (!suffix || content.slice(start + quote.length, start + quote.length + suffix.length) === suffix)
  })
  const candidates = narrowed.length ? narrowed : matches
  if (candidates.length !== 1) return { status: 'ambiguous', start: -1, end: -1, line: 0, candidates: candidates.length }
  const start = candidates[0]
  return {
    status: 'found',
    start,
    end: start + quote.length,
    line: content.slice(0, start).split('\n').length,
  }
}

export function mergeDocumentAnchor(anchor, located) {
  if (!anchor || located?.status !== 'found') return { ...(anchor || {}), locatorStatus: located?.status || 'invalid' }
  return { ...anchor, start: located.start, end: located.end, line: located.line, locatorStatus: 'found' }
}

export function createLearningDocumentLink(documentId, anchor = {}) {
  const id = String(documentId || '').trim()
  if (!id) throw new Error('学习文档身份不能为空')
  const query = new URLSearchParams()
  query.set('documentId', id)
  if (Number.isInteger(anchor.line) && anchor.line > 0) query.set('line', String(anchor.line))
  if (anchor.quote) query.set('quote', String(anchor.quote).slice(0, 500))
  if (anchor.prefix) query.set('prefix', String(anchor.prefix).slice(-80))
  if (anchor.suffix) query.set('suffix', String(anchor.suffix).slice(0, 80))
  return `reviva-document://open?${query.toString()}`
}
