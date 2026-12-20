// Textarea selection offsets use UTF-16, just like slice(). Keep the original
// Markdown intact outside the selected text or selected lines.
export function noteExcerpt(content) {
  return String(content || '')
    .replace(/```[\s\S]*?```/g, ' 代码片段 ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s*)?|\d+\.\s+)/gm, '')
    .replace(/[*`_~]/g, '')
    .replace(/\s+/g, ' ').trim().slice(0, 100) || '空白笔记'
}

export function formatNoteSelection(content, start, end, command) {
  start = Math.max(0, Math.min(start, content.length))
  end = Math.max(start, Math.min(end, content.length))
  const selected = content.slice(start, end)
  if (['heading', 'list', 'quote'].includes(command)) {
    const from = start === 0 ? 0 : content.lastIndexOf('\n', start - 1) + 1
    const last = end > start && content[end - 1] === '\n' ? end - 1 : end
    const lineEnd = content.indexOf('\n', last)
    const to = lineEnd < 0 ? content.length : lineEnd
    const prefix = { heading: '## ', list: '- ', quote: '> ' }[command]
    const lines = content.slice(from, to).split('\n')
    const remove = lines.every(line => !line.trim() || line.startsWith(prefix))
    const replacement = lines.map(line => {
      if (!line.trim()) return line
      if (remove) return line.startsWith(prefix) ? line.slice(prefix.length) : line
      return prefix + (command === 'heading' ? line.replace(/^#{1,6}\s+/, '') : line)
    }).join('\n') || prefix
    return { from, to, replacement, selectionStart: from, selectionEnd: from + replacement.length }
  }
  if (command === 'link') {
    const label = selected || '链接文字'
    const replacement = `[${label}](https://)`
    return { from: start, to: end, replacement, selectionStart: start + label.length + 3, selectionEnd: start + replacement.length - 1 }
  }
  const marker = { bold: '**', italic: '*', code: '`' }[command]
  if (!marker) return null
  if (selected.startsWith(marker) && selected.endsWith(marker) && selected.length >= marker.length * 2) {
    const replacement = selected.slice(marker.length, -marker.length)
    return { from: start, to: end, replacement, selectionStart: start, selectionEnd: start + replacement.length }
  }
  if (content.slice(start - marker.length, start) === marker && content.slice(end, end + marker.length) === marker) {
    return { from: start - marker.length, to: end + marker.length, replacement: selected, selectionStart: start - marker.length, selectionEnd: end - marker.length }
  }
  const text = selected || { bold: '加粗文字', italic: '斜体文字', code: '代码' }[command]
  return { from: start, to: end, replacement: marker + text + marker, selectionStart: start + marker.length, selectionEnd: start + marker.length + text.length }
}
