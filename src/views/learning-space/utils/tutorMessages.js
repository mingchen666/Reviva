export const HISTORY_PAGE_SIZE = 30

export function mergeMessagePage(current, incoming, prepend = false) {
  const latest = new Map(incoming.map(message => [message.id, message]))
  const ordered = prepend ? [...incoming, ...current] : [...current, ...incoming]
  const seen = new Set()
  return ordered.filter(message => {
    if (!message.id || seen.has(message.id)) return false
    seen.add(message.id)
    return true
  }).map(message => latest.get(message.id) || message)
}

export function messageLayout(messages, heights) {
  const offsets = [0]
  for (const message of messages) offsets.push(offsets.at(-1) + (heights.get(message.id) || (message.role === 'user' ? 96 : 220)))
  return offsets
}

export function messageWindow(offsets, top, viewport, overscan = 600) {
  const count = offsets.length - 1
  if (!count) return { start: 0, end: 0, before: 0, after: 0 }
  const indexAt = value => {
    let low = 0, high = count
    while (low < high) {
      const middle = (low + high) >>> 1
      if (offsets[middle + 1] <= value) low = middle + 1
      else high = middle
    }
    return Math.min(count - 1, low)
  }
  const start = indexAt(Math.max(0, top - overscan))
  const end = Math.min(count, indexAt(top + Math.max(1, viewport) + overscan) + 1)
  return { start, end, before: offsets[start], after: offsets[count] - offsets[end] }
}

// Panel-local and bounded by both count and text size. Completed, off-screen
// replies are reused when scrolling back; streaming drafts never fill the cache.
export function createMessageMarkdownCache(render, maxChars = 1_000_000) {
  const cache = new Map()
  let chars = 0
  return (id, text, streaming = false) => {
    const hit = cache.get(id)
    if (hit?.text === text) { cache.delete(id); cache.set(id, hit); return hit.html }
    const html = render(text)
    if (streaming) return html
    if (hit) { cache.delete(id); chars -= hit.size }
    const size = text.length + html.length
    if (size <= maxChars) { cache.set(id, { text, html, size }); chars += size }
    while (chars > maxChars || cache.size > 80) {
      const key = cache.keys().next().value
      chars -= cache.get(key).size
      cache.delete(key)
    }
    return html
  }
}

// 虚拟列表滚动时消息行会反复挂载。已保存的图片在同一目标和会话里只读取一次，读取失败不缓存，总量有上限。
export function createAttachmentCache(read, { maxEntries = 16, maxChars = 60_000_000 } = {}) {
  const entries = new Map()
  let chars = 0
  const remove = id => { const hit = entries.get(id); if (hit) { entries.delete(id); chars -= hit.size } }
  const trim = () => {
    while (entries.size && (entries.size > maxEntries || chars > maxChars)) remove(entries.keys().next().value)
  }
  return {
    load(id) {
      const hit = entries.get(id)
      if (hit) { entries.delete(id); entries.set(id, hit); return hit.promise }
      const entry = { size: 0 }
      entry.promise = Promise.resolve().then(() => read(id)).then(result => {
        if (!result?.dataUrl) throw new Error('图片加载失败')
        if (entries.get(id) === entry) { entry.size = result.dataUrl.length; chars += entry.size; trim() }
        return result
      }, error => {
        if (entries.get(id) === entry) remove(id)
        throw error
      })
      entries.set(id, entry)
      trim()
      return entry.promise
    },
    forget: remove,
    get size() { return entries.size },
  }
}
