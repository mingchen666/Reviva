import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import { NotesRepository } from '../db/repositories/NotesRepository.js'
import { NoteFileService } from '../NoteFileService.js'
import { WorkDirService } from '../WorkDirService.js'

// Note actions share the same node-bound storage. Tutor callers may supply an
// additional run guard; they never gain directory or global notebook access.
export class LearningNotesService {
  constructor({ dbService, workDirService } = {}) {
    this.db = dbService
    this.workDir = workDirService
    this.writes = Promise.resolve()
  }

  _context(goalId, nodeId, assertRunActive = () => {}) {
    const database = this.db?.db, repository = this.db?.learningSpace
    const root = this.workDir?.getRootPath?.()
    if (!database || !repository?.getGoal(goalId)) throw new Error('学习目标不存在')
    if (!root) throw new Error('请先选择工作区，再保存到笔记目录。')
    const assertActive = () => {
      assertRunActive()
      if (this.db.db !== database || this.db.learningSpace !== repository || this.workDir.getRootPath() !== root) throw new Error('工作区已切换，请重新打开笔记。')
      if (!repository.getGoal(goalId)) throw new Error('学习目标不存在')
      if (nodeId && repository.getNode(nodeId)?.goal_id !== goalId) throw new Error('节点不属于当前学习目标')
    }
    assertActive()
    // DatabaseService and WorkDirService are mutable on workspace switches.
    // Bind both for the entire async file operation; never follow their new state.
    const notes = new NotesRepository({ db: database })
    const facade = {}
    for (const method of ['listNoteFolders', 'getNoteFolder', 'createNoteFolder', 'listNotes', 'getNote', 'createNote', 'updateNote']) {
      facade[method] = (...args) => { assertActive(); return notes[method](...args) }
    }
    const workDir = new WorkDirService()
    workDir.setRootPath(root)
    const files = new NoteFileService(facade, workDir)
    return { repository, notes, files, assertActive }
  }

  _write(context, action) {
    const pending = this.writes.catch(() => {}).then(async () => { context.assertActive(); return action() })
    this.writes = pending.catch(() => {})
    return pending
  }

  listFolders(goalId) {
    const context = this._context(goalId)
    return context.notes.listNoteFolders().map(folder => context.files.getFolderDescriptor(folder.id))
  }

  createFolder(goalId, data = {}) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.name !== 'string' || (data.parentId !== undefined && typeof data.parentId !== 'string')) throw new Error('笔记目录参数无效')
    const context = this._context(goalId)
    return this._write(context, async () => {
      const folder = await context.files.createChildFolder(data.parentId || '', data.name)
      context.assertActive()
      return folder
    })
  }

  async _readLinked(context, record) {
    const note = context.notes.getNote(record.note_id)
    if (!note?.file_path) return { ...record, content: '', folder_id: note?.folder_id || '', link_missing: true }
    try {
      const content = await fs.readFile(context.files.resolveNotePath(note.file_path), 'utf8')
      context.assertActive()
      return { ...record, title: note.title, content, folder_id: note.folder_id || '', file_path: note.file_path, link_missing: false }
    } catch (error) {
      context.assertActive()
      if (error.code === 'ENOENT' || error.code === 'EISDIR') return { ...record, title: note.title, content: '', folder_id: note.folder_id || '', file_path: note.file_path, link_missing: true }
      throw error
    }
  }

  async list(goalId, nodeId, { assertActive = () => {} } = {}) {
    assertActive()
    const repository = this.db?.learningSpace
    if (repository?.getNode(nodeId)?.goal_id !== goalId) throw new Error('节点不属于当前学习目标')
    const records = repository.listNotes(nodeId)
    if (!records.some(record => record.note_id)) return records.map(record => ({ ...record, folder_id: '' }))
    const context = this._context(goalId, nodeId, assertActive)
    const result = await Promise.all(records.map(record => record.note_id ? this._readLinked(context, record) : { ...record, folder_id: '' }))
    context.assertActive()
    return result
  }

  save(goalId, nodeId, data = {}, { assertActive = () => {} } = {}) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || (data.folder_id !== undefined && typeof data.folder_id !== 'string')) throw new Error('笔记参数无效')
    const context = this._context(goalId, nodeId, assertActive)
    // Copy only the accepted fields. A renderer cannot attach an arbitrary global note.
    const input = { id: String(data.id || ''), folder_id: data.folder_id }
    if (data.title !== undefined) input.title = String(data.title || '').trim().slice(0, 200) || '我的笔记'
    if (data.content !== undefined) {
      if (typeof data.content !== 'string') throw new Error('笔记正文必须是文本')
      input.content = data.content
      input.baseContent = data.baseContent
    }
    return this._write(context, async () => {
      const existing = input.id ? context.repository.listNotes(nodeId).find(note => note.id === input.id) : null
      if (input.id && !existing) throw new Error('笔记不属于当前节点或已被删除')
      let current = existing
      if (existing?.note_id) {
        current = await this._readLinked(context, existing)
        if (current.link_missing) throw new Error('关联笔记或文件不可用，请先在笔记中心恢复；原关联不会被覆盖。')
      }
      const folderId = input.folder_id ?? current?.folder_id ?? ''
      context.files.getFolderDescriptor(folderId)
      context.assertActive()
      const values = {}
      if (input.title !== undefined && input.title !== current?.title) values.title = input.title
      if (folderId !== (current?.folder_id || '')) values.folder_id = folderId
      if (input.content !== undefined && input.content !== current?.content) {
        if (input.content.length > 100000) throw new Error('笔记正文超过 100000 字符，请缩短后再保存。')
        if (input.baseContent !== undefined && input.baseContent !== current?.content) {
          throw new Error('笔记正文已在其他位置修改，请保留当前输入并重新打开笔记。')
        }
        values.content = input.content
      }
      // A legacy node note becomes a Markdown file only on explicit save.
      const saved = existing?.note_id
        ? await context.files.updateNote(existing.note_id, values, input.baseContent)
        : await context.files.createNote({
          id: 'nt_' + crypto.randomUUID(), folder_id: folderId,
          title: input.title ?? current?.title ?? '我的笔记', content: input.content ?? current?.content ?? '',
        })
      context.assertActive()
      const linked = context.repository.upsertNote(goalId, nodeId, { id: existing?.id, note_id: saved.id, title: saved.title, content: '' })
      return { ...linked, title: saved.title, content: saved.content, folder_id: saved.folder_id || '', file_path: saved.file_path, link_missing: false }
    })
  }
}
