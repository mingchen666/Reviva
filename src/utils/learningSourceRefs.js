// Pure reference helpers shared by the renderer and the learning domain.
export function sourceKey(source) {
  if (source.type === 'wiki_page') return `wiki:${source.wikiId}:${source.path}`
  if (source.type === 'local_document') return `local:${source.path}`
  return `${source.type === 'document' ? 'doc' : source.type}:${source.id}${source.kbId ? `:${source.kbId}` : ''}`
}

export function sourceRef(source) {
  const ref = { type: source.type, name: String(source.name || source.title || '') }
  for (const key of ['id', 'path', 'wikiId', 'kbId']) if (source[key]) ref[key] = source[key]
  if (source.learningScope != null) ref.learningScope = source.learningScope
  return ref
}

export const sourceStatusLabel = source => ({ ready: '可读取', partial: '部分可读', queued: '等待解析', processing: '解析中', failed: '解析失败', unavailable: '不可读取', missing: '资料已失效', unknown: '状态未知', search: '按需检索', untested: '待验证', checking: '检查中', needs_ocr: '需要 OCR' })[source.status] || '待检查'

export function sourceLocatorLabel(locator = {}) {
  const labels = []
  const positive = value => Number.isFinite(Number(value)) && Number(value) > 0
  const time = value => {
    const seconds = Math.floor(Number(value) / 1000)
    const hours = Math.floor(seconds / 3600)
    return `${hours ? `${hours}:` : ''}${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  }
  if (positive(locator.startPage)) labels.push(`第 ${Number(locator.startPage)} 页`)
  if (positive(locator.start)) labels.push(`从位置 ${Number(locator.start)} 起`)
  if (positive(locator.offset)) labels.push(`字符位置 ${Number(locator.offset) + 1}`)
  const start = locator.segmentStartMs ?? locator.startMs
  const end = locator.segmentEndMs ?? locator.endMs
  if (start != null && Number.isFinite(Number(start)) && Number(start) >= 0) labels.push(`${time(start)}${end != null && Number.isFinite(Number(end)) && Number(end) >= Number(start) ? `–${time(end)}` : ''}`)
  if (locator.query) labels.push(`检索：${String(locator.query).slice(0, 80)}`)
  else if (locator.cursor) labels.push('转写续读片段')
  return labels.join(' · ') || '本次读取片段'
}
