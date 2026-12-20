// Draft dependencies use array indices. Remap them whenever the reading order changes.
function reorderDraft(nodes, order) {
  const positions = new Map(order.map((previousIndex, index) => [previousIndex, index]))
  return order.map(previousIndex => ({
    ...nodes[previousIndex],
    dependsOn: (nodes[previousIndex].dependsOn || [])
      .filter(parent => positions.has(parent))
      .map(parent => positions.get(parent)),
  }))
}

export function removePathDraftNode(nodes, index) {
  return reorderDraft(nodes, nodes.map((_, position) => position).filter(position => position !== index))
}

export function movePathDraftNode(nodes, index, direction) {
  const target = index + direction
  if (!Number.isInteger(index) || ![-1, 1].includes(direction) || index < 0 || index >= nodes.length || target < 0 || target >= nodes.length) {
    throw new Error('无法移动到这个位置。')
  }
  const order = nodes.map((_, position) => position)
  ;[order[index], order[target]] = [order[target], order[index]]
  const moved = reorderDraft(nodes, order)
  if (moved.some((node, position) => node.dependsOn.some(parent => parent >= position))) {
    throw new Error('前置知识点需要排在后续知识点之前，请先调整前置关系。')
  }
  return moved
}
