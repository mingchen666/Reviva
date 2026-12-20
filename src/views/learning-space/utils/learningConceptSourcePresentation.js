const sourceTypeLabels = {
  legacy: '旧节点记录',
  manual: '手动创建',
  path: '学习路径',
  tutor: '导师拓展',
  document_selection: '讲义选区',
  concept_reuse: '概念复用',
}

export function learningConceptSourcePresentation(source = {}) {
  const typeLabel = sourceTypeLabels[source.source_type] || '其他来源'
  const reference = source.source_ref && typeof source.source_ref === 'object' ? source.source_ref : {}
  const anchor = source.anchor && typeof source.anchor === 'object' ? source.anchor : {}
  const pathName = String(source.document_path || '').replace(/\\/g, '/').split('/').filter(Boolean).at(-1) || ''
  const title = String(anchor.quote || reference.quote || reference.title || reference.name || pathName || source.source_node_title || typeLabel).trim()
  const context = [source.source_goal_name, anchor.line ? `第 ${anchor.line} 行` : ''].filter(Boolean).join(' · ')

  if (!source.document_id) {
    return { typeLabel, title, context, statusKey: 'unlinked', statusLabel: '未关联讲义', canOpen: false }
  }
  if (source.document_status === 'available') {
    return { typeLabel, title, context, statusKey: 'ready', statusLabel: '可定位', canOpen: true }
  }
  if (source.document_status === 'missing') {
    return { typeLabel, title, context, statusKey: 'missing', statusLabel: '文件缺失', canOpen: false }
  }
  return { typeLabel, title, context, statusKey: 'unavailable', statusLabel: '当前不可用', canOpen: false }
}
