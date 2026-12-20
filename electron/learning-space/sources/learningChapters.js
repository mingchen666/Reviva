import { chapterRanges, maxChapterRanges, maxDirectoryPages } from '../../../src/utils/learningChapterScope.js'

export function chapterLevel(entries, total) {
  const valid = entries.filter(entry => entry.title && entry.start >= 1 && entry.start <= total)
  const levels = [...new Set(valid.map(entry => entry.level))].sort((a, b) => a - b)
  const outer = valid.filter(entry => entry.level === levels[0])
  // Some e-books put all chapter bookmarks under one book-title bookmark.
  if (outer.length === 1 && levels.length > 1 && outer[0].start <= valid.find(entry => entry.level === levels[1]).start) {
    const inner = valid.filter(entry => entry.level === levels[1])
    if (inner.length > 1) return chapterRanges(inner, total)
  }
  return chapterRanges(outer, total)
}

export function normalizeChapterScope(scope) {
  if (!scope || !['pdf', 'docx'].includes(scope.format) || !['all', 'chapters', 'range'].includes(scope.mode)
    || typeof scope.stamp !== 'string' || !/^[a-f0-9]{64}$/.test(scope.stamp)
    || !Array.isArray(scope.ranges) || !scope.ranges.length || scope.ranges.length > maxChapterRanges) {
    throw new Error('请选择有效的章节范围')
  }
  const ranges = scope.ranges.map(range => {
    if (!range || !Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end)
      || range.start < 1 || range.end < range.start || typeof range.title !== 'string' || !range.title.trim()) {
      throw new Error('章节起止位置无效')
    }
    return { title: range.title.trim().slice(0, 180), start: range.start, end: range.end }
  }).sort((a, b) => a.start - b.start)
  if (ranges.some((range, index) => index && (range.start <= ranges[index - 1].end
    || (scope.mode === 'all' && range.start !== ranges[index - 1].end + 1)))) {
    throw new Error('请检查章节范围是否重叠或遗漏')
  }
  const normalized = { format: scope.format, mode: scope.mode, stamp: scope.stamp, ranges }
  if (scope.directory) {
    const { start, end, offset } = scope.directory
    if (scope.format !== 'pdf' || ![start, end, offset].every(Number.isSafeInteger) || start < 1 || end < start || end - start >= maxDirectoryPages) {
      throw new Error('目录页范围无效')
    }
    normalized.directory = { start, end, offset }
  }
  return normalized
}

export function chapterSamplePositions(range, format) {
  const positions = [range.start]
  const span = range.end - range.start
  if (span >= (format === 'pdf' ? 2 : 8)) positions.push(range.start + Math.ceil(span / 2))
  else if (format === 'pdf' && span === 1) positions.push(range.end)
  return positions
}

export function parseDirectoryEntries(text) {
  const entries = []
  for (const rawLine of text.split('\n')) {
    const line = rawLine.normalize('NFKC').trim().replace(/[*_]/g, '').replace(/^#+\s*/, '')
    const match = line.match(/^(.+?)(?:\s*[.·…⋯]{2,}\s*|\s{2,}|\s*\|\s*)(\d{1,6})\s*\|?$/)
      || line.match(/^((?:第\s*[\p{N}一二三四五六七八九十百]+\s*[章节篇卷]|chapter\s+\d+)\s+.+?)\s+(\d{1,6})$/iu)
    if (!match) continue
    const title = match[1].replace(/^\|\s*/, '').trim().slice(0, 180)
    const printedPage = Number(match[2])
    if (!title || !printedPage || entries.some(entry => entry.printedPage === printedPage && entry.title === title)) continue
    entries.push({ title, printedPage })
  }
  // Printed page numbers can restart after front matter. A single offset is
  // only meaningful for a sequence with consistent page numbering.
  if (entries.length > maxChapterRanges || entries.some((entry, index) => index && entry.printedPage < entries[index - 1].printedPage)) return []
  return entries
}

export async function readOfficeData(reader, filePath, mode, args = [], maxBuffer = 1024 * 1024) {
  const result = await reader(['view', filePath, mode, ...args, '--json'], { timeoutMs: 30000, maxBuffer })
  if (result.code !== 0) throw new Error('Office 解析不可用，请到设置检查 OfficeCLI')
  let parsed
  try { parsed = JSON.parse(result.stdout) } catch { parsed = { content: result.stdout } }
  if (parsed?.success === false) throw new Error('Office 解析不可用，请到设置检查 OfficeCLI')
  return parsed.content ?? parsed.text ?? parsed.data ?? parsed
}

export async function readWordChapters(reader, filePath) {
  const [outline, first] = await Promise.all([
    readOfficeData(reader, filePath, 'outline'),
    readOfficeData(reader, filePath, 'text', ['--start', '1', '--end', '1', '--max-lines', '1']),
  ])
  const total = first.totalElements
  if (!Number.isSafeInteger(total) || total < 1) throw new Error('Word 文档没有可选的正文')
  const headings = (outline.headings || []).filter(heading => Number.isSafeInteger(heading.line) && heading.line >= 1)
  let starts = new Map(headings.map(heading => [heading.line, heading.line]))
  if (headings.length && outline.paragraphs !== total) {
    // Outline lines are paragraph numbers. Text ranges also count tables.
    const document = await readOfficeData(reader, filePath, 'text', ['--max-lines', String(total)], 24 * 1024 * 1024).catch(() => null)
    if (document?.elements?.length !== total) return { total, chapters: [] }
    starts = new Map(document.elements.map((element, index) => [element.path, index + 1])
      .filter(([elementPath]) => /^\/body\/p\[\d+\]$/.test(elementPath))
      .map(([elementPath, index]) => [Number(elementPath.match(/\d+/)[0]), index]))
    if (headings.some(heading => !starts.has(heading.line))) return { total, chapters: [] }
  }
  const entries = headings.map(heading => ({ start: starts.get(heading.line), title: heading.text?.trim(), level: heading.level }))
  return { total, chapters: chapterLevel(entries, total) }
}
