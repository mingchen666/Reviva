export const TOPOLOGY_NODE_SIZE = [248, 180]

export function topologyNeighbors(nodes = [], edges = [], selectedId = '') {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const before = [], after = []
  for (const edge of edges) {
    if (edge.to_node_id === selectedId && byId.has(edge.from_node_id)) before.push(byId.get(edge.from_node_id))
    if (edge.from_node_id === selectedId && byId.has(edge.to_node_id)) after.push(byId.get(edge.to_node_id))
  }
  return { before, after }
}

export function topologyNodeState(node, reviewCount = 0) {
  if (reviewCount > 0) return { key: 'review', label: `${reviewCount} 题待复习`, icon: 'ri-loop-left-line' }
  if (node.status === 'completed') return { key: 'completed', label: '已完成', icon: 'ri-check-line' }
  if (node.status === 'in_progress') return { key: 'in_progress', label: '学习中', icon: 'ri-play-circle-line' }
  return { key: 'not_started', label: '未开始', icon: 'ri-checkbox-blank-circle-line' }
}

export function topologyDocumentState(node) {
  if (node.documentMissing || node.documentStatus === 'missing') return { key: 'missing', label: '讲义文件缺失', icon: 'ri-error-warning-line' }
  if (String(node.documentId || '').trim() || String(node.lecture || '').trim()) {
    return { key: 'ready', label: '讲义可读', icon: 'ri-book-open-line' }
  }
  return { key: 'empty', label: '待补讲义', icon: 'ri-file-text-line' }
}

// All user content is assigned through textContent. Nothing from a title,
// summary, or generated lecture is interpreted as HTML in the graph.
export function createTopologyCard(node, reviewCount = 0, { incoming = 0, outgoing = 0 } = {}) {
  const state = topologyNodeState(node, reviewCount)
  const content = topologyDocumentState(node)
  const title = node.title || '未命名知识点'
  const summary = String(node.summary || '').trim()
  const kind = node.is_branch ? '拓展分支' : '知识点'
  const card = document.createElement('button')
  card.type = 'button'
  card.className = 'topology-node'
  card.dataset.nodeId = String(node.id || '')
  card.dataset.state = state.key
  card.dataset.kind = node.is_branch ? 'branch' : 'concept'
  card.dataset.documentState = content.key
  card.setAttribute('aria-label', `${kind}，${title}，${state.label}，${content.label}${summary ? '，' + summary : ''}`)
  card.setAttribute('aria-description', '单击选择知识点，双击或按 Shift+Enter 打开讲义。')
  card.setAttribute('aria-pressed', 'false')
  card.title = [title, summary, '双击或 Shift+Enter 打开讲义'].filter(Boolean).join('\n')
  const add = (parent, tag, className, text) => {
    const el = document.createElement(tag)
    el.className = className
    if (text !== undefined) el.textContent = text
    parent.append(el)
    return el
  }
  const icon = (parent, className) => add(parent, 'i', className).setAttribute('aria-hidden', 'true')
  const header = add(card, 'span', 'topology-node-header')
  const type = add(header, 'span', 'topology-node-kind')
  icon(type, node.is_branch ? 'ri-git-branch-line' : 'ri-book-2-line')
  add(type, 'span', '', kind)
  const badge = add(header, 'span', 'topology-node-state')
  icon(badge, state.icon)
  add(badge, 'span', '', state.label)
  const body = add(card, 'span', 'topology-node-body')
  add(body, 'strong', 'topology-node-title', title)
  add(body, 'span', `topology-node-summary${summary ? '' : ' is-empty'}`, summary || '暂无摘要')
  const meta = add(card, 'span', 'topology-node-meta')
  const documentBadge = add(meta, 'span', 'topology-node-document')
  icon(documentBadge, content.icon)
  add(documentBadge, 'span', 'topology-node-content', content.label)
  add(meta, 'span', 'topology-node-relation').hidden = true
  // These markers sit on the same left/right centre points as G6's ports.
  // A branch or source link alone never implies a dependency port.
  if (incoming) add(card, 'span', 'topology-node-port topology-node-port-in').setAttribute('aria-hidden', 'true')
  if (outgoing) add(card, 'span', 'topology-node-port topology-node-port-out').setAttribute('aria-hidden', 'true')
  return card
}
