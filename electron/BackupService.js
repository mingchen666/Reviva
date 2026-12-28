// electron/BackupService.js — local backup package creation
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
let BetterSqlite3 = null
try {
  BetterSqlite3 = require('better-sqlite3')
} catch {
  BetterSqlite3 = null
}

const BACKUP_FORMAT_VERSION = 1
const BACKUP_EXT = '.zip'
const RESTORE_STATE_DIR = 'backup-restore'
const RESTORE_PENDING_FILE = 'pending.json'
const RESTORE_RESULT_FILE = 'result.json'

const BACKUP_MODES = {
  database: {
    label: '数据库备份',
    description: 'Only includes a consistent SQLite database snapshot.',
  },
  compact: {
    label: '精简备份',
    description: 'Includes a sanitized database snapshot plus lightweight user files.',
  },
  full: {
    label: '完整数据备份',
    description: 'Includes the database snapshot and durable workspace files.',
  },
}

function normalizeMode(mode) {
  return Object.prototype.hasOwnProperty.call(BACKUP_MODES, mode) ? mode : 'full'
}

function timestampStamp() {
  const now = new Date()
  const pad = value => String(value).padStart(2, '0')
  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
  ].join('-') + '-' + [
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('')
}

function safeBackupName(mode) {
  return `reviva-${mode}-backup-${timestampStamp()}${BACKUP_EXT}`
}

function slashPath(value) {
  return String(value || '').replace(/\\/g, '/')
}

function isWithin(root, target) {
  const rel = path.relative(path.resolve(root), path.resolve(target))
  return rel === '' || (!!rel && !rel.startsWith('..') && !path.isAbsolute(rel))
}

function hashBuffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

function checkSqliteIntegrity(dbPath) {
  if (!BetterSqlite3) return { ok: false, error: 'better-sqlite3 unavailable' }
  let db = null
  try {
    db = new BetterSqlite3(path.resolve(dbPath), { readonly: true, fileMustExist: true })
    const result = db.pragma('integrity_check', { simple: true })
    return result === 'ok' ? { ok: true } : { ok: false, error: String(result || 'integrity_check failed') }
  } catch (error) {
    return { ok: false, error: error.message }
  } finally {
    try { db?.close() } catch { /* noop */ }
  }
}

async function pathExists(filePath) {
  try {
    await fs.promises.access(filePath)
    return true
  } catch {
    return false
  }
}

async function removeDirSafe(dirPath) {
  const resolved = path.resolve(dirPath)
  const tmpRoot = path.resolve(os.tmpdir())
  if (!isWithin(tmpRoot, resolved)) return
  await fs.promises.rm(resolved, { recursive: true, force: true })
}

async function writeJsonAtomic(filePath, value) {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true })
  const tempPath = filePath + '.tmp-' + crypto.randomUUID()
  const handle = await fs.promises.open(tempPath, 'wx')
  try {
    try {
      await handle.writeFile(JSON.stringify(value), 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    await fs.promises.rename(tempPath, filePath)
  } catch (error) {
    await fs.promises.rm(tempPath, { force: true }).catch(() => {})
    throw error
  }
}

function safeArchivePath(value) {
  const normalized = slashPath(value).replace(/^\.\//, '')
  if (!normalized || normalized.startsWith('/') || /^[a-z]:\//i.test(normalized)) return ''
  const parts = normalized.split('/')
  if (parts.some(part => !part || part === '.' || part === '..')) return ''
  return normalized
}

function restoreStatePaths(stateRoot) {
  const root = path.join(path.resolve(stateRoot), RESTORE_STATE_DIR)
  return {
    root,
    pending: path.join(root, RESTORE_PENDING_FILE),
    result: path.join(root, RESTORE_RESULT_FILE),
  }
}

async function statIfPresent(file) {
  try {
    return await fs.promises.lstat(file)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function checkRestoreSpace(root, manifest) {
  if (!fs.promises.statfs) return
  const { bavail, bsize } = await fs.promises.statfs(root)
  const needed = manifest.files.reduce((sum, file) => sum + Number(file.size), 0)
  if (bavail * bsize < needed) throw new Error('目标工作区磁盘空间不足，无法恢复备份')
}

function restorePlan(pending, undoDir) {
  const entries = []
  const seen = new Set()
  const add = (relative, file = null) => {
    const target = path.resolve(pending.targetRoot, relative)
    const key = process.platform === 'win32' ? target.toLowerCase() : target
    if (!isWithin(pending.targetRoot, target) || seen.has(key)) throw new Error('恢复目标路径重复或越界：' + relative)
    seen.add(key)
    const index = entries.length
    entries.push({
      target, file,
      original: path.join(undoDir, String(index)),
      temp: path.join(path.dirname(target), '.restore-' + pending.id + '-' + index + '.tmp'),
    })
  }
  let database
  for (const file of pending.manifest.files) {
    const name = safeArchivePath(file.path)
    if (name === 'database/reviva.db') {
      database = file
      continue
    }
    if (!name.startsWith('workspace/')) throw new Error('恢复清单包含非法路径')
    const relative = name.slice('workspace/'.length)
    if (relative.toLowerCase() === '.reviva/config.json') continue
    if (/^\.reviva(?:\/|$)/i.test(relative)) throw new Error('备份包含保留的工作区路径')
    add(relative, file)
  }
  if (!database) throw new Error('恢复包缺少数据库快照')
  // Old SQLite sidecars must never be opened alongside the replacement DB.
  for (const suffix of ['-wal', '-shm', '-journal']) add('.reviva/reviva.db' + suffix)
  add('.reviva/reviva.db', database)
  return entries
}

async function verifyRestoreFile(filePath, file) {
  const buffer = await fs.promises.readFile(filePath)
  if (buffer.length !== Number(file.size) || hashBuffer(buffer) !== file.sha256) {
    throw new Error('恢复文件校验失败：' + file.path)
  }
}

async function checkRestoreTargets(root, entries) {
  const checked = new Set([path.resolve(root)])
  for (const { target } of entries) {
    for (let dir = path.dirname(target); !checked.has(dir); dir = path.dirname(dir)) {
      const stat = await statIfPresent(dir)
      if (stat && !stat.isDirectory()) throw new Error('恢复目录无效：' + dir)
      checked.add(dir)
    }
  }
}

async function prepareRestoreJournal(paths, pending, entries, undoDir) {
  await checkRestoreSpace(pending.targetRoot, pending.manifest)
  await fs.promises.access(pending.safetyBackupPath)
  for (const file of pending.manifest.files) {
    await verifyRestoreFile(path.join(pending.stagingDir, safeArchivePath(file.path)), file)
  }
  const integrity = checkSqliteIntegrity(path.join(pending.stagingDir, 'database', 'reviva.db'))
  if (!integrity.ok) throw new Error('恢复数据库校验失败：' + integrity.error)
  const existed = []
  for (const { target, temp } of entries) {
    const stat = await statIfPresent(target)
    if (stat && !stat.isFile()) throw new Error('恢复目标不是普通文件：' + target)
    if (await statIfPresent(temp)) throw new Error('恢复临时路径已被占用：' + temp)
    existed.push(!!stat)
  }
  const journal = { ...pending, phase: 'applying', existed }
  await fs.promises.mkdir(undoDir)
  try {
    await writeJsonAtomic(paths.pending, journal)
  } catch (error) {
    await fs.promises.rmdir(undoDir).catch(() => {})
    throw error
  }
  return journal
}

async function installRestoreFiles(journal, entries) {
  for (const [index, { file, target, original, temp }] of entries.entries()) {
    if (file) {
      await fs.promises.mkdir(path.dirname(target), { recursive: true })
      await fs.promises.copyFile(path.join(journal.stagingDir, file.path), temp, fs.constants.COPYFILE_EXCL)
    }
    // Renaming the original doubles as the per-file undo record. For a new
    // path an empty marker distinguishes an attempted install from a future one.
    if (journal.existed[index]) await fs.promises.rename(target, original)
    else {
      if (await statIfPresent(target)) throw new Error('恢复目标已发生变化：' + target)
      await fs.promises.writeFile(original, '', { flag: 'wx' })
    }
    if (file) await fs.promises.rename(temp, target)
  }
  for (const { file, target } of entries) {
    if (file) await verifyRestoreFile(target, file)
  }
  const integrity = checkSqliteIntegrity(path.join(journal.targetRoot, '.reviva', 'reviva.db'))
  if (!integrity.ok) throw new Error('恢复后数据库校验失败：' + integrity.error)
}

async function rollbackRestore(journal, entries, undoDir) {
  if (journal.existed?.length !== entries.length || !(await statIfPresent(undoDir))?.isDirectory()) {
    throw new Error('恢复回滚记录不完整')
  }
  for (let i = entries.length - 1; i >= 0; i--) {
    const { original, target, temp } = entries[i]
    await fs.promises.rm(temp, { force: true })
    if (await statIfPresent(original)) {
      if (journal.existed[i]) await fs.promises.rename(original, target)
      else {
        await fs.promises.rm(target, { force: true })
        await fs.promises.unlink(original)
      }
    } else if (journal.existed[i] && !(await statIfPresent(target))) {
      throw new Error('找不到原文件：' + target)
    }
  }
}

async function finishRestore(paths, journal, undoDir) {
  // A durable terminal record always wins, even if publishing the result or
  // cleaning the staging area is interrupted. Never reapply a committed ZIP.
  const result = journal.result
  try {
    await writeJsonAtomic(paths.result, result)
    if (journal.existed) await fs.promises.rm(undoDir, { recursive: true, force: true })
    await fs.promises.rm(journal.stagingDir, { recursive: true, force: true })
    await fs.promises.unlink(paths.pending)
  } catch (error) {
    console.warn('[BackupService] Restore cleanup deferred', error.message)
    return { ...result, cleanupPending: true }
  }
  return result
}

const activeRestores = new Map()

export async function applyPendingBackupRestore({ stateRoot, acquireLock } = {}) {
  if (!stateRoot) return null
  const paths = restoreStatePaths(stateRoot)
  if (activeRestores.has(paths.root)) return activeRestores.get(paths.root)
  const operation = runPendingRestore(paths, acquireLock)
  activeRestores.set(paths.root, operation)
  try {
    return await operation
  } finally {
    activeRestores.delete(paths.root)
  }
}

async function runPendingRestore(paths, acquireLock) {
  let pending
  try {
    if (!(await statIfPresent(paths.pending))) return null
    if (acquireLock && !acquireLock()) return { busy: true }
    pending = JSON.parse(await fs.promises.readFile(paths.pending, 'utf8'))
    if (!/^[a-z0-9_-]+$/i.test(pending?.id || '') || !path.isAbsolute(pending.targetRoot) ||
        path.resolve(pending.targetRoot) === path.parse(pending.targetRoot).root ||
        path.resolve(pending.stagingDir) !== path.join(paths.root, 'staging-' + pending.id)) {
      throw new Error('恢复任务信息无效')
    }
    const undoDir = path.join(pending.targetRoot, '.reviva', 'restore-' + pending.id)
    if (pending.phase === 'finished') return await finishRestore(paths, pending, undoDir)
    const info = {
      restoredAt: new Date().toISOString(), mode: pending.manifest.mode,
      sourceFileName: pending.sourceFileName, safetyBackupPath: pending.safetyBackupPath,
    }
    let failure = '上次恢复中断'
    let entries
    if (!pending.phase) {
      try {
        entries = restorePlan(pending, undoDir)
        await checkRestoreTargets(pending.targetRoot, entries)
        pending = await prepareRestoreJournal(paths, pending, entries, undoDir)
        await installRestoreFiles(pending, entries)
        const committed = { ...pending, phase: 'finished', result: { ...info, success: true } }
        await writeJsonAtomic(paths.pending, committed)
        return await finishRestore(paths, committed, undoDir)
      } catch (error) {
        failure = error.message
      }
    } else if (pending.phase === 'applying') {
      entries = restorePlan(pending, undoDir)
      await checkRestoreTargets(pending.targetRoot, entries)
    } else throw new Error('无法识别恢复阶段')
    if (pending.phase === 'applying') await rollbackRestore(pending, entries, undoDir)
    const result = { ...info, success: false, error: failure, rolledBack: pending.phase === 'applying' }
    const finished = { ...pending, phase: 'finished', result }
    await writeJsonAtomic(paths.pending, finished)
    return await finishRestore(paths, finished, undoDir)
  } catch (error) {
    // Leave the intent and all undo files in place. The main process must
    // resolve this before initializing any database or workspace services.
    return { success: false, blocked: true, error: error.message, safetyBackupPath: pending?.safetyBackupPath || '' }
  }
}

// Only application-owned cache roots are disposable. Users may name any
// notebook or document folder Temp, Cache, etc.
function shouldSkipWorkspaceEntry(relPath, stat, outputPath, absPath = '') {
  const normalized = slashPath(relPath)
  const lower = normalized.toLowerCase()
  const parts = lower.split('/').filter(Boolean)
  const base = parts[parts.length - 1] || ''

  if (outputPath && absPath && path.resolve(outputPath) === path.resolve(absPath)) return true
  if (base.endsWith(BACKUP_EXT)) return true
  if (parts.includes('node_modules')) return true
  if (parts.includes('.git')) return true
  if (/^wikis\/[^/]+\/\.cache(?:\/|$)/.test(lower)) return true
  if (/^context\/media\/[^/]+\/(?:cache|temp)(?:\/|$)/.test(lower)) return true
  if (lower.startsWith('.reviva/logs/') || lower === '.reviva/logs') return true
  if (lower.startsWith('.reviva/trash/') || lower === '.reviva/trash') return true
  if (lower === '.reviva/reviva.db' || lower.startsWith('.reviva/reviva.db-')) return true
  if (stat?.isFile?.() && /\.(tmp|temp|log)$/i.test(base)) return true
  return false
}

function missingNoteFiles(dbPath, manifest, workRoot) {
  if (manifest.mode === 'database') return []
  if (!BetterSqlite3) throw new Error('无法核对笔记索引，SQLite 不可用')
  const db = new BetterSqlite3(dbPath, { readonly: true, fileMustExist: true })
  try {
    if (!db.pragma('table_info(notes)').some(column => column.name === 'file_path')) return []
    const key = name => process.platform === 'win32' ? name.toLowerCase() : name
    const archived = new Set(manifest.files.map(file => key(file.path)))
    const missing = []
    for (const { file_path } of db.prepare("SELECT DISTINCT file_path FROM notes WHERE file_path <> ''").iterate()) {
      const relative = slashPath(path.relative(workRoot, path.resolve(workRoot, file_path)))
      if (!archived.has(key('workspace/' + relative))) missing.push(relative)
    }
    return missing
  } finally {
    db.close()
  }
}

function isCompactMediaArtifact(relPath) {
  const lower = slashPath(relPath).toLowerCase()
  if (!lower.startsWith('context/media/')) return false
  if (/^context\/media\/[^/]+\/current\.json$/.test(lower)) return true
  const runFile = lower.match(/^context\/media\/[^/]+\/runs\/[^/]+\/(.+)$/)
  if (!runFile) return false
  const insideRun = runFile[1]
  if (insideRun === 'manifest.json') return true
  return [
    'analysis/metadata.json',
    'analysis/transcript.json',
    'analysis/segments.json',
    'analysis/chapters.json',
    'analysis/subtitle.srt',
    'analysis/subtitle.vtt',
    'index/timeline_index.json',
  ].includes(insideRun)
}

async function walkFiles(rootPath, relRoot = '') {
  const result = []
  const absRoot = path.join(rootPath, relRoot)
  if (!(await pathExists(absRoot))) return result
  const entries = await fs.promises.readdir(absRoot, { withFileTypes: true })
  for (const entry of entries) {
    const rel = slashPath(path.join(relRoot, entry.name))
    const abs = path.join(rootPath, rel)
    const stat = await fs.promises.stat(abs)
    if (entry.isDirectory()) {
      result.push(...await walkFiles(rootPath, rel))
    } else if (entry.isFile()) {
      result.push({ abs, rel, stat })
    }
  }
  return result
}

function sanitizeCompactDatabase(dbPath) {
  if (!BetterSqlite3) return { sanitized: false, reason: 'better-sqlite3 unavailable' }
  const db = new BetterSqlite3(dbPath)
  try {
    const execIfTable = (table, sql) => {
      const row = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(table)
      if (row) db.exec(sql)
    }

    execIfTable('artifacts', `
      DELETE FROM artifacts
      WHERE COALESCE(file_path, '') <> ''
        OR LOWER(COALESCE(storage_type, '')) = 'file';
    `)
    execIfTable('outputs', `
      DELETE FROM outputs
      WHERE COALESCE(file_path, '') <> '';
    `)
    execIfTable('tasks', `
      UPDATE tasks
      SET artifact_id = '',
          result = CASE WHEN COALESCE(artifact_id, '') <> '' THEN '' ELSE result END
      WHERE COALESCE(artifact_id, '') <> '';
    `)
    execIfTable('documents', `
      UPDATE documents
      SET file_path = '',
          status = CASE WHEN status = 'ready' THEN 'missing' ELSE status END
      WHERE COALESCE(file_path, '') <> '';
    `)
    execIfTable('wiki_sources', `
      UPDATE wiki_sources
      SET original_path = '',
          extract_path = '',
          parser_status = '',
          parser_message = '文件未包含在精简备份中'
      WHERE COALESCE(original_path, '') <> ''
         OR COALESCE(extract_path, '') <> '';
    `)
    execIfTable('wiki_jobs', `DELETE FROM wiki_jobs;`)
    execIfTable('wiki_ocr_jobs', `DELETE FROM wiki_ocr_jobs;`)
    execIfTable('settings', `DELETE FROM settings WHERE key IN ('workdir_root', 'mediaSpeechSettings', 'mediaSpeechDefaultProviderId', 'defaultSttModelRef', 'defaultTtsModelRef');`)
    execIfTable('stt_provider_profiles', `DELETE FROM stt_provider_profiles;`)
    execIfTable('tts_provider_profiles', `DELETE FROM tts_provider_profiles;`)
    execIfTable('media_frames', `DELETE FROM media_frames;`)
    execIfTable('media_artifacts', `
      DELETE FROM media_artifacts
      WHERE type NOT IN ('metadata', 'transcript', 'subtitle_srt', 'subtitle_vtt', 'segments', 'chapters', 'timeline_index');
    `)
    execIfTable('media_source_locations', `
      UPDATE media_source_locations
      SET availability = 'missing', updated_at = datetime('now')
      WHERE location_type IN ('workspace_file', 'attachment_cache', 'download_cache');
      UPDATE media_source_locations
      SET locator = '[redacted]', normalized_locator = '[redacted]', locator_ref = '',
          availability = 'expired', expires_at = '', auth_ref = '', updated_at = datetime('now')
      WHERE location_type = 'public_media_url';
      UPDATE media_source_locations
      SET auth_ref = '', updated_at = datetime('now')
      WHERE auth_ref <> '';
    `)
    execIfTable('media_sources', `
      UPDATE media_sources
      SET content_availability = CASE
        WHEN EXISTS (
          SELECT 1 FROM media_artifacts a
          WHERE a.run_id = media_sources.current_run_id
            AND a.type IN ('transcript', 'segments')
            AND a.status IN ('ready', 'partial')
        ) THEN 'transcript_ready'
        WHEN EXISTS (
          SELECT 1 FROM media_artifacts a
          WHERE a.run_id = media_sources.current_run_id
            AND a.type = 'metadata'
            AND a.status IN ('ready', 'partial')
        ) THEN 'metadata_only'
        ELSE 'none'
      END,
      updated_at = datetime('now');
    `)
    db.pragma('wal_checkpoint(TRUNCATE)')
    db.exec('VACUUM')
    return { sanitized: true }
  } finally {
    db.close()
  }
}

export class BackupService {
  constructor(dbService, workDirService, { appVersion = '', restoreStateRoot = '' } = {}) {
    this._dbService = dbService
    this._workDirService = workDirService
    this._appVersion = appVersion
    this._restoreStateRoot = restoreStateRoot
  }

  getDefaultFileName(mode) {
    return safeBackupName(normalizeMode(mode))
  }

  getOutputPath(outputDir, mode) {
    if (!outputDir) throw new Error('缺少备份输出目录')
    return path.join(path.resolve(outputDir), this.getDefaultFileName(mode))
  }

  getModes() {
    return Object.entries(BACKUP_MODES).map(([id, item]) => ({ id, ...item }))
  }

  async createBackup({ mode = 'full', outputPath } = {}) {
    const backupMode = normalizeMode(mode)
    const workRoot = this._workDirService?.getRootPath?.()
    if (!workRoot) throw new Error('未配置授权根目录，无法创建备份')
    if (!outputPath) throw new Error('缺少备份输出路径')

    const resolvedOutput = path.resolve(outputPath)
    await fs.promises.mkdir(path.dirname(resolvedOutput), { recursive: true })

    const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'reviva-backup-'))
    const dbSnapshotPath = path.join(tempDir, 'reviva.db')
    const manifest = {
      app: 'Reviva',
      formatVersion: BACKUP_FORMAT_VERSION,
      appVersion: this._appVersion,
      mode: backupMode,
      modeLabel: BACKUP_MODES[backupMode].label,
      createdAt: new Date().toISOString(),
      workspaceRootName: path.basename(path.resolve(workRoot)),
      includes: [],
      excludes: [],
      files: [],
      database: null,
      stats: {
        fileCount: 0,
        totalBytes: 0,
      },
    }

    try {
      await this._dbService.backupTo(dbSnapshotPath)
      if (backupMode === 'compact') {
        manifest.databaseSanitization = sanitizeCompactDatabase(dbSnapshotPath)
      }

      const { default: JSZip } = await import('jszip')
      const zip = new JSZip()

      await this._addFile(zip, dbSnapshotPath, 'database/reviva.db', manifest)
      manifest.database = {
        path: 'database/reviva.db',
        mode: backupMode === 'compact' ? 'sanitized-snapshot' : 'snapshot',
      }
      manifest.includes.push('database')

      const relRoots = this._workspaceRootsForMode(backupMode)
      for (const relRoot of relRoots) {
        await this._addWorkspaceRoot(zip, workRoot, relRoot, resolvedOutput, manifest)
      }
      if (relRoots.length) manifest.includes.push(...relRoots.map(p => slashPath(`workspace/${p}`)))
      if (backupMode === 'compact') {
        const mediaFileCount = await this._addCompactMediaArtifacts(zip, workRoot, resolvedOutput, manifest)
        if (mediaFileCount > 0) manifest.includes.push('workspace/context/media (transcript core)')
        const mediaReferenceCount = await this._addCompactMediaReferences(zip, workRoot, resolvedOutput, manifest)
        if (mediaReferenceCount > 0) manifest.includes.push('workspace/docs (*.media.md references)')
      }

      manifest.excludes = this._excludesForMode(backupMode)
      manifest.missingNoteFiles = missingNoteFiles(dbSnapshotPath, manifest, workRoot)
      zip.file('manifest.json', JSON.stringify(manifest, null, 2))

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: backupMode === 'full' ? 6 : 9 },
      })
      await fs.promises.writeFile(resolvedOutput, buffer)

      const outStat = await fs.promises.stat(resolvedOutput)
      return {
        success: true,
        data: {
          mode: backupMode,
          path: resolvedOutput,
          fileName: path.basename(resolvedOutput),
          size: outStat.size,
          sourceBytes: manifest.stats.totalBytes,
          fileCount: manifest.stats.fileCount,
          includes: manifest.includes,
          excludes: manifest.excludes,
          missingNoteFiles: manifest.missingNoteFiles,
        },
      }
    } finally {
      await removeDirSafe(tempDir)
    }
  }

  async validateBackup(packagePath, { extractTo = '' } = {}) {
    const resolvedPackage = path.resolve(String(packagePath || ''))
    if (!(await pathExists(resolvedPackage))) throw new Error('备份文件不存在')
    const { default: JSZip } = await import('jszip')
    const zip = await JSZip.loadAsync(await fs.promises.readFile(resolvedPackage), { checkCRC32: true })
    const manifestEntry = zip.file('manifest.json')
    if (!manifestEntry) throw new Error('不是有效的 Reviva 备份包：缺少 manifest.json')
    let manifest = null
    try { manifest = JSON.parse(await manifestEntry.async('string')) }
    catch { throw new Error('备份清单格式损坏') }
    if (manifest?.app !== 'Reviva' || Number(manifest?.formatVersion) !== BACKUP_FORMAT_VERSION) {
      throw new Error(`不支持的备份格式版本：${manifest?.formatVersion ?? '未知'}`)
    }
    if (!BACKUP_MODES[manifest.mode]) throw new Error('备份模式无效')
    if (!Array.isArray(manifest.files) || manifest.files.length > 200000) throw new Error('备份文件清单无效或过大')
    if (manifest.database?.path && safeArchivePath(manifest.database.path) !== 'database/reviva.db') throw new Error('备份数据库路径无效')
    const expected = new Map()
    for (const file of manifest.files) {
      const archivePath = safeArchivePath(file?.path)
      if (!archivePath || (!archivePath.startsWith('workspace/') && archivePath !== 'database/reviva.db')) {
        throw new Error(`备份包含非法路径：${file?.path || ''}`)
      }
      if (expected.has(archivePath)) throw new Error(`备份清单包含重复文件：${archivePath}`)
      expected.set(archivePath, file)
    }
    if (!expected.has('database/reviva.db')) throw new Error('备份清单缺少数据库快照')
    for (const entry of Object.values(zip.files)) {
      if (entry.dir) continue
      const archivePath = safeArchivePath(entry.name)
      if (!archivePath) throw new Error(`备份包含非法 ZIP 条目：${entry.name}`)
      if (archivePath !== 'manifest.json' && !expected.has(archivePath)) throw new Error(`备份包含未登记文件：${archivePath}`)
    }

    const extractionDir = extractTo
      ? path.resolve(extractTo)
      : await fs.promises.mkdtemp(path.join(os.tmpdir(), 'reviva-restore-validate-'))
    await fs.promises.mkdir(extractionDir, { recursive: true })
    try {
      let totalBytes = 0
      for (const [archivePath, file] of expected) {
        const entry = zip.file(archivePath)
        if (!entry) throw new Error(`备份缺少文件：${archivePath}`)
        const buffer = await entry.async('nodebuffer')
        totalBytes += buffer.length
        if (totalBytes > 64 * 1024 * 1024 * 1024) throw new Error('备份解压后超过 64GB 限制')
        if (Number(file.size) !== buffer.length) throw new Error(`备份文件大小校验失败：${archivePath}`)
        if (String(file.sha256 || '') !== hashBuffer(buffer)) throw new Error(`备份文件哈希校验失败：${archivePath}`)
        const outputPath = path.join(extractionDir, archivePath)
        if (!isWithin(extractionDir, outputPath)) throw new Error(`备份文件路径越界：${archivePath}`)
        await fs.promises.mkdir(path.dirname(outputPath), { recursive: true })
        await fs.promises.writeFile(outputPath, buffer)
      }
      const integrity = this._dbService.constructor.checkDatabaseIntegrity(path.join(extractionDir, 'database', 'reviva.db'))
      if (!integrity.ok) throw new Error(`数据库快照校验失败：${integrity.error}`)
      if (Number(manifest.stats?.fileCount || manifest.files.length) !== manifest.files.length) throw new Error('备份文件数量与清单统计不一致')
      return {
        success: true,
        manifest,
        extractionDir,
        temporaryExtraction: !extractTo,
        data: {
          mode: manifest.mode,
          createdAt: manifest.createdAt || '',
          appVersion: manifest.appVersion || '',
          fileCount: manifest.files.length,
          totalBytes,
          sourceFileName: path.basename(resolvedPackage),
        },
      }
    } catch (error) {
      if (!extractTo) await removeDirSafe(extractionDir)
      throw error
    }
  }

  async prepareRestore(options = {}) {
    if (this._preparingRestore) throw new Error('已有恢复任务正在准备')
    this._preparingRestore = true
    try {
      return await this._prepareRestore(options)
    } finally {
      this._preparingRestore = false
    }
  }

  async _prepareRestore({ packagePath } = {}) {
    const workRoot = this._workDirService?.getRootPath?.()
    if (!workRoot) throw new Error('当前没有可恢复的工作空间')
    if (!this._restoreStateRoot) throw new Error('恢复状态目录未配置')
    const paths = restoreStatePaths(this._restoreStateRoot)
    await fs.promises.mkdir(paths.root, { recursive: true })
    if (await statIfPresent(paths.pending)) throw new Error('已有待执行的恢复任务，请先重启应用')
    const id = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`
    const stagingDir = path.join(paths.root, `staging-${id}`)
    try {
      const validation = await this.validateBackup(packagePath, { extractTo: stagingDir })
      const safetyDir = path.join(workRoot, '.reviva', 'restore-safety')
      const safetyBackupPath = path.join(safetyDir, 'reviva-before-restore-' + id + BACKUP_EXT)
      await this.createBackup({ mode: 'full', outputPath: safetyBackupPath })
      const safety = await this.validateBackup(safetyBackupPath)
      await removeDirSafe(safety.extractionDir)
      await checkRestoreSpace(workRoot, validation.manifest)
      if (this._workDirService.getRootPath() !== workRoot) throw new Error('工作区已切换，请重新准备恢复')
      const pending = {
        id,
        targetRoot: path.resolve(workRoot),
        stagingDir,
        sourceFileName: path.basename(path.resolve(packagePath)),
        safetyBackupPath,
        createdAt: new Date().toISOString(),
        manifest: validation.manifest,
      }
      await writeJsonAtomic(paths.pending, pending)
      return { success: true, data: { ...validation.data, safetyBackupPath, restartRequired: true } }
    } catch (error) {
      if (isWithin(paths.root, stagingDir)) await fs.promises.rm(stagingDir, { recursive: true, force: true }).catch(() => {})
      throw error
    }
  }

  async consumeRestoreResult() {
    if (!this._restoreStateRoot) return null
    const paths = restoreStatePaths(this._restoreStateRoot)
    if (!(await pathExists(paths.result))) return null
    try {
      return JSON.parse(await fs.promises.readFile(paths.result, 'utf-8'))
    } finally {
      await fs.promises.rm(paths.result, { force: true }).catch(() => {})
    }
  }

  _workspaceRootsForMode(mode) {
    if (mode === 'database') return []
    if (mode === 'compact') return ['.reviva/config.json', 'docs/learning-space', 'learning-space', 'notes', 'skills']
    return ['.reviva/config.json', 'docs', 'learning-space', 'notes', 'wikis', 'agents', 'skills', 'context']
  }

  _excludesForMode(mode) {
    const common = ['.reviva/logs', '.reviva/trash', '.reviva/reviva.db*', 'wikis/*/.cache', 'context/media/*/cache', 'context/media/*/temp']
    if (mode === 'database') return ['workspace files']
    if (mode === 'compact') {
      return [
        ...common,
        'docs except learning-space and remote media references',
        'wikis',
        'agents outputs',
        'context attachments',
        'file-backed artifacts',
        'outputs',
        'running parse/OCR jobs',
        'media source files and temporary downloads',
        'media keyframes and thumbnails',
      ]
    }
    return common
  }

  async _addWorkspaceRoot(zip, workRoot, relRoot, outputPath, manifest) {
    const abs = path.join(workRoot, relRoot)
    if (!(await pathExists(abs))) return
    const stat = await fs.promises.stat(abs)
    if (shouldSkipWorkspaceEntry(path.relative(workRoot, abs), stat, outputPath, abs)) return

    if (stat.isFile()) {
      await this._addFile(zip, abs, slashPath(path.join('workspace', relRoot)), manifest)
      return
    }

    const files = await walkFiles(workRoot, relRoot)
    for (const file of files) {
      if (shouldSkipWorkspaceEntry(file.rel, file.stat, outputPath, file.abs)) continue
      await this._addFile(zip, file.abs, slashPath(path.join('workspace', file.rel)), manifest)
    }
  }

  async _addCompactMediaArtifacts(zip, workRoot, outputPath, manifest) {
    const files = await walkFiles(workRoot, 'context/media')
    let count = 0
    for (const file of files) {
      if (!isCompactMediaArtifact(file.rel)) continue
      if (shouldSkipWorkspaceEntry(file.rel, file.stat, outputPath, file.abs)) continue
      await this._addFile(zip, file.abs, slashPath(path.join('workspace', file.rel)), manifest)
      count += 1
    }
    return count
  }

  async _addCompactMediaReferences(zip, workRoot, outputPath, manifest) {
    const files = await walkFiles(workRoot, 'docs')
    let count = 0
    for (const file of files) {
      if (!file.rel.toLowerCase().endsWith('.media.md')) continue
      if (shouldSkipWorkspaceEntry(file.rel, file.stat, outputPath, file.abs)) continue
      await this._addFile(zip, file.abs, slashPath(path.join('workspace', file.rel)), manifest)
      count += 1
    }
    return count
  }

  async _addFile(zip, absPath, archivePath, manifest) {
    const buffer = await fs.promises.readFile(absPath)
    const stat = await fs.promises.stat(absPath)
    const normalizedArchivePath = slashPath(archivePath)
    zip.file(normalizedArchivePath, buffer)
    manifest.files.push({
      path: normalizedArchivePath,
      size: stat.size,
      sha256: hashBuffer(buffer),
    })
    manifest.stats.fileCount += 1
    manifest.stats.totalBytes += stat.size
  }
}
