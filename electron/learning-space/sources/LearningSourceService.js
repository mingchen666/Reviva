import fs from 'node:fs/promises'
import { constants } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { VfsPathResolver } from '../../security/VfsPathResolver.js'
import { LearningSourceCatalog } from '../../local-gateway/learning/LearningSourceCatalog.js'
import { PdfReadService } from '../../tools/pdf/PdfReadService.js'
import { PdfImageExtractor } from '../../tools/pdf/PdfImageExtractor.js'
import { extractOfficeImages } from '../../tools/officecli/OfficeImageExtractor.js'
import { PDF_MAX_PAGES } from '../../tools/pdf/PdfTypes.js'
import { runOfficeCli } from '../../tools/officecli/OfficeCliRunner.js'
import { sourceKey, sourceRef } from '../../../src/utils/learningSourceRefs.js'
import { maxDirectoryPages } from '../../../src/utils/learningChapterScope.js'
import { chapterLevel, chapterSamplePositions, normalizeChapterScope, parseDirectoryEntries, readOfficeData, readWordChapters } from './learningChapters.js'

const TEXT = new Set(['.md', '.markdown', '.txt', '.html', '.htm', '.csv', '.tsv', '.json', '.jsonl', '.xml', '.yaml', '.yml'])
const OFFICE = new Set(['.docx', '.xlsx', '.pptx'])
export const learningDocumentExtensions = ['.pdf', ...OFFICE, ...TEXT].map(ext => ext.slice(1))
const readable = filename => TEXT.has(path.extname(filename).toLowerCase()) || OFFICE.has(path.extname(filename).toLowerCase()) || /\.pdf$/i.test(filename)
const number = (value, fallback, max) => Math.min(max, Math.max(1, Math.trunc(Number(value) || fallback)))
const chapterFormat = filename => /\.(pdf|docx)$/i.exec(filename || '')?.[1].toLowerCase()
const fileStamp = stat => crypto.createHash('sha256').update(JSON.stringify([stat.dev, stat.ino, stat.size, stat.mtimeMs])).digest('hex')
const pdfBody = content => String(content || '').replace(/^## Page \d+\r?\n/, '').trim()
const usefulPdfBody = content => !!content && !/^(?:\d+|\[No (?:extractable text|OCR content)\])$/i.test(content)
const learningImageExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif'])
function hasValidLearningImageSignature(bytes, extension) {
  if (extension === '.png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  if (extension === '.jpg' || extension === '.jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  if (extension === '.gif') return bytes.length >= 6 && ['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6))
  return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
}
const isWithin = (root, target) => {
  const relative = path.relative(path.resolve(root), path.resolve(target))
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
}
const guardService = (target, assertActive) => target && new Proxy(target, { get(object, key) {
  assertActive()
  const value = Reflect.get(object, key, object)
  return typeof value === 'function' ? (...args) => { assertActive(); return value.apply(object, args) } : value
} })

function officeTextWindow(data) {
  if (typeof data === 'string') return { content: data }
  if (Array.isArray(data?.elements)) return {
    content: data.elements.map(item => String(item.text || '')).filter(Boolean).join('\n'),
    total: data.totalElements,
  }
  if (Array.isArray(data?.slides)) return {
    content: data.slides.flatMap(slide => slide.texts || []).filter(item => typeof item === 'string' && item).join('\n'),
    total: data.totalSlides,
  }
  if (Array.isArray(data?.sheets)) return {
    content: data.sheets.flatMap(sheet => (sheet.rows || []).flatMap(row => Object.entries(row.cells || {})
      .filter(([, value]) => value !== '' && value != null)
      .map(([cell, value]) => `[${sheet.name}!${cell}] ${value}`))).join('\n'),
  }
  throw new Error('Office 解析结果格式无法读取，请检查 OfficeCLI')
}

// One goal's explicit references are the authorization list. Catalog output is
// display metadata only; every read re-resolves its reference and VFS boundary.
export class LearningSourceService {
  constructor({ dbService, workDirService, wikiService, noteFileService, mediaModule, knowledgeSourceService, pdfService, officeReader } = {}) {
    this.db = dbService
    this.workDir = workDirService
    this.wiki = wikiService
    this.notes = noteFileService
    this.media = mediaModule
    this.kb = knowledgeSourceService
    this.pdf = pdfService
    this.officeReader = officeReader || runOfficeCli
    this.readStates = new Map()
    this.chapterOutlines = new Map()
    this.chapterOcrRuns = new Map()
    this.vfs = new VfsPathResolver({ workDirService })
    this.catalog = new LearningSourceCatalog({ dbService, workDirService, wikiService, mediaModule })
  }

  _file(input) {
    const normalized = typeof input === 'string' && /^docs[\\/]/i.test(input) ? `/${input.replace(/\\/g, '/')}` : input
    const resolved = this.vfs.resolveRead(normalized)
    if (!resolved.virtualPath.startsWith('/docs/')) throw new Error('资料不在当前工作区文档目录')
    return resolved
  }

  async _documentFile(source) {
    if (source.type === 'local_document') return this._file('/docs/' + source.path)
    const stored = this.db.getLearningDocument?.(source.id)?.file_path
    const descriptor = stored ? null : await this.catalog.resolve({ type: 'document', id: source.id })
    const input = stored || descriptor?.internal?.filePath
    if (!input) throw new Error('文档不存在')
    return this._file(input)
  }

  async extractPathImageCandidates(sources, { outputDir, outputRelDir, pageHints = {}, maxImages = 8, assertActive = () => {} } = {}) {
    if (!outputDir || !outputRelDir) return { candidates: [], errors: [] }
    const root = this.workDir?.getRootPath?.()
    if (!root) return { candidates: [], errors: [] }
    const docsRoot = path.resolve(root, 'docs')
    const limit = Math.min(Math.max(Math.trunc(Number(maxImages) || 8), 1), 8)
    const candidates = []
    const errors = []
    const candidateHashes = new Set()
    await fs.mkdir(outputDir, { recursive: true })

    const addCandidate = async (filePath, source, metadata = {}) => {
      assertActive()
      const extension = path.extname(filePath).toLowerCase()
      if (!learningImageExtensions.has(extension) || candidates.length >= limit) return
      const stat = await fs.stat(filePath).catch(() => null)
      if (!stat?.isFile() || stat.size <= 0 || stat.size > 8 * 1024 * 1024) return
      const bytes = await fs.readFile(filePath)
      if (!hasValidLearningImageSignature(bytes, extension)) return
      const hash = crypto.createHash('sha256').update(bytes).digest('hex')
      if (candidateHashes.has(hash)) return
      candidateHashes.add(hash)
      assertActive()
      const id = `source_image_${String(candidates.length + 1).padStart(2, '0')}`
      const candidateDir = path.join(outputDir, `source-${String(metadata.sourceIndex || 1).padStart(2, '0')}`)
      await fs.mkdir(candidateDir, { recursive: true })
      const fileName = `${id}${extension}`
      const targetPath = path.join(candidateDir, fileName)
      if (path.resolve(filePath) !== path.resolve(targetPath)) await fs.copyFile(filePath, targetPath)
      const relativeDir = `${outputRelDir}/source-${String(metadata.sourceIndex || 1).padStart(2, '0')}`
      candidates.push({
        id,
        path: targetPath,
        virtualPath: `${relativeDir}/${fileName}`,
        sourceKey: sourceKey(source),
        sourceType: source.type,
        sourceName: String(source.name || sourceKey(source)).slice(0, 160),
        name: String(metadata.name || path.basename(filePath)).slice(0, 160),
        page: Number(metadata.page) || 0,
        alt: String(metadata.alt || '').slice(0, 160),
      })
    }

    for (const [sourceIndex, source] of (Array.isArray(sources) ? sources : []).entries()) {
      if (candidates.length >= limit) break
      assertActive()
      if (!['document', 'local_document'].includes(source?.type)) continue
      const sourceOutputDir = path.join(outputDir, `source-${String(sourceIndex + 1).padStart(2, '0')}`)
      const sourceOutputRelDir = `${outputRelDir}/source-${String(sourceIndex + 1).padStart(2, '0')}`
      try {
        const file = await this._documentFile(source)
        const extension = path.extname(file.realPath).toLowerCase()
        if (extension === '.pdf') {
          const imageExtractor = new PdfImageExtractor()
          const scopedRanges = source.learningScope?.format === 'pdf' ? source.learningScope.ranges : null
          const hintedPages = (pageHints[sourceKey(source)] || []).filter(page => Number.isSafeInteger(page) && page > 0)
          const selectedPageSet = new Set(hintedPages)
          if (scopedRanges?.length) {
            for (const range of scopedRanges) {
              for (const page of chapterSamplePositions(range, 'pdf')) selectedPageSet.add(page)
            }
          }
          const selectedPages = selectedPageSet.size
            ? [...selectedPageSet].filter(page => !scopedRanges?.length || scopedRanges.some(range => page >= range.start && page <= range.end)).slice(0, 12)
            : [1, 2, 3, 4, 5]
          for (const page of selectedPages) {
            if (candidates.length >= limit) break
            assertActive()
            const extracted = await imageExtractor.extractToDirectory(file.realPath, {
              outputDir: sourceOutputDir,
              outputRelDir: sourceOutputRelDir,
              sourceId: `learning-${sourceIndex + 1}`,
              startPage: page,
              maxPages: 1,
              maxImages: limit - candidates.length,
            })
            for (const asset of extracted.assets || []) {
              if (candidates.length >= limit) break
              await addCandidate(path.join(sourceOutputDir, path.basename(asset.path)), source, {
                sourceIndex: sourceIndex + 1, name: asset.name, page: asset.page,
              })
            }
            if (!extracted.success && extracted.message) errors.push({ source: source.name, message: extracted.message })
          }
        } else if (['.docx', '.xlsx', '.pptx'].includes(extension)) {
          if (extension === '.docx' && source.learningScope?.format === 'docx' && source.learningScope.ranges?.length) {
            errors.push({ source: source.name, message: 'Word 章节范围图片暂不支持安全筛选，已跳过范围外观图' })
            continue
          }
          const extracted = await extractOfficeImages(file.realPath, {
            outputDir: sourceOutputDir,
            outputRelDir: sourceOutputRelDir,
            sourceId: `learning-${sourceIndex + 1}`,
            maxImages: limit - candidates.length,
          })
          assertActive()
          for (const asset of extracted.assets || []) {
            if (candidates.length >= limit) break
            await addCandidate(path.join(sourceOutputDir, path.basename(asset.path)), source, {
              sourceIndex: sourceIndex + 1, name: asset.name, page: asset.page,
            })
          }
          if (extracted.errors?.length) errors.push({ source: source.name, message: '部分 Office 图片未能导出' })
        } else if (TEXT.has(extension)) {
          const markdown = (await fs.readFile(file.realPath, 'utf8')).slice(0, 2 * 1024 * 1024)
          const references = []
          for (const match of markdown.matchAll(/!\[([^\]]*)\]\(([^)]+)\)|<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) {
            references.push({ alt: match[1] || '', ref: match[2] || match[3] || '' })
            if (references.length >= limit) break
          }
          for (const reference of references) {
            if (candidates.length >= limit) break
            let ref = reference.ref.trim().split(/[?#]/, 1)[0]
            try { ref = decodeURIComponent(ref) } catch {}
            if (!ref || /^[a-z][a-z0-9+.-]*:/i.test(ref) || path.isAbsolute(ref) || ref.startsWith('/')) continue
            const candidatePath = path.resolve(path.dirname(file.realPath), ref)
            let realPath
            try { realPath = await fs.realpath(candidatePath) } catch { continue }
            const realDocsRoot = await fs.realpath(docsRoot).catch(() => docsRoot)
            if (!isWithin(realDocsRoot, realPath)) continue
            await addCandidate(realPath, source, { sourceIndex: sourceIndex + 1, name: path.basename(realPath), alt: reference.alt })
          }
        }
      } catch {
        assertActive()
        errors.push({ source: source.name, message: '未能提取该资料中的图片' })
      }
    }
    return { candidates, errors }
  }

  _pdfReader(assertActive) {
    return this.pdf || new PdfReadService({
      workDirService: assertActive ? guardService(this.workDir, assertActive) : this.workDir,
      dbService: assertActive ? guardService(this.db, assertActive) : this.db,
    })
  }

  async _pdfPage(pdf, file, startPage, { scoped = false } = {}) {
    const args = { inputPath: file.realPath, virtualPath: file.virtualPath, startPage, maxPages: 1, maxChars: 80000 }
    const text = await pdf.read({ ...args, mode: 'text', ...(scoped ? { skipOverview: true } : {}) })
    if (!scoped || (text.success && usefulPdfBody(pdfBody(text.content)))) return text
    const layout = await pdf.read({ ...args, mode: 'layout', exactPages: true, pageCount: text.pageCount })
    if (layout.success && usefulPdfBody(pdfBody(layout.content))) {
      const next = startPage < text.pageCount ? { startPage: startPage + 1 } : null
      return { ...layout, pageCount: text.pageCount, fromOcr: true, next }
    }
    if (text.success && startPage <= text.pageCount) return { success: false, code: 'PDF_NEEDS_OCR' }
    return text
  }

  async _pdfOcr(pdf, file, stamp, pages) {
    const key = JSON.stringify([file.realPath, stamp, pages])
    const pending = this.chapterOcrRuns.get(key)
    if (pending) return pending
    const run = pdf.read({
      inputPath: file.realPath, virtualPath: file.virtualPath, mode: 'ocr', pages,
      explicitPageSelection: true, rangeOnly: true, confirmFull: true,
      sourceInfo: { origin: 'learning_space_chapters' },
    }).then(result => {
      if (!result.success || result.status === 'needs_confirmation') throw new Error(result.message || 'OCR 未完成，请检查文档解析设置')
    })
    this.chapterOcrRuns.set(key, run)
    try { await run } finally { this.chapterOcrRuns.delete(key) }
  }

  async chapterInfo(source, request = {}, assertActive = () => {}) {
    if (!['document', 'local_document'].includes(source?.type)) throw new Error('请选择 PDF 或 Word 文档')
    const [ref] = this.normalize([sourceRef(source)])
    const file = await this._documentFile(ref)
    const format = chapterFormat(file.realPath)
    if (!format) throw new Error('按章节学习支持 PDF 和 Word（.docx）')
    const original = await fs.stat(file.realPath)
    const stamp = fileStamp(original)
    const checkFile = async () => {
      assertActive()
      if (fileStamp(await fs.stat(file.realPath)) !== stamp) throw new Error('资料内容已变更，请重新读取目录')
      assertActive()
    }
    await checkFile()
    const pdf = format === 'pdf' ? this._pdfReader(assertActive) : null
    let outline = this.chapterOutlines.get(stamp)
    if (!outline) {
      if (format === 'docx') {
        outline = await readWordChapters(this.officeReader, file.realPath)
      } else {
        const result = await pdf.read({ inputPath: file.realPath, virtualPath: file.virtualPath, mode: 'outline' })
        if (!result.success || !Number.isSafeInteger(result.pageCount) || result.pageCount < 1) throw new Error('无法读取 PDF 目录，请检查文件和 PDF 解析环境')
        const total = result.pageCount
        const entries = (result.outline || []).map(([level, title, start]) => ({ level, title: title.trim(), start }))
        outline = { total, chapters: chapterLevel(entries, total) }
      }
      await checkFile()
      if (this.chapterOutlines.size >= 32) this.chapterOutlines.delete(this.chapterOutlines.keys().next().value)
      this.chapterOutlines.set(stamp, outline)
    }
    const info = { ...outline, format, stamp }
    if (format === 'docx') {
      if (request.previewStart !== undefined) {
        const start = request.previewStart
        if (!Number.isSafeInteger(start) || start < 1 || start > outline.total) throw new Error('请输入有效的正文位置')
        const result = await readOfficeData(this.officeReader, file.realPath, 'text', ['--start', String(start), '--end', String(start + 5), '--max-lines', '6'])
        info.preview = (result.elements || []).map((element, index) => ({ position: start + index, text: String(element.text || '').slice(0, 240) }))
      }
      await checkFile()
      return info
    }

    const { total } = info
    if (request.directory) {
      const { start, end } = request.directory
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start || end > total
        || end - start >= maxDirectoryPages) throw new Error('请检查目录页码，每次最多读取 ' + maxDirectoryPages + ' 页')
      const pages = Array.from({ length: end - start + 1 }, (_, index) => start + index)
      const { texts, missing } = await this._readChapterPdfPages(pdf, file, stamp, pages, request.ocr === true, checkFile)
      info.directory = { entries: parseDirectoryEntries(texts.join('\n')), missingPages: missing }
    } else if (request.ocrScope) {
      const scope = normalizeChapterScope(request.ocrScope)
      this._checkChapterScope(scope, info)
      const pages = [...new Set(scope.ranges.flatMap(range => chapterSamplePositions(range, 'pdf')))]
      const { missing } = await this._readChapterPdfPages(pdf, file, stamp, pages, true, checkFile)
      info.ocr = { pages: pages.length, missingPages: missing }
    }
    await checkFile()
    return info
  }

  async _readChapterPdfPages(pdf, file, stamp, pages, recognize, checkFile) {
    const texts = new Map(), missing = []
    for (const page of pages) {
      await checkFile()
      const result = await this._pdfPage(pdf, file, page, { scoped: true })
      if (result.success && usefulPdfBody(pdfBody(result.content))) texts.set(page, pdfBody(result.content))
      else missing.push(page)
    }
    if (recognize && missing.length) {
      for (let index = 0; index < missing.length; index += PDF_MAX_PAGES) {
        await checkFile()
        await this._pdfOcr(pdf, file, stamp, missing.slice(index, index + PDF_MAX_PAGES))
      }
      return this._readChapterPdfPages(pdf, file, stamp, pages, false, checkFile)
    }
    return { texts: pages.map(page => texts.get(page) || ''), missing }
  }

  _checkChapterScope(scope, { format, stamp, total }) {
    if (scope.format !== format || scope.stamp !== stamp) throw new Error('资料内容已变更，请重新选择学习范围')
    if (scope.ranges.at(-1).end > total || scope.directory?.end > total
      || (scope.mode === 'all' && (scope.ranges[0].start !== 1 || scope.ranges.at(-1).end !== total))) {
      throw new Error('所选范围超出资料内容，请重新选择')
    }
  }

  async readBound(sources, request, assertActive) {
    assertActive()
    const guard = target => guardService(target, assertActive)
    const scoped = new LearningSourceService({ dbService: guard(this.db), workDirService: guard(this.workDir), wikiService: guard(this.wiki), noteFileService: guard(this.notes), knowledgeSourceService: guard(this.kb), mediaModule: this.media ? { query: guard(this.media.query) } : null, pdfService: this.pdf, officeReader: this.officeReader })
    scoped.readStates = this.readStates
    try {
      const result = await scoped.read(sources, request)
      assertActive()
      return result
    } catch (error) {
      assertActive()
      // Filesystem diagnostics contain absolute paths; expose a bounded domain
      // error to the renderer/model instead of leaking local workspace details.
      if (error?.code || /VFS|workspace|Path outside/i.test(error.message)) throw new Error('资料不可读取或已失效，请刷新解析状态')
      throw error
    }
  }

  async _fileStatus(input, fallback = 'ready') {
    try {
      const file = this._file(input), stat = await fs.stat(file.realPath)
      const key = `${file.realPath}:${stat.size}:${stat.mtimeMs}`
      if (this.readStates.has(key)) return this.readStates.get(key)
      if (/\.pdf$/i.test(file.realPath)) {
        const record = this.db.findPdfDocumentByPathHash?.(crypto.createHash('sha256').update(file.realPath).digest('hex'))
        if (record && Number(record.file_size) === stat.size && Math.abs(Number(record.mtime_ms) - stat.mtimeMs) < 1) {
          const runs = this.db.listPdfParseRuns?.(record.id) || []
          const active = runs.find(run => run.mode !== 'chapter_ocr' && ['queued', 'running'].includes(run.status))
          if (active) return { status: active.status === 'queued' ? 'queued' : 'processing', progress: active.progress }
          return { status: record.pdf_text_mode === 'scanned' ? 'needs_ocr' : record.status === 'failed' ? 'failed' : record.status === 'ready' ? 'ready' : 'untested' }
        }
        return { status: 'untested' }
      }
      return { status: fallback }
    } catch { return { status: 'unavailable' } }
  }

  async importDocuments(filePaths, assertActive) {
    const descriptors = await this.catalog._descriptors()
    assertActive()
    const registered = new Map(descriptors
      .filter(item => item.ref.type === 'document' && item.internal?.filePath)
      .map(item => [path.resolve(item.internal.filePath), item]))
    const documents = [], errors = []
    for (const input of new Set(filePaths)) {
      const name = path.basename(input)
      try {
        assertActive()
        if (!readable(name)) throw new Error('不支持此文档格式')
        const original = await fs.realpath(input)
        const stat = await fs.stat(original)
        assertActive()
        if (!stat.isFile()) throw new Error('请选择文档文件')

        let file
        try { file = this._file(original) } catch { /* The dialog can also select files outside Docs. */ }
        if (!file || !readable(file.realPath) || file.virtualPath.split('/').some(part => part.startsWith('.'))) {
          file = await this._copyImportedDocument(original, name, assertActive)
        }
        const existing = registered.get(file.realPath)
        const ref = existing?.ref || { type: 'local_document', path: file.virtualPath.slice('/docs/'.length) }
        const displayName = existing?.title || path.basename(file.realPath)
        const { status } = await this._fileStatus(file.realPath, OFFICE.has(path.extname(file.realPath).toLowerCase()) ? 'untested' : 'ready')
        assertActive()
        documents.push({ ...sourceRef(ref), name: displayName, value: sourceKey(ref), label: '文档 · ' + displayName, status, chapterFormat: chapterFormat(file.realPath) })
      } catch (error) {
        assertActive()
        errors.push({ name, message: error.code ? '文件暂时无法读取或导入' : error.message })
      }
    }
    return { documents, errors }
  }

  async _copyImportedDocument(input, name, assertActive) {
    const folder = '/docs/学习资料'
    const directory = this._file(folder)
    const ext = path.extname(name)
    const base = path.basename(name, ext).replace(/[<>:"\\|?*\x00-\x1f]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 125) || '资料'
    await fs.mkdir(directory.realPath, { recursive: true })
    for (let count = 1; count <= 100; count++) {
      assertActive()
      const target = this._file(`${folder}/${base}${count === 1 ? '' : ` (${count})`}${ext}`)
      try {
        await fs.copyFile(input, target.realPath, constants.COPYFILE_EXCL)
        assertActive()
        return target
      } catch (error) {
        if (error.code !== 'EEXIST') throw error
      }
    }
    throw new Error('同名文档过多，请改名后重新导入')
  }

  async list() {
    const options = []
    const documentPaths = new Set()
    const add = (ref, name, category, status = 'ready', extra = {}) => options.push({ ...sourceRef(ref), name, label: `${category} · ${name}`, value: sourceKey(ref), status, ...extra })
    // NoteFileService.listNotes hydrates every body and may create note files.
    // A picker refresh only needs database metadata, never those side effects.
    for (const note of this.db.listNotes?.('') || []) add({ type: 'note', id: note.id }, note.title, '笔记')
    for (const item of await this.catalog._descriptors()) {
      const ref = item.ref
      // Files are validated even when a database record claims they are ready.
      let status = item.status
      const fileStatus = item.internal?.filePath ? await this._fileStatus(item.internal.filePath, status) : {}
      if (item.internal?.filePath && ['document', 'web'].includes(item.internal.kind)) documentPaths.add(path.resolve(item.internal.filePath).toLowerCase())
      status = fileStatus.status || status
      add(ref, item.title, ({ document: '文档', pdf: 'PDF', audio: '音频', video: '视频', wiki_page: 'Wiki', web: '网页' })[item.sourceType] || '媒体', status, { progress: fileStatus.progress ?? item.progress, container: item.container?.name || '', chapterFormat: ref.type === 'document' ? chapterFormat(item.internal?.filePath) : undefined })
    }
    // The Docs page is filesystem-backed, including imported PDF/Office files.
    const walk = async (directory, prefix = '') => {
      let entries
      try { this._file(`${directory}/.learning-probe`); entries = await fs.readdir(directory, { withFileTypes: true }) } catch { return }
      for (const entry of entries) {
        if (entry.isSymbolicLink() || entry.name.startsWith('.')) continue
        const relative = `${prefix}${entry.name}`
        const full = path.join(directory, entry.name)
        if (entry.isDirectory()) { await walk(full, `${relative}/`); continue }
        if (!entry.isFile() || !readable(entry.name)) continue
        if (documentPaths.has(path.resolve(full).toLowerCase())) continue
        const state = await this._fileStatus(full, OFFICE.has(path.extname(entry.name).toLowerCase()) ? 'untested' : 'ready')
        add({ type: 'local_document', path: relative }, relative, '本地文档', state.status, { progress: state.progress, chapterFormat: chapterFormat(full) })
      }
    }
    const docs = this.workDir?.getDocsPath?.()
    if (docs) await walk(docs)
    for (const space of this.db.listSpaces?.() || []) add({ type: 'space', id: space.id }, space.name, '本地知识库', 'search')
    // No network request is made just to open the picker.
    for (const source of this.kb?.listSources?.() || []) add({ type: 'knowledge_source', id: source.id }, source.name, '知识源', !source.enabled ? 'unavailable' : (source.lastStatus || source.last_status) === 'error' ? 'failed' : (source.lastStatus || source.last_status) === 'connected' ? 'search' : 'untested')
    return options
  }

  async listKnowledgeBases(sourceId) {
    if (!this.kb?.listSources?.().some(source => source.id === sourceId && source.enabled)) throw new Error('知识源不可用')
    const result = await this.kb.listKnowledgeBases(sourceId)
    if (!result?.success) throw new Error('无法获取知识库列表，请检查知识源配置')
    return (result.list || []).slice(0, 1000).map(item => ({ id: String(item.id).slice(0, 160), name: String(item.name || item.id).slice(0, 400) }))
  }

  normalize(sources) {
    if (!Array.isArray(sources) || sources.length > 30) throw new Error('关联资料最多 30 项')
    const refs = sources.map(source => {
      if (!source || !['note', 'document', 'local_document', 'wiki_page', 'media', 'space', 'knowledge_source'].includes(source.type)) throw new Error('不支持的关联资料类型')
      const ref = sourceRef(source)
      if (ref.kbId && (ref.type !== 'knowledge_source' || typeof ref.kbId !== 'string' || ref.kbId.length > 160 || !/^[\w.-]+$/.test(ref.kbId))) throw new Error('知识库 ID 无效')
      if (ref.type === 'local_document') {
        if (typeof ref.path !== 'string' || ref.path.includes('\\') || ref.path.startsWith('/') || ref.path.includes(':') || ref.path.split('/').some(part => !part || part === '..' || part === '.')) throw new Error('本地资料路径无效')
        this._file(`/docs/${ref.path}`)
      } else if (ref.type === 'wiki_page') {
        if (!ref.wikiId || !ref.path || ref.path.startsWith('/') || ref.path.includes('\\') || ref.path.split('/').includes('..')) throw new Error('关联 Wiki 页面无效')
      } else if (typeof ref.id !== 'string' || !ref.id || ref.id.length > 160) throw new Error('关联资料 ID 无效')
      if (ref.learningScope != null) {
        if (!['document', 'local_document'].includes(ref.type)) throw new Error('只有 PDF 和 Word 支持章节范围')
        ref.learningScope = normalizeChapterScope(ref.learningScope)
      }
      if (ref.name.length > 400) ref.name = ref.name.slice(0, 400)
      return ref
    })
    return [...new Map(refs.map(ref => [sourceKey(ref), ref])).values()]
  }

  async statuses(sources) {
    const options = await this.list()
    const known = new Map(options.map(item => [item.value, item]))
    return sources.map(source => {
      const item = known.get(sourceKey(source)) || (source.type === 'knowledge_source' && source.kbId ? known.get(`knowledge_source:${source.id}`) : null)
      return item ? { ...item, ...sourceRef(source), value: sourceKey(source) } : { ...sourceRef(source), value: sourceKey(source), label: source.name || sourceKey(source), status: 'missing' }
    })
  }

  // Preparation reads local metadata and cached outlines only: no OCR, source
  // body extraction, remote search or parsing job is started here.
  async preparationMetadata(sources, assertActive = () => {}) {
    const output = []
    for (const source of this.normalize(sources)) {
      assertActive()
      let stamp, format, chapters = []
      if (['document', 'local_document'].includes(source.type)) {
        const file = await this._documentFile(source)
        stamp = fileStamp(await fs.stat(file.realPath))
        format = chapterFormat(file.realPath)
        if (source.learningScope && source.learningScope.stamp !== stamp) throw new Error('资料内容已变更，请重新选择学习范围。')
        const info = this.chapterOutlines.get(stamp)
        const authorized = source.learningScope?.ranges
        chapters = (info?.chapters || authorized || []).filter(chapter => !authorized || authorized.some(range => chapter.start >= range.start && chapter.end <= range.end))
          .map(chapter => ({ id: String(chapter.start), title: chapter.title, start: chapter.start, end: chapter.end }))
      } else if (source.type === 'note') {
        const note = this.db.getNote?.(source.id)
        if (!note) throw new Error('笔记已失效，请重新选择资料。')
        let fileVersion = ''
        if (note.file_path) fileVersion = fileStamp(await fs.stat(note.file_path))
        stamp = crypto.createHash('sha256').update(JSON.stringify([note, fileVersion])).digest('hex')
      } else if (source.type === 'space') {
        const space = this.db.listSpaces?.().find(item => item.id === source.id)
        if (!space) throw new Error('知识库已失效，请重新选择资料。')
        const docs = this.db.listDocs(source.id)
        const versions = []
        for (const doc of docs) versions.push([doc.id, doc.updated_at, doc.file_path ? fileStamp(await fs.stat(this._file(doc.file_path).realPath)) : doc.content])
        stamp = crypto.createHash('sha256').update(JSON.stringify([space, versions])).digest('hex')
      } else if (source.type === 'knowledge_source') {
        const configured = this.kb?.listSources?.().find(item => item.id === source.id && item.enabled)
        if (!configured) throw new Error('知识源已失效，请重新选择资料。')
        stamp = crypto.createHash('sha256').update(JSON.stringify(configured)).digest('hex')
      } else {
        const descriptor = await this.catalog.resolve(source)
        if (!descriptor) throw new Error('资料已失效，请重新选择。')
        if (source.type === 'media' && !descriptor.capabilities?.includes('transcript')) throw new Error('音视频尚无可读转写，请先在媒体模块完成解析，或取消本次选择。')
        stamp = crypto.createHash('sha256').update(JSON.stringify(descriptor, (_key, value) => value instanceof Map ? [...value] : value)).digest('hex')
      }
      assertActive()
      output.push({ sourceKey: sourceKey(source), name: source.name, type: source.type, stamp, ...(format ? { format } : {}), chapters })
    }
    return output
  }

  async validate(sources, previous = [], assertActive = () => {}) {
    const normalized = this.normalize(sources)
    if (!normalized.length) return normalized
    const existing = new Map(previous.map(source => [sourceKey(source), source]))
    const statuses = await this.statuses(normalized)
    assertActive()
    if (statuses.some(item => item.status === 'missing' && !existing.has(item.value))) throw new Error('关联资料不存在，请刷新后重试')
    for (const ref of normalized) {
      if (!ref.learningScope || JSON.stringify(ref.learningScope) === JSON.stringify(existing.get(sourceKey(ref))?.learningScope)) continue
      const { learningScope, ...documentRef } = ref
      this._checkChapterScope(learningScope, await this.chapterInfo(documentRef, {}, assertActive))
    }
    return normalized
  }

  async read(sources, request = {}) {
    const source = sources.find(item => sourceKey(item) === request.sourceKey)
    if (!source) throw new Error('资料未关联到当前学习目标')
    const maxChars = number(request.maxChars, 6000, 12000)
    const offset = Math.max(0, Math.trunc(Number(request.offset) || 0))
    const cite = (content, locator = {}, extra = {}) => ({ content, locator, citation: { label: source.name || sourceKey(source), href: `reviva-source://read?${new URLSearchParams({ key: sourceKey(source), ...Object.fromEntries(Object.entries(locator).map(([key, value]) => [key, String(value)])) })}` }, ...extra })
    if (source.type === 'knowledge_source') {
      if (!request.query?.trim()) throw new Error('知识库检索需要关键词')
      const result = await this.kb?.search?.(source.id, { query: String(request.query).slice(0, 500), top_k: 5, ...(source.kbId ? { kbId: source.kbId } : {}) })
      if (result?.status !== 'ok') throw new Error('知识源检索失败，请检查连接或配置')
      let remaining = maxChars
      const chunks = (result.result || []).slice(0, 5).map((item, index) => {
        const content = String(item.content || item.text || '').slice(0, remaining)
        remaining -= content.length
        return cite(content, { query: request.query, result: index + 1 }, { title: String(item.title || item.name || '').slice(0, 300) })
      }).filter(item => item.content)
      return { chunks }
    }
    if (source.type === 'space') {
      const documents = this.db.listDocs(source.id)
      if (request.documentId && !documents.some(doc => doc.id === request.documentId)) throw new Error('文档不属于当前知识库')
      const catalog = documents.slice(offset, offset + 50).map(doc => ({ documentId: doc.id, title: doc.name, status: doc.status }))
      if (!request.query?.trim() && !request.documentId) return { chunks: [], documents: catalog, next: offset + 50 < documents.length ? { offset: offset + 50 } : null, guidance: '使用 documentId 选择库内文档，再按该文档的页/行/字符位置读取；也可提供 query 检索。' }
      const docs = documents.filter(doc => !request.documentId || doc.id === request.documentId)
      const chunks = []
      for (const doc of docs) {
        if (chunks.reduce((size, chunk) => size + chunk.content.length, 0) >= maxChars) break
        try {
          const result = await this.read([{ type: 'document', id: doc.id, name: doc.name }], { ...request, sourceKey: `doc:${doc.id}`, maxChars: Math.max(1, maxChars - chunks.reduce((size, chunk) => size + chunk.content.length, 0)) })
          const located = result.chunks.map(chunk => ({ ...chunk, title: doc.name, locator: { documentId: doc.id, ...chunk.locator }, citation: { ...cite('', { documentId: doc.id, ...chunk.locator }).citation, label: `${source.name || sourceKey(source)} / ${doc.name}` } }))
          if (request.documentId) return { ...result, chunks: located, next: result.next ? { documentId: doc.id, ...result.next } : null }
          for (const chunk of located) if (chunk.content.toLocaleLowerCase().includes(String(request.query).toLocaleLowerCase())) chunks.push(chunk)
        } catch (error) {
          if (request.documentId) throw error
          // Individual unavailable documents do not become invented evidence.
        }
      }
      return { chunks, documents: catalog, coverage: '仅检索当前可读取的文本及 PDF/Office 首段，不是全文索引。可按 documentId、startPage/start/offset 继续指定文档读取。' }
    }
    if (source.type === 'media') {
      const result = await this.media?.query?.query({ mediaId: source.id, mode: request.query ? 'search' : 'transcript', query: request.query, cursor: request.cursor, startMs: request.startMs, endMs: request.endMs, maxChars, limit: 20 }, { allowedMediaIds: [source.id] })
      if (!result?.success) throw new Error('媒体尚无可读取的解析结果')
      const page = { ...Object.fromEntries(['query', 'cursor', 'startMs', 'endMs'].filter(key => request[key] != null && request[key] !== '').map(key => [key, request[key]])), maxChars }
      return { chunks: (result.results || result.segments || []).map(segment => {
        // Cursors are relative to the original range/search, not to an individual
        // returned segment. Plain transcripts also have no time-based locator.
        const locator = request.query || request.cursor || segment.startMs == null
          ? { ...page, ...(segment.startMs == null ? {} : { segmentStartMs: segment.startMs, segmentEndMs: segment.endMs }) }
          : { startMs: segment.startMs, ...(segment.endMs == null ? {} : { endMs: segment.endMs }), maxChars }
        return cite(segment.text, locator)
      }), nextCursor: result.nextCursor, runId: result.runId, warnings: result.warnings }
    }
    let content = '', file
    if (source.type === 'note') {
      const note = await (this.notes?.getNote?.(source.id) || this.db.getNote?.(source.id))
      if (!note) throw new Error('笔记不存在')
      content = String(note.content || '')
    } else if (source.type === 'wiki_page') {
      const page = await this.wiki?.readPage?.(source.wikiId, source.path)
      if (!page?.success) throw new Error('Wiki 页面不可读取')
      content = String(page.data?.content || '')
    } else {
      file = await this._documentFile(source)
      const ext = path.extname(file.realPath).toLowerCase()
      const scope = source.learningScope
      if (scope && (scope.format !== chapterFormat(file.realPath) || scope.stamp !== fileStamp(await fs.stat(file.realPath)))) {
        throw new Error('资料内容已变更，请在目标设置中重新选择学习范围')
      }
      const positionFor = (requested, ordinaryLimit) => {
        const position = number(requested, scope?.ranges[0].start || 1, scope ? Number.MAX_SAFE_INTEGER : ordinaryLimit)
        if (!scope) return { position }
        const index = scope.ranges.findIndex(range => position >= range.start && position <= range.end)
        if (index < 0) throw new Error('请求的位置超出所选学习范围')
        return { position, end: scope.ranges[index].end, nextRange: scope.ranges[index + 1]?.start }
      }
      if (ext === '.pdf') {
        const { position: startPage, end, nextRange } = positionFor(request.startPage, 1000000)
        const result = await this._pdfPage(this._pdfReader(), file, startPage, { scoped: !!scope })
        const stat = await fs.stat(file.realPath)
        if (scope && fileStamp(stat) !== scope.stamp) throw new Error('资料内容已变更，请重新选择学习范围')
        const needsOcr = /OCR/.test(result?.code || '')
        if (!scope) {
          this.readStates.set(`${file.realPath}:${stat.size}:${stat.mtimeMs}`, { status: result?.success ? 'ready' : needsOcr ? 'needs_ocr' : 'failed' })
        }
        if (!result?.success) {
          if (needsOcr) throw new Error(scope ? '此页需要 OCR，可在学习范围或文档中识别' : '此 PDF 需要先在文档中完成 OCR')
          throw new Error('PDF 解析不可用，请检查文档解析状态')
        }
        const raw = String(result.content || '')
        const content = raw.slice(offset, offset + maxChars)
        const nextPage = scope ? (startPage < end ? startPage + 1 : nextRange) : result.next?.startPage
        return {
          chunks: content ? [cite(content, { startPage, offset })] : [],
          next: offset + maxChars < raw.length ? { startPage, offset: offset + maxChars } : nextPage ? { startPage: nextPage, offset: 0 } : null,
          coverage: `本次仅读取第 ${startPage} 页的${result.fromOcr ? ' OCR' : ''}片段${result.truncated ? '，该页覆盖不完整' : ''}`,
        }
      }
      if (OFFICE.has(ext)) {
        const { position: start, end, nextRange } = positionFor(request.start, 10000000)
        const last = Math.min(start + 79, end ?? Number.MAX_SAFE_INTEGER)
        const stat = await fs.stat(file.realPath)
        const stateKey = `${file.realPath}:${stat.size}:${stat.mtimeMs}`
        if (!scope) this.readStates.set(stateKey, { status: 'failed' })
        const data = await readOfficeData(this.officeReader, file.realPath, 'text', ['--start', String(start), '--end', String(last), '--max-lines', String(last - start + 1)])
        if (scope && fileStamp(await fs.stat(file.realPath)) !== scope.stamp) throw new Error('资料内容已变更，请重新选择学习范围')
        const { content: raw, total } = officeTextWindow(data)
        if (!scope) this.readStates.set(stateKey, { status: 'ready' })
        const moreInDocument = Number.isFinite(total) ? last < total : !!raw
        const nextStart = scope ? (last < end && moreInDocument ? last + 1 : nextRange) : moreInDocument ? last + 1 : null
        const content = raw.slice(offset, offset + maxChars)
        return { chunks: content ? [cite(content, { start, offset })] : [], next: offset + maxChars < raw.length ? { start, offset: offset + maxChars } : nextStart ? { start: nextStart, offset: 0 } : null, coverage: '仅读取当前 Office 范围，按 next 继续。空范围不证明稀疏工作表后续无数据，可指定 start 读取。' }
      }
      if (!TEXT.has(ext)) throw new Error('不支持该文档格式')
      const stat = await fs.stat(file.realPath)
      if (stat.size > 16 * 1024 * 1024) throw new Error('文本资料过大，请拆分后关联')
      content = await fs.readFile(file.realPath, 'utf8')
    }
    if (request.query) {
      const index = content.toLocaleLowerCase().indexOf(String(request.query).toLocaleLowerCase(), offset)
      if (index < 0) return { chunks: [], coverage: '未找到关键词，可换词或分段读取' }
      const from = Math.max(0, index - 200)
      return { chunks: [cite(content.slice(from, from + maxChars), { offset: from })] }
    }
    return { chunks: content.slice(offset, offset + maxChars) ? [cite(content.slice(offset, offset + maxChars), { offset })] : [], next: offset + maxChars < content.length ? { offset: offset + maxChars } : null }
  }
}
