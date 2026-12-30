// electron/NoteFileService.js — keeps note bodies as Markdown files in {workspace}/notes
import path from 'node:path'
import fs from 'node:fs'
import { randomUUID } from 'node:crypto'

const DEFAULT_NOTE_TITLE = '新笔记'
// Learning space creates a workspace-bound service per action. Serialize its
// writes with the note center so a rename cannot race a body update.
const pendingUpdates = new Map()

function toPosixPath(filePath) {
  return filePath.replace(/\\/g, '/')
}

const MAX_NAME_LENGTH = 80

function fitName(name, suffix = '') {
  const prefix = name.slice(0, MAX_NAME_LENGTH - suffix.length).replace(/[\uD800-\uDBFF]$/, '').replace(/[. ]+$/, '')
  return prefix + suffix
}

function sanitizePathSegment(name, fallback = DEFAULT_NOTE_TITLE) {
  const clean = String(name || fallback)
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim()
  return fitName(clean) || fallback
}

function isSamePath(a, b) {
  return path.relative(path.resolve(a), path.resolve(b)) === ''
}

function noteServiceError(code, message, details = {}) {
  const error = new Error(message)
  error.code = code
  error.details = details
  return error
}

async function writeExclusive(target, content) {
  const handle = await fs.promises.open(target, 'wx')
  try {
    try {
      await handle.writeFile(content ?? '', 'utf8')
    } finally {
      await handle.close()
    }
  } catch (error) {
    await fs.promises.rm(target, { force: true })
    throw error
  }
}

export class NoteFileService {
  constructor(dbService, workDirService) {
    this._db = dbService
    this._workDir = workDirService
  }

  getRootPath() {
    return this._workDir?.getRootPath?.() || ''
  }

  getNotesPath() {
    return this._workDir?.getNotesPath?.() || (this.getRootPath() ? path.join(this.getRootPath(), 'notes') : '')
  }

  hasWorkspace() {
    return !!this.getRootPath()
  }

  async ensureNotesDir() {
    const notesPath = this.getNotesPath()
    if (!notesPath) return ''
    await fs.promises.mkdir(notesPath, { recursive: true })
    return notesPath
  }

  resolveNotePath(filePath) {
    if (!this.hasWorkspace() || !filePath) return ''
    const absolutePath = path.isAbsolute(filePath) ? filePath : path.join(this.getRootPath(), filePath)
    return this._workDir.resolveAndValidate(absolutePath, 'notes')
  }

  relativeToWorkspace(absolutePath) {
    return toPosixPath(path.relative(this.getRootPath(), absolutePath))
  }

  getFolderChain(folderId) {
    const chain = []
    const visited = new Set()
    let currentId = folderId || ''

    while (currentId && !visited.has(currentId)) {
      visited.add(currentId)
      const folder = this._db.getNoteFolder(currentId)
      if (!folder) break
      chain.unshift(folder)
      currentId = folder.parent_id || ''
    }

    return chain
  }

  getFolderRelativeDir(folderId) {
    const segments = this.getFolderChain(folderId).map(folder => sanitizePathSegment(folder.name, '未命名文件夹'))
    return toPosixPath(path.join('notes', ...segments))
  }

  normalizeFolderPath(folderPath = '') {
    const raw = String(folderPath || '').trim()
    if (!raw) return []
    const normalized = raw.replace(/\\/g, '/')
    if (normalized.startsWith('/') || /^[a-zA-Z]:\//.test(normalized) || normalized.startsWith('//')) {
      throw noteServiceError('INVALID_FOLDER_PATH', '笔记目录必须是相对 notes 根目录的路径。', { folderPath: raw })
    }

    const segments = normalized.split('/').filter(Boolean).map(segment => segment.trim())
    if (!segments.length || segments.some(segment => (
      !segment
      || segment === '.'
      || segment === '..'
      || /[\x00-\x1F<>:"|?*]/.test(segment)
      || /[. ]$/.test(segment)
      || segment.length > 80
    ))) {
      throw noteServiceError('INVALID_FOLDER_PATH', '笔记目录包含无效路径段。', { folderPath: raw })
    }
    return segments
  }

  getFolderDescriptor(folderId = '') {
    if (!folderId) return { id: '', parent_id: '', name: '', path: '', chain: [] }
    const folder = this._db.getNoteFolder(folderId)
    if (!folder) throw noteServiceError('NOT_FOUND', `笔记目录不存在：${folderId}`, { folderId })
    const chain = this.getFolderChain(folderId)
    if (!chain.length || chain[chain.length - 1]?.id !== folderId) {
      throw noteServiceError('NOT_FOUND', `笔记目录链不完整：${folderId}`, { folderId })
    }
    let currentPath = ''
    const chainResult = chain.map(item => {
      currentPath = currentPath ? `${currentPath}/${item.name}` : item.name
      return { id: item.id, parent_id: item.parent_id || '', name: item.name, path: currentPath }
    })
    return { ...folder, path: currentPath, chain: chainResult }
  }

  listDirectFolders(parentId = '') {
    return this._db.listNoteFolders().filter(folder => (folder.parent_id || '') === (parentId || ''))
  }

  listDirectNotes(folderId = '') {
    return this._db.listNotes().filter(note => (note.folder_id || '') === (folderId || ''))
  }

  findChildFolder(parentId, name) {
    const target = String(name || '').trim().toLocaleLowerCase()
    return this.listDirectFolders(parentId).find(folder => String(folder.name || '').trim().toLocaleLowerCase() === target) || null
  }

  async resolveFolderPath(folderPath = '', { createMissing = false } = {}) {
    const segments = this.normalizeFolderPath(folderPath)
    let parentId = ''
    let resolvedPath = ''

    for (const segment of segments) {
      let folder = this.findChildFolder(parentId, segment)
      if (!folder) {
        if (!createMissing) {
          throw noteServiceError('FOLDER_NOT_FOUND', `笔记目录不存在：${resolvedPath ? `${resolvedPath}/` : ''}${segment}`, {
            folderPath: String(folderPath || ''),
            missingSegment: segment,
            resolvedPath,
          })
        }
        folder = await this.createNoteFolder({ parent_id: parentId, name: segment })
      }
      parentId = folder.id
      resolvedPath = resolvedPath ? `${resolvedPath}/${folder.name}` : folder.name
    }

    return this.getFolderDescriptor(parentId)
  }

  async createFolderPath(folderPath) {
    const segments = this.normalizeFolderPath(folderPath)
    if (!segments.length) throw noteServiceError('INVALID_FOLDER_PATH', '不能创建 notes 根目录。', { folderPath })
    const name = segments.pop()
    const parent = await this.resolveFolderPath(segments.join('/'), { createMissing: true })
    return this.createChildFolder(parent.id, name)
  }

  async createChildFolder(parentId = '', name = '') {
    const parent = this.getFolderDescriptor(parentId)
    const segments = this.normalizeFolderPath(name)
    if (segments.length !== 1) {
      throw noteServiceError('INVALID_FOLDER_PATH', '子目录名称必须是单个有效路径段。', { parentId, name })
    }
    const folderName = segments[0]
    const existing = this.findChildFolder(parent.id, folderName)
    if (existing) {
      throw noteServiceError('DUPLICATE_FOLDER', `同一目录下已存在文件夹：${folderName}`, {
        parentId: parent.id,
        name: folderName,
        folderId: existing.id,
      })
    }
    const folder = await this.createNoteFolder({ parent_id: parent.id, name: folderName })
    return this.getFolderDescriptor(folder.id)
  }

  async listFolderContents(folderId = '') {
    const folder = this.getFolderDescriptor(folderId)
    const folders = this.listDirectFolders(folder.id).map(item => this.getFolderDescriptor(item.id))
    const notes = []
    for (const item of this.listDirectNotes(folder.id)) notes.push(await this.ensureNoteFile(item))
    return { folder, folders, notes }
  }

  assertSingleOwner(note) {
    if (!note?.file_path || !this.hasWorkspace()) return
    const target = this.resolveNotePath(note.file_path)
    const shared = this._db.listNotes().some(other => other.id !== note.id && other.file_path &&
      isSamePath(this.resolveNotePath(other.file_path), target))
    if (shared) throw noteServiceError('SHARED_NOTE_FILE', '多篇笔记共用此文件，请先核对备份或回收站中的原文。')
  }

  collectPhysicalNames(relativeDir, currentPath = '') {
    const absoluteDir = this.resolveNotePath(relativeDir)
    const currentAbsolutePath = currentPath ? this.resolveNotePath(currentPath) : ''
    const names = new Set()
    if (!absoluteDir || !fs.existsSync(absoluteDir)) return names

    for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
      if (!entry.isFile() || path.extname(entry.name).toLowerCase() !== '.md') continue
      const absolutePath = path.join(absoluteDir, entry.name)
      if (currentAbsolutePath && isSamePath(absolutePath, currentAbsolutePath)) continue
      names.add(path.parse(entry.name).name.toLowerCase())
    }
    return names
  }

  collectUsedNamesForNote(note) {
    const relativeDir = this.getFolderRelativeDir(note.folder_id || '')
    const absoluteDir = this.resolveNotePath(relativeDir)
    const usedNames = this.collectPhysicalNames(relativeDir, note.file_path || '')

    for (const sibling of this._db.listNotes()) {
      if (sibling.id === note.id) continue
      const siblingPath = sibling.file_path || ''
      if (siblingPath) {
        const dir = path.dirname(this.resolveNotePath(siblingPath))
        if (!isSamePath(dir, absoluteDir)) continue
      } else if ((sibling.folder_id || '') !== (note.folder_id || '')) continue

      const siblingBase = siblingPath
        ? path.basename(siblingPath, path.extname(siblingPath))
        : sanitizePathSegment(sibling.title, DEFAULT_NOTE_TITLE)
      usedNames.add(siblingBase.toLowerCase())
    }

    return { relativeDir, usedNames }
  }

  buildUniqueTitle(note, usedNames = this.collectUsedNamesForNote(note).usedNames) {
    const base = sanitizePathSegment(note.title)
    let candidate = base
    for (let index = 2; usedNames.has(candidate.toLowerCase()); index++) {
      candidate = fitName(base, ' (' + index + ')')
    }
    return candidate
  }

  // Keep the source until the new path and its database row are both durable.
  async saveNamedFile(note, persist, { requestedPath = '', sourcePath = '', copySource = false } = {}) {
    const { relativeDir, usedNames } = this.collectUsedNamesForNote(note)
    for (;;) {
      const title = this.buildUniqueTitle(note, usedNames)
      const filePath = requestedPath || toPosixPath(path.join(relativeDir, title + '.md'))
      const target = this.resolveNotePath(filePath)
      if (note.file_path && isSamePath(target, this.resolveNotePath(note.file_path))) {
        if (!copySource) await this.writeFileContent(note.file_path, note.content)
        return persist({ title, file_path: note.file_path })
      }
      await fs.promises.mkdir(path.dirname(target), { recursive: true })
      try {
        if (copySource) await fs.promises.copyFile(sourcePath, target, fs.constants.COPYFILE_EXCL)
        else await writeExclusive(target, note.content)
      } catch (error) {
        if (error.code !== 'EEXIST' || requestedPath) throw error
        usedNames.add(title.toLowerCase())
        continue
      }
      let saved
      try {
        saved = persist({ title, file_path: filePath })
        if (!saved) throw new Error('笔记索引写入失败')
      } catch (error) {
        await fs.promises.rm(target, { force: true })
        throw error
      }
      // A cleanup error must not make the caller retry an already committed insert.
      if (sourcePath) await fs.promises.rm(sourcePath, { force: true }).catch(error => {
        console.warn('[NoteFileService] Could not remove previous file', error.code)
      })
      return saved
    }
  }

  async createNoteFolder(data = {}) {
    if (this.hasWorkspace()) {
      await this.ensureNotesDir()
      const parentDir = this.getFolderRelativeDir(data.parent_id || '')
      const folderName = sanitizePathSegment(data.name, '未命名文件夹')
      const targetDir = this.resolveNotePath(toPosixPath(path.join(parentDir, folderName)))
      if (targetDir && fs.existsSync(targetDir)) {
        throw noteServiceError('DUPLICATE_FOLDER', `笔记目录已存在：${data.name || folderName}`, {
          parentId: data.parent_id || '',
          name: data.name || folderName,
        })
      }
    }

    const folder = this._db.createNoteFolder(data)
    if (this.hasWorkspace()) {
      await fs.promises.mkdir(this.resolveNotePath(this.getFolderRelativeDir(folder.id)), { recursive: true })
    }
    return folder
  }

  async updateNoteFolder(id, data = {}) {
    const previousDir = this.hasWorkspace() ? this.getFolderRelativeDir(id) : ''
    const folder = this._db.updateNoteFolder(id, data)

    if (this.hasWorkspace() && data.name !== undefined) {
      const nextDir = this.getFolderRelativeDir(id)
      const previousAbsoluteDir = this.resolveNotePath(previousDir)
      const nextAbsoluteDir = this.resolveNotePath(nextDir)

      if (previousAbsoluteDir && nextAbsoluteDir && fs.existsSync(previousAbsoluteDir) && !isSamePath(previousAbsoluteDir, nextAbsoluteDir)) {
        if (fs.existsSync(nextAbsoluteDir)) throw new Error(`Note folder already exists: ${nextAbsoluteDir}`)
        await fs.promises.mkdir(path.dirname(nextAbsoluteDir), { recursive: true })
        await fs.promises.rename(previousAbsoluteDir, nextAbsoluteDir)
        await this.rewriteDescendantNotePaths(previousDir, nextDir)
      } else if (nextAbsoluteDir) {
        await fs.promises.mkdir(nextAbsoluteDir, { recursive: true })
      }
    }

    return folder
  }

  async deleteNoteFolder(id) {
    const relativeDir = this.hasWorkspace() ? this.getFolderRelativeDir(id) : ''
    const result = this._db.deleteNoteFolder(id)
    if (relativeDir) {
      const absoluteDir = this.resolveNotePath(relativeDir)
      if (absoluteDir && fs.existsSync(absoluteDir)) await fs.promises.rm(absoluteDir, { recursive: true, force: true })
    }
    return result
  }

  collectDescendantFolderIds(folderId) {
    const ids = new Set([folderId])
    let changed = true
    while (changed) {
      changed = false
      for (const folder of this._db.listNoteFolders()) {
        if (ids.has(folder.parent_id) && !ids.has(folder.id)) {
          ids.add(folder.id)
          changed = true
        }
      }
    }
    return ids
  }

  async rewriteDescendantNotePaths(previousDir, nextDir) {
    const previousPrefix = `${toPosixPath(previousDir).replace(/\/$/, '')}/`
    const nextPrefix = `${toPosixPath(nextDir).replace(/\/$/, '')}/`

    for (const note of this._db.listNotes()) {
      const filePath = toPosixPath(note.file_path || '')
      if (filePath.startsWith(previousPrefix)) {
        this._db.updateNote(note.id, { file_path: nextPrefix + filePath.slice(previousPrefix.length) })
      }
    }
  }

  async readFileContent(filePath) {
    const absolutePath = this.resolveNotePath(filePath)
    if (!absolutePath) return ''
    return fs.promises.readFile(absolutePath, 'utf-8')
  }

  async writeFileContent(filePath, content) {
    const absolutePath = this.resolveNotePath(filePath)
    if (!absolutePath) return ''
    await fs.promises.mkdir(path.dirname(absolutePath), { recursive: true })
    await fs.promises.writeFile(absolutePath, content || '', 'utf-8')
    return absolutePath
  }

  async ensureNoteFile(note) {
    if (!note || !this.hasWorkspace()) return note
    await this.ensureNotesDir()

    let nextNote = { ...note }
    let filePath = nextNote.file_path || ''
    if (!filePath) {
      nextNote = await this.saveNamedFile(nextNote, fields =>
        this._db.updateNote(note.id, { ...fields, content: '' }))
      filePath = nextNote.file_path
    }

    const absolutePath = this.resolveNotePath(filePath)
    try {
      return { ...nextNote, file_path: filePath, content: await this.readFileContent(filePath) }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      if (!nextNote.content) return { ...nextNote, content: '', file_missing: true }
      // Older records may still have a recoverable body in SQLite.
      await fs.promises.mkdir(path.dirname(absolutePath), { recursive: true })
      await writeExclusive(absolutePath, nextNote.content).catch(error => {
        if (error.code !== 'EEXIST') throw error
      })
      return { ...nextNote, content: await this.readFileContent(filePath) }
    }
  }

  async listNotes(folderId) {
    const notes = this._db.listNotes(folderId)
    const result = []
    for (const note of notes) {
      result.push(await this.ensureNoteFile(note))
    }
    return result
  }

  async getNote(id) {
    return this.ensureNoteFile(this._db.getNote(id))
  }

  async createNote(data = {}) {
    if (!this.hasWorkspace()) return this._db.createNote(data)

    await this.ensureNotesDir()
    const draft = { ...data, id: data.id || 'nt_' + randomUUID(), file_path: '' }
    if (data.file_path) this.assertSingleOwner({ ...draft, file_path: data.file_path })
    const created = await this.saveNamedFile(draft, fields =>
      this._db.createNote({ ...draft, ...fields, content: '' }), { requestedPath: data.file_path })
    return this.ensureNoteFile(created)
  }

  async updateNote(id, data = {}, expectedContent) {
    const root = this.getRootPath()
    const key = JSON.stringify([root, id])
    const previous = pendingUpdates.get(key)
    const update = async () => {
      if (this.getRootPath() !== root) throw new Error('工作区已切换，请重新打开笔记。')
      return this._updateNote(id, data, expectedContent)
    }
    const pending = previous ? previous.then(update, update) : update()
    pendingUpdates.set(key, pending)
    try {
      return await pending
    } finally {
      if (pendingUpdates.get(key) === pending) pendingUpdates.delete(key)
    }
  }

  async _updateNote(id, data, expectedContent) {
    const existing = this._db.getNote(id)
    if (!existing) return null
    if (!this.hasWorkspace()) return this._db.updateNote(id, data)

    this.assertSingleOwner(existing)
    const note = await this.ensureNoteFile(existing)
    if (note.file_missing) throw noteServiceError('NOTE_FILE_MISSING', '笔记正文文件缺失，请先从备份恢复。')
    const changesContent = Object.prototype.hasOwnProperty.call(data, 'content')
    if (changesContent && expectedContent !== undefined && note.content !== expectedContent) {
      throw new Error('笔记正文已在其他位置修改，请保留当前输入并重新打开笔记。')
    }
    const dbData = { ...data, file_path: note.file_path }
    if (changesContent) dbData.content = ''
    if (data.title !== undefined || data.folder_id !== undefined) {
      const updated = await this.saveNamedFile({ ...note, ...data, id, file_path: note.file_path },
        fields => this._db.updateNote(id, { ...dbData, ...fields }),
        { sourcePath: this.resolveNotePath(note.file_path), copySource: !changesContent })
      return this.ensureNoteFile(updated)
    }
    if (changesContent) await this.writeFileContent(note.file_path, data.content)
    return this.ensureNoteFile(this._db.updateNote(id, dbData) || this._db.getNote(id))
  }

  async deleteNote(id, { deleteFile = true } = {}) {
    const note = this._db.getNote(id)
    if (deleteFile && note?.file_path && this.hasWorkspace()) {
      this.assertSingleOwner(note)
      const absolutePath = this.resolveNotePath(note.file_path)
      if (absolutePath && fs.existsSync(absolutePath)) await fs.promises.rm(absolutePath, { force: true })
    }
    return this._db.deleteNote(id)
  }

  async trashNote(id) {
    this.assertSingleOwner(this._db.getNote(id))
    const note = await this.getNote(id)
    if (!note) return { success: false, error: 'Note not found' }

    let originalPath = ''
    let trashPath = ''
    let size = (note.content || '').length

    if (this.hasWorkspace() && note.file_path) {
      originalPath = this.resolveNotePath(note.file_path)
      if (originalPath && fs.existsSync(originalPath)) {
        const trashDir = path.join(this.getRootPath(), '.reviva', 'trash')
        await fs.promises.mkdir(trashDir, { recursive: true })
        trashPath = path.join(trashDir, `${Date.now()}_${path.basename(originalPath)}`)
        const stat = await fs.promises.stat(originalPath).catch(() => null)
        size = stat?.size || size
        await fs.promises.rename(originalPath, trashPath)
      }
    }

    const record = this._db.createTrashItem({
      original_path: originalPath,
      original_name: note.title || DEFAULT_NOTE_TITLE,
      trash_path: trashPath,
      is_directory: 0,
      size,
      file_type: 'md',
      category: 'note',
      item_type: 'note',
      item_id: note.id,
      payload_json: JSON.stringify({ note }),
    })

    this._db.deleteNote(id)
    return { success: true, data: record }
  }

  async trashNoteFolder(folderId) {
    const records = []
    const trashRecursive = async (id) => {
      const folder = this._db.getNoteFolder(id)
      if (!folder) return null
      const childFolderTrashIds = []
      const childNoteTrashIds = []
      for (const child of this._db.listNoteFolders(id)) {
        const childRecord = await trashRecursive(child.id)
        if (childRecord) childFolderTrashIds.push(childRecord.id)
      }
      for (const note of this._db.listNotes(id)) {
        const result = await this.trashNote(note.id)
        if (result?.data) {
          records.push(result.data)
          childNoteTrashIds.push(result.data.id)
        }
      }
      const record = this._db.createTrashItem({
        original_path: '', trash_path: '', original_name: folder.name,
        is_directory: 1, size: 0, file_type: 'folder', category: 'note',
        item_type: 'note_folder', item_id: id,
        payload_json: JSON.stringify({ folder, childFolderTrashIds, childNoteTrashIds }),
      })
      records.push(record)
      this._db.deleteNoteFolder(id)
      return record
    }
    await trashRecursive(folderId)
    return { success: true, data: records, count: records.length }
  }

  async restoreNote(record, { folderId } = {}) {
    const payload = record.payload_json ? JSON.parse(record.payload_json) : {}
    if (!payload.note) throw new Error('Note payload missing')

    const alreadyRestored = payload.restoredNoteId && this._db.getNote(payload.restoredNoteId)
    if (alreadyRestored) return { restoredId: alreadyRestored.id }

    const note = { ...payload.note }
    if (folderId !== undefined) note.folder_id = folderId
    if (note.folder_id && !this._db.getNoteFolder(note.folder_id)) note.folder_id = ''
    if (this._db.getNote(note.id)) note.id = 'nt_' + randomUUID()

    const persist = fields => this._db.db.transaction(() => {
      const restored = this._db.createNote({ ...note, ...fields })
      this._db.updateTrashItemPayload(record.id, {
        ...payload,
        note: { ...payload.note, folder_id: note.folder_id || '' },
        restoredNoteId: restored.id,
      })
      return restored
    })()

    if (this.hasWorkspace()) {
      await this.ensureNotesDir()
      const sourcePath = record.trash_path && fs.existsSync(record.trash_path) ? record.trash_path : ''
      const restored = await this.saveNamedFile({ ...note, file_path: '' }, fields =>
        persist({ ...fields, content: '' }), { sourcePath, copySource: !!sourcePath })
      return { restoredId: restored.id }
    } else {
      const restored = persist({})
      return { restoredId: restored.id }
    }
  }
}
