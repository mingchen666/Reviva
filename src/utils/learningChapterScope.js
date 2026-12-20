export const maxChapterRanges = 300
export const maxDirectoryPages = 12

export function chapterRangeLabel(format, { start, end }) {
  const range = start === end ? start : start + '–' + end
  return format === 'pdf' ? '第 ' + range + ' 页' : '正文位置 ' + range
}

export function chapterScopeLabel(scope) {
  if (scope.mode === 'all') return '整本'
  if (scope.mode === 'chapters') return '已选 ' + scope.ranges.length + ' 章'
  if (scope.ranges.length && scope.ranges.every((range, index) => !index || range.start === scope.ranges[index - 1].end + 1)) {
    return chapterRangeLabel(scope.format, { start: scope.ranges[0].start, end: scope.ranges.at(-1).end })
  }
  return '已选 ' + scope.ranges.length + ' 个范围'
}

// Positions are one-based. At page granularity, bookmarks that share a page
// cannot be selected independently.
export function chapterRanges(entries, total) {
  const ordered = entries.filter(entry => entry.title && Number.isInteger(entry.start) && entry.start > 0 && entry.start <= total)
    .sort((a, b) => a.start - b.start)
  const byStart = new Map()
  for (const entry of ordered) {
    const existing = byStart.get(entry.start)
    if (existing) existing.title += ' / ' + entry.title
    else byStart.set(entry.start, { title: entry.title, start: entry.start })
  }
  const chapters = [...byStart.values()]
  if (chapters.length > maxChapterRanges) return []
  return chapters.map((chapter, index) => ({
    ...chapter,
    title: chapter.title.slice(0, 180),
    end: (chapters[index + 1]?.start ?? total + 1) - 1,
  }))
}
