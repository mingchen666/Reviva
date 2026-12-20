import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

const digest = content => crypto.createHash('sha256').update(content, 'utf8').digest('hex')
function lectureBody(content) {
  const body = String(content ?? '')
  if (body.length > 20000) throw new Error('讲义超过 20000 字符，请缩短后再保存')
  return body
}
const safeSegment = value => {
  const segment = String(value || '')
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(segment)) throw new Error('学习文档身份无效')
  return segment
}
const isWithin = (root, target) => {
  const relative = path.relative(path.resolve(root), path.resolve(target))
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
}
const exists = async filePath => { try { await fs.access(filePath); return true } catch { return false } }
const validRasterImage = (bytes, extension) => {
  if (extension === '.png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  if (extension === '.jpg' || extension === '.jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  if (extension === '.gif') return bytes.length >= 6 && ['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6))
  if (extension === '.webp') return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  return false
}

export class LearningDocumentService {
  constructor({ dbService, workDirService } = {}) {
    this.db = dbService
    this.workDir = workDirService
  }

  _repo() {
    if (!this.db?.learningSpace) throw new Error('学习空间数据库未初始化')
    return this.db.learningSpace
  }

  _docsRoot() {
    const root = this.workDir?.getRootPath?.()
    if (!root) throw new Error('未配置授权根目录')
    return path.resolve(root, 'docs')
  }

  _workspaceRoot() {
    const root = this.workDir?.getRootPath?.()
    if (!root) throw new Error('未配置授权根目录')
    return path.resolve(root)
  }

  _relative(goalId, nodeId) {
    return `learning-space/${safeSegment(goalId)}/${safeSegment(nodeId)}.md`
  }

  _resolve(relativePath) {
    const normalized = String(relativePath || '').replace(/\\/g, '/')
    const parts = normalized.split('/')
    const legacy = parts[0] === 'docs' && parts[1] === 'learning-space' && parts.length === 4
    const current = parts[0] === 'learning-space' && parts.length === 3
    const legacyAsset = parts[0] === 'docs' && parts[1] === 'learning-space' && parts.length === 6 && parts[3] === 'assets'
    const currentAsset = parts[0] === 'learning-space' && parts.length === 5 && parts[2] === 'assets'
    const safeSegmentAt = index => /^[A-Za-z0-9_-]{1,160}$/.test(parts[index] || '')
    const validDocument = (legacy && safeSegmentAt(2) && /^[A-Za-z0-9_-]{1,160}\.md$/i.test(parts[3] || ''))
      || (current && safeSegmentAt(1) && /^[A-Za-z0-9_-]{1,160}\.md$/i.test(parts[2] || ''))
    const safeAssetName = value => /^[A-Za-z0-9_-]{1,100}\.(?:png|jpe?g|webp|gif)$/i.test(value || '')
    const validAsset = (legacyAsset && safeSegmentAt(2) && safeSegmentAt(4) && safeAssetName(parts[5]))
      || (currentAsset && safeSegmentAt(1) && safeSegmentAt(3) && safeAssetName(parts[4]))
    if ((!validDocument && !validAsset) || parts.some(part => !part || part === '.' || part === '..')) {
      throw new Error('学习文档路径无效')
    }
    const root = this._workspaceRoot()
    const filePath = path.resolve(root, ...parts)
    if (!isWithin(root, filePath)) throw new Error('学习文档路径越界')
    const validated = this.workDir?.resolveAndValidate?.(filePath, legacy || legacyAsset ? 'docs' : 'learning-space')
    return path.resolve(validated || filePath)
  }

  _resolveAsset(goalId, nodeId, assetName) {
    const name = String(assetName || '')
    if (!/^[A-Za-z0-9_-]{1,100}\.(?:png|jpe?g|webp|gif)$/i.test(name)) throw new Error('学习图片资源名称无效')
    const document = this._repo().getPrimaryDocument(goalId, nodeId)
    const base = document?.relative_path ? path.posix.dirname(document.relative_path) : `learning-space/${safeSegment(goalId)}`
    const relative = path.posix.join(base, 'assets', safeSegment(document?.created_node_id || nodeId), name)
    const filePath = this._resolve(relative)
    const validated = this.workDir?.resolveAndValidate?.(filePath, relative.startsWith('docs/') ? 'docs' : 'learning-space')
    return path.resolve(validated || filePath)
  }

  async _assertSafeParent(filePath, { create = false } = {}) {
    const workspaceRoot = this._workspaceRoot()
    if (!isWithin(workspaceRoot, filePath)) throw new Error('学习文档路径越界')
    const relative = path.relative(workspaceRoot, path.resolve(filePath))
    const parts = relative.split(path.sep)
    const isCurrent = parts[0] === 'learning-space' && parts.length >= 3
    const isLegacy = parts[0] === 'docs' && parts[1] === 'learning-space' && parts.length >= 4
    if (!isCurrent && !isLegacy) throw new Error('学习文档路径不在学习空间目录')
    if (!(await exists(workspaceRoot))) throw new Error('授权根目录不可读取')
    const realWorkspace = await fs.realpath(workspaceRoot)
    let current = workspaceRoot
    for (const segment of path.relative(workspaceRoot, path.dirname(filePath)).split(path.sep).filter(Boolean)) {
      current = path.join(current, segment)
      if (!(await exists(current))) {
        if (!create) return
        await fs.mkdir(current)
      }
      const stat = await fs.lstat(current)
      if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error('学习文档目录不能是符号链接或普通文件')
      const realCurrent = await fs.realpath(current)
      if (!isWithin(realWorkspace, realCurrent)) throw new Error('学习文档路径经过越界符号链接')
    }
  }

  async _readFile(relativePath) {
    const filePath = this._resolve(relativePath)
    await this._assertSafeParent(filePath)
    const realFile = await fs.realpath(filePath)
    if (!isWithin(await fs.realpath(this._workspaceRoot()), realFile)) throw new Error('学习文档路径经过越界符号链接')
    return fs.readFile(realFile, 'utf8')
  }

  async _writeNew(relativePath, content) {
    const filePath = this._resolve(relativePath)
    return this._writeNewPath(filePath, content)
  }

  async _writeNewPath(filePath, content) {
    await this._assertSafeParent(filePath, { create: true })
    if (await exists(filePath)) throw new Error('学习文档目标文件已存在，未覆盖现有文件')
    const tempPath = path.join(path.dirname(filePath), `.learning-doc-${crypto.randomUUID()}.tmp`)
    try {
      await fs.writeFile(tempPath, content, { encoding: 'utf8', flag: 'wx' })
      await fs.link(tempPath, filePath)
    } catch (error) {
      if (error.code === 'EEXIST') throw new Error('学习文档目标文件已存在，未覆盖现有文件')
      throw error
    } finally {
      await fs.rm(tempPath, { force: true }).catch(() => {})
    }
    return filePath
  }

  async _copyForMigration(sourcePath, targetPath) {
    await this._assertSafeParent(sourcePath)
    const sourceStat = await fs.lstat(sourcePath)
    if (!sourceStat.isFile() || sourceStat.isSymbolicLink()) throw new Error('旧学习资源不是普通文件')
    const sourceBytes = await fs.readFile(sourcePath)
    await this._assertSafeParent(targetPath, { create: true })

    if (await exists(targetPath)) {
      const targetStat = await fs.lstat(targetPath)
      if (!targetStat.isFile() || targetStat.isSymbolicLink()) return { status: 'conflict' }
      const targetBytes = await fs.readFile(targetPath)
      return { status: sourceBytes.equals(targetBytes) ? 'same' : 'conflict' }
    }

    try {
      await this._writeNewPath(targetPath, sourceBytes)
      return { status: 'copied' }
    } catch (error) {
      if (await exists(targetPath)) {
        const targetStat = await fs.lstat(targetPath)
        if (!targetStat.isFile() || targetStat.isSymbolicLink()) return { status: 'conflict' }
        const targetBytes = await fs.readFile(targetPath)
        if (sourceBytes.equals(targetBytes)) return { status: 'same' }
      }
      throw error
    }
  }

  async _filesMatch(sourcePath, targetPath) {
    try {
      const [sourceStat, targetStat] = await Promise.all([fs.lstat(sourcePath), fs.lstat(targetPath)])
      if (!sourceStat.isFile() || sourceStat.isSymbolicLink() || !targetStat.isFile() || targetStat.isSymbolicLink()) return false
      const [sourceBytes, targetBytes] = await Promise.all([fs.readFile(sourcePath), fs.readFile(targetPath)])
      return sourceBytes.equals(targetBytes)
    } catch {
      return false
    }
  }

  async _copyLegacyImageAssets(document, sourceRelative, targetRelative) {
    const nodeId = safeSegment(document.created_node_id)
    const sourceDirectory = this._resolve(path.posix.join(path.posix.dirname(sourceRelative), 'assets', nodeId, 'asset.png'))
    const sourceAssetDirectory = path.dirname(sourceDirectory)
    await this._assertSafeParent(sourceDirectory)
    if (!(await exists(sourceAssetDirectory))) return { files: [], conflicts: [], sourceAssetDirectory }

    const directoryStat = await fs.lstat(sourceAssetDirectory)
    if (directoryStat.isSymbolicLink() || !directoryStat.isDirectory()) throw new Error('旧学习图片目录不是普通目录')
    const entries = await fs.readdir(sourceAssetDirectory, { withFileTypes: true })
    const files = []
    const conflicts = []
    for (const entry of entries) {
      if (!/^[A-Za-z0-9_-]{1,100}\.(?:png|jpe?g|webp|gif)$/i.test(entry.name)) continue
      if (!entry.isFile()) throw new Error(`旧学习图片不是普通文件: ${entry.name}`)
      const sourceAssetRelative = path.posix.join(path.posix.dirname(sourceRelative), 'assets', nodeId, entry.name)
      const targetAssetRelative = path.posix.join(path.posix.dirname(targetRelative), 'assets', nodeId, entry.name)
      const sourcePath = this._resolve(sourceAssetRelative)
      const targetPath = this._resolve(targetAssetRelative)
      const copied = await this._copyForMigration(sourcePath, targetPath)
      if (copied.status === 'conflict') conflicts.push(entry.name)
      else files.push({ sourcePath, targetPath })
    }
    return { files, conflicts, sourceAssetDirectory }
  }

  async _removeIfMatching(sourcePath, targetPath) {
    if (!await this._filesMatch(sourcePath, targetPath)) return false
    try {
      await fs.unlink(sourcePath)
      return true
    } catch {
      return false
    }
  }

  async _migrateLegacyDocument(document) {
    const sourceRelative = String(document.relative_path || '').replace(/\\/g, '/')
    const match = sourceRelative.match(/^docs\/learning-space\/([A-Za-z0-9_-]{1,160})\/([A-Za-z0-9_-]{1,160}\.md)$/i)
    if (!match) return { status: 'skipped' }
    if (match[1] !== safeSegment(document.created_goal_id)
      || match[2].replace(/\.md$/i, '') !== safeSegment(document.created_node_id)) {
      throw new Error('旧学习讲义路径与数据库身份不一致')
    }

    const targetRelative = sourceRelative.slice('docs/'.length)
    const sourcePath = this._resolve(sourceRelative)
    const targetPath = this._resolve(targetRelative)
    const copiedDocument = await this._copyForMigration(sourcePath, targetPath)
    if (copiedDocument.status === 'conflict') {
      return { status: 'conflict', documentId: document.id, relativePath: sourceRelative, targetRelativePath: targetRelative }
    }

    const assets = await this._copyLegacyImageAssets(document, sourceRelative, targetRelative)
    if (assets.conflicts.length) {
      return { status: 'conflict', documentId: document.id, relativePath: sourceRelative, targetRelativePath: targetRelative, assets: assets.conflicts }
    }
    if (!await this._filesMatch(sourcePath, targetPath)
      || !(await Promise.all(assets.files.map(file => this._filesMatch(file.sourcePath, file.targetPath)))).every(Boolean)) {
      return { status: 'conflict', documentId: document.id, relativePath: sourceRelative, targetRelativePath: targetRelative }
    }

    try {
      this._repo().updateLearningDocumentPath(document.id, targetRelative)
    } catch (error) {
      if (String(error?.message || '').includes('已被其他身份占用')) {
        return { status: 'conflict', documentId: document.id, relativePath: sourceRelative, targetRelativePath: targetRelative }
      }
      throw error
    }
    await this._removeIfMatching(sourcePath, targetPath)
    for (const file of assets.files) await this._removeIfMatching(file.sourcePath, file.targetPath)
    await fs.rmdir(assets.sourceAssetDirectory).catch(() => {})
    await fs.rmdir(path.dirname(assets.sourceAssetDirectory)).catch(() => {})
    await fs.rmdir(path.dirname(sourcePath)).catch(() => {})
    await fs.rmdir(path.dirname(path.dirname(sourcePath))).catch(() => {})
    return { status: 'migrated', documentId: document.id, relativePath: targetRelative, assetCount: assets.files.length }
  }

  _assertWritableDocument(goalId, nodeId, documentId) {
    const repository = this._repo()
    const use = repository.getPrimaryDocument(goalId, nodeId)
    if (!use || use.id !== documentId) throw new Error('文档未关联到当前学习节点')
    const usages = repository.listDocumentUsages(documentId)
    if (use.created_goal_id !== goalId || use.created_node_id !== nodeId || usages.length !== 1) {
      throw new Error('被多个位置引用的讲义为只读；请为当前目标新建独立讲义')
    }
    return use
  }

  async importDocumentAsset(goalId, nodeId, documentId, sourcePath) {
    this._assertWritableDocument(goalId, nodeId, documentId)
    if (!sourcePath || typeof sourcePath !== 'string') throw new Error('没有选择图片文件')
    const extension = path.extname(sourcePath).toLowerCase()
    if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(extension)) throw new Error('图片格式不受支持')
    const sourceStat = await fs.stat(sourcePath)
    if (!sourceStat.isFile() || sourceStat.size <= 0 || sourceStat.size > 8 * 1024 * 1024) throw new Error('图片不可读取或超过 8MB')
    const bytes = await fs.readFile(sourcePath)
    return this._writeDocumentImage(goalId, nodeId, bytes, extension, path.basename(sourcePath))
  }

  async _writeDocumentImage(goalId, nodeId, bytes, extension, fileName) {
    if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new Error('图片不可读取或超过 8MB')
    if (!validRasterImage(bytes, extension)) throw new Error('图片内容与文件类型不匹配')
    const assetName = `${crypto.randomUUID()}${extension}`
    const targetPath = this._resolveAsset(goalId, nodeId, assetName)
    await this._writeNewPath(targetPath, bytes)
    return {
      fileName,
      markdownPath: `assets/${safeSegment(nodeId)}/${assetName}`,
      sizeBytes: bytes.length,
    }
  }

  async importDocumentAssets(goalId, nodeId, documentId, sourcePaths = []) {
    if (!Array.isArray(sourcePaths) || sourcePaths.length < 1 || sourcePaths.length > 8) {
      throw new Error('每次请选择 1 到 8 张图片')
    }
    this._assertWritableDocument(goalId, nodeId, documentId)
    const paths = [...new Set(sourcePaths.filter(value => typeof value === 'string' && value))]
    if (paths.length !== sourcePaths.length) throw new Error('图片选择列表无效或包含重复文件')
    let totalBytes = 0
    for (const sourcePath of paths) {
      const extension = path.extname(sourcePath).toLowerCase()
      if (!['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(extension)) throw new Error('图片格式不受支持')
      const stat = await fs.stat(sourcePath)
      if (!stat.isFile() || stat.size <= 0 || stat.size > 8 * 1024 * 1024) throw new Error('图片不可读取或单张超过 8MB')
      totalBytes += stat.size
      if (totalBytes > 20 * 1024 * 1024) throw new Error('每次导入图片合计不能超过 20MB')
    }
    const assets = [], errors = []
    for (const sourcePath of paths) {
      try { assets.push(await this.importDocumentAsset(goalId, nodeId, documentId, sourcePath)) }
      catch (error) { errors.push({ fileName: path.basename(sourcePath), message: error?.message || '导入图片失败' }) }
    }
    if (!assets.length && errors.length) throw new Error(errors.map(item => `${item.fileName}：${item.message}`).join('；'))
    return { assets, errors }
  }

  async importDocumentClipboardImages(goalId, nodeId, documentId, images = []) {
    if (!Array.isArray(images) || images.length < 1 || images.length > 8) {
      throw new Error('每次最多粘贴 8 张图片')
    }
    const repository = this._repo()
    const root = this._docsRoot()
    if (documentId) {
      const use = this._assertWritableDocument(goalId, nodeId, documentId)
      if (use.status === 'missing' || !await exists(this._resolve(use.relative_path))) throw new Error('讲义文件缺失，无法插入图片')
    } else if (repository.getNode(nodeId)?.goal_id !== goalId || repository.getPrimaryDocument(goalId, nodeId)) {
      throw new Error('请重新打开当前讲义后再粘贴图片')
    }

    const extensionForMime = {
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/webp': '.webp',
      'image/gif': '.gif',
    }
    let totalBytes = 0
    const prepared = images.map(image => {
      const mimeType = String(image?.mimeType || '').toLowerCase()
      if (!Object.hasOwn(extensionForMime, mimeType)) throw new Error('仅支持粘贴 PNG、JPG、WebP 或 GIF 图片')
      const extension = extensionForMime[mimeType]
      if (!(image.bytes instanceof Uint8Array)) throw new Error('剪贴板图片数据无效')
      if (!image.bytes.length || image.bytes.length > 8 * 1024 * 1024) throw new Error('图片不可读取或超过 8MB')
      totalBytes += image.bytes.length
      if (totalBytes > 20 * 1024 * 1024) throw new Error('每次粘贴图片合计不能超过 20MB')
      const bytes = Buffer.from(image.bytes)
      if (!validRasterImage(bytes, extension)) throw new Error('剪贴板图片内容与图片类型不匹配')
      const inputName = path.basename(String(image.fileName || '').replace(/\\/g, '/')).replace(/[\x00-\x1f]/g, '').trim().slice(0, 120)
      const fileName = inputName || `剪贴板图片${extension}`
      return { bytes, extension, fileName }
    })

    const assets = []
    for (const image of prepared) {
      if (this._repo() !== repository || root !== this._docsRoot()) throw new Error('工作区已切换，请重新粘贴图片')
      assets.push(await this._writeDocumentImage(goalId, nodeId, image.bytes, image.extension, image.fileName))
    }
    return { assets, errors: [] }
  }

  async listDocumentAssets(goalId, nodeId, documentId) {
    const repository = this._repo()
    const use = repository.getPrimaryDocument(goalId, nodeId)
    if (!use || use.id !== documentId) throw new Error('文档未关联到当前学习节点')
    const record = await this.getDocument(documentId)
    const { getLearningDocumentImageSources } = await import('../../../src/utils/learningDocumentRenderer.js')
    const referencedSources = new Set(getLearningDocumentImageSources(record.content, ''))
    const directory = path.join(path.dirname(this._resolve(use.relative_path)), 'assets', safeSegment(use.created_node_id))
    await this._assertSafeParent(path.join(directory, 'asset.png'))
    if (!(await exists(directory))) return []
    const entries = await fs.readdir(directory, { withFileTypes: true })
    const assets = []
    for (const entry of entries) {
      if (!entry.isFile() || !/^[A-Za-z0-9_-]{1,100}\.(?:png|jpe?g|webp|gif)$/i.test(entry.name)) continue
      const markdownPath = `assets/${safeSegment(nodeId)}/${entry.name}`
      const filePath = this._resolveAsset(goalId, nodeId, entry.name)
      await this._assertSafeParent(filePath)
      const stat = await fs.lstat(filePath)
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0 || stat.size > 8 * 1024 * 1024) continue
      assets.push({
        fileName: entry.name,
        markdownPath,
        sizeBytes: stat.size,
        referenced: referencedSources.has(markdownPath) || String(record.content || '').includes(entry.name),
      })
    }
    return assets.sort((a, b) => a.fileName.localeCompare(b.fileName))
  }

  async removeDocumentAsset(goalId, nodeId, documentId, assetName) {
    const repository = this._repo()
    const use = repository.getPrimaryDocument(goalId, nodeId)
    if (!use || use.id !== documentId) throw new Error('文档未关联到当前学习节点')
    const usages = repository.listDocumentUsages(documentId)
    if (use.created_goal_id !== goalId || use.created_node_id !== nodeId || usages.length !== 1) {
      throw new Error('被多个位置引用的讲义为只读，不能删除其中的资源')
    }
    const name = String(assetName || '')
    if (!/^[A-Za-z0-9_-]{1,100}\.(?:png|jpe?g|webp|gif)$/i.test(name)) throw new Error('学习图片资源名称无效')
    const record = await this.getDocument(documentId)
    const markdownPath = `assets/${safeSegment(nodeId)}/${name}`
    const { getLearningDocumentImageSources } = await import('../../../src/utils/learningDocumentRenderer.js')
    const referencedSources = getLearningDocumentImageSources(record.content, '')
    if (referencedSources.includes(markdownPath) || String(record.content || '').includes(name)) {
      throw new Error('该图片仍被讲义正文引用，请先移除正文中的图片链接')
    }
    const filePath = this._resolveAsset(goalId, nodeId, name)
    await this._assertSafeParent(filePath)
    const stat = await fs.lstat(filePath)
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('学习图片资源不是普通文件')
    await fs.unlink(filePath)
    return { success: true, markdownPath }
  }

  async _replace(relativePath, content, expectedHash) {
    const filePath = this._resolve(relativePath)
    await this._assertSafeParent(filePath)
    const current = await fs.readFile(filePath, 'utf8')
    if (digest(current) !== expectedHash) throw new Error('讲义文件已在其他位置修改，请重新读取后再保存')
    const tempPath = path.join(path.dirname(filePath), `.learning-doc-${crypto.randomUUID()}.tmp`)
    try {
      await fs.writeFile(tempPath, content, { encoding: 'utf8', flag: 'wx' })
      const latest = await fs.readFile(filePath, 'utf8')
      if (digest(latest) !== expectedHash) throw new Error('讲义文件已在其他位置修改，请重新读取后再保存')
      await fs.rename(tempPath, filePath)
    } finally {
      await fs.rm(tempPath, { force: true }).catch(() => {})
    }
    return filePath
  }

  async _documentContent(document) {
    if (!document) return null
    try {
      const content = await this._readFile(document.relative_path)
      const actualHash = digest(content)
      if (actualHash !== document.content_hash) {
        const updated = this._repo().updateLearningDocument(document.id, { contentHash: actualHash, status: 'available' })
        return { document: { ...updated, externallyModified: true }, content, hash: actualHash }
      }
      if (document.status !== 'available') this._repo().setLearningDocumentStatus(document.id, 'available')
      return { document: { ...document, status: 'available' }, content, hash: actualHash }
    } catch (error) {
      if (error.code === 'ENOENT') this._repo().setLearningDocumentStatus(document.id, 'missing')
      throw error
    }
  }

  async readNode(goalId, nodeId) {
    const node = this._repo().getNode(nodeId)
    if (!node || node.goal_id !== goalId) throw new Error('节点不属于当前学习目标')
    const document = this._repo().getPrimaryDocument?.(goalId, nodeId) || null
    if (!document) return { lecture: String(node.lecture || ''), documentId: '', lectureHash: '', documentMissing: false, legacyLecture: !!node.lecture }
    try {
      const result = await this._documentContent(document)
      return { lecture: result.content, documentId: result.document.id, lectureHash: result.hash,
        documentMissing: false, documentExternallyModified: !!result.document.externallyModified }
    } catch (error) {
      if (error.code === 'ENOENT') return { lecture: '', documentId: document.id, lectureHash: document.content_hash, documentMissing: true }
      throw error
    }
  }

  async getDocument(documentId) {
    const document = this._repo().getDocument(documentId)
    if (!document) throw new Error('学习文档不存在')
    const result = await this._documentContent(document)
    const usages = this._repo().listDocumentUsages(documentId)
    return { ...result.document, documentId: result.document.id, content: result.content, content_hash: result.hash,
      usage_count: usages.length, missing: false, usages }
  }

  listMetadataForGoal(goalId) {
    if (!this._repo().getGoal(goalId)) throw new Error('学习目标不存在')
    return this._repo().listDocumentsForGoal(goalId).map(item => ({
      id: item.id, documentId: item.id, goal_id: goalId, node_id: item.node_id, use_type: item.use_type,
      node_title: item.node_title, relative_path: item.relative_path, content_hash: item.content_hash,
      revision_count: item.revision_count, status: item.status, missing: item.status === 'missing',
      created_goal_id: item.created_goal_id, created_node_id: item.created_node_id, usage_count: item.usage_count,
    }))
  }

  async getDocumentAssetDataUrl(goalId, documentId, source) {
    const repository = this._repo()
    const document = repository.getDocument(documentId)
    if (!document || !repository.listDocumentUsages(documentId).some(item => item.goal_id === goalId)) {
      throw new Error('学习文档未关联到当前目标')
    }
    const value = String(source || '').slice(0, 1200)
    if (/^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(value) && value.length <= 11 * 1024 * 1024) return value
    return this._resolveImageDataUrl(document, value)
  }

  async _resolveImageDataUrl(document, source) {
    const decoded = (() => { try { return decodeURIComponent(String(source || '')) } catch { return '' } })()
    if (!decoded || /[?#\\\0-\x1f]/.test(decoded) || /^[a-z][a-z0-9+.-]*:/i.test(decoded) || decoded.startsWith('/')) return ''
    const relative = path.posix.normalize(path.posix.join(path.posix.dirname(document.relative_path), decoded))
    const match = relative.match(/^(?:docs\/)?learning-space\/([A-Za-z0-9_-]+)\/assets\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+\.(?:png|jpe?g|webp|gif))$/i)
    if (!match || match[1] !== safeSegment(document.created_goal_id) || match[2] !== safeSegment(document.created_node_id)) return ''
    const filePath = path.resolve(this._workspaceRoot(), ...relative.split('/'))
    if (!isWithin(this._workspaceRoot(), filePath)) return ''
    try {
      await this._assertSafeParent(filePath)
      const realWorkspace = await fs.realpath(this._workspaceRoot())
      const realFile = await fs.realpath(filePath)
      if (!isWithin(realWorkspace, realFile)) return ''
      const stat = await fs.stat(realFile)
      if (!stat.isFile() || stat.size <= 0 || stat.size > 8 * 1024 * 1024) return ''
      const contentType = ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' })[path.extname(realFile).toLowerCase()]
      if (!contentType) return ''
      const bytes = await fs.readFile(realFile)
      if (!validRasterImage(bytes, path.extname(realFile).toLowerCase())) return ''
      return `data:${contentType};base64,${bytes.toString('base64')}`
    } catch { return '' }
  }

  async saveDocument(goalId, nodeId, documentId, content, expectedHash) {
    const repository = this._repo()
    const use = this._assertWritableDocument(goalId, nodeId, documentId)
    if (!expectedHash || expectedHash !== use.content_hash) throw new Error('讲义状态已变化，请重新读取后再保存')
    const body = lectureBody(content)
    await this._replace(use.relative_path, body, expectedHash)
    const updated = repository.updateLearningDocument(documentId, { contentHash: digest(body), status: 'available' })
    return { ...updated, content: body }
  }

  async listForGoal(goalId) {
    if (!this._repo().getGoal(goalId)) throw new Error('学习目标不存在')
    return Promise.all(this._repo().listDocumentsForGoal(goalId).map(async item => {
      try {
        const result = await this._documentContent(item)
        return { ...result.document, documentId: result.document.id, node_id: item.node_id, node_title: item.node_title, content: result.content,
          missing: result.document.status === 'missing' }
      } catch (error) {
        if (error.code === 'ENOENT') return { ...item, documentId: item.id, status: 'missing', missing: true, content: '' }
        throw error
      }
    }))
  }

  async _register(goalId, nodeId, relativePath, content) {
    return this._repo().registerLearningDocument({
      id: `ldoc_${crypto.randomUUID()}`, goalId, nodeId, relativePath, contentHash: digest(content),
    })
  }

  async migrateLegacyNode(goalId, nodeId) {
    const node = this._repo().getNode(nodeId)
    if (!node || node.goal_id !== goalId) throw new Error('节点不属于当前学习目标')
    if (this._repo().getPrimaryDocument(goalId, nodeId)) return { status: 'already_migrated', nodeId }
    const content = String(node.lecture || '')
    if (!content) return { status: 'empty', nodeId }
    const relativePath = this._relative(goalId, nodeId)
    const filePath = this._resolve(relativePath)
    let written = false
    if (await exists(filePath)) {
      await this._assertSafeParent(filePath)
      const existing = await fs.readFile(filePath, 'utf8')
      if (existing !== content) return { status: 'conflict', nodeId, relativePath }
    } else {
      await this._writeNew(relativePath, content)
      written = true
    }
    try {
      const document = this._repo().registerLearningDocument({
        id: `ldoc_${crypto.createHash('sha256').update(`${goalId}\0${nodeId}`).digest('hex').slice(0, 32)}`,
        goalId, nodeId, relativePath, contentHash: digest(content),
      })
      return { status: 'migrated', nodeId, documentId: document.id, relativePath }
    } catch (error) {
      // A matching file is retained for an idempotent retry. Never remove a pre-existing file.
      if (written) error.recoverableDocumentFile = relativePath
      throw error
    }
  }

  async initialize() {
    const root = this.workDir?.getRootPath?.()
    if (!root) return { migrated: 0, documentsMigrated: 0, empty: 0, conflicts: [], errors: [], skipped: true }
    const report = { migrated: 0, documentsMigrated: 0, empty: 0, conflicts: [], errors: [] }
    for (const document of this._repo().listLearningDocuments()) {
      if (!String(document.relative_path || '').replace(/\\/g, '/').startsWith('docs/learning-space/')) continue
      try {
        const result = await this._migrateLegacyDocument(document)
        if (result.status === 'migrated') {
          report.migrated++
          report.documentsMigrated++
        } else if (result.status === 'conflict') report.conflicts.push(result)
      } catch (error) { report.errors.push({ documentId: document.id, message: error.message }) }
    }
    for (const goal of this._repo().listGoals()) {
      for (const node of this._repo().listNodes(goal.id)) {
        if (this._repo().getPrimaryDocument(goal.id, node.id) || !node.lecture) continue
        try {
          const result = await this.migrateLegacyNode(goal.id, node.id)
          if (result.status === 'migrated') report.migrated++
          else if (result.status === 'conflict') report.conflicts.push(result)
          else if (result.status === 'empty') report.empty++
        } catch (error) { report.errors.push({ nodeId: node.id, message: error.message }) }
      }
    }
    return report
  }

  countLegacyLectures() {
    return this.countMigrationCandidates()
  }

  countMigrationCandidates() {
    const row = this._repo().db?.prepare?.(`SELECT
      (SELECT COUNT(*) FROM learning_nodes WHERE lecture <> '') +
      (SELECT COUNT(*) FROM learning_documents WHERE relative_path LIKE 'docs/learning-space/%') AS count`)?.get?.()
    return Number(row?.count || 0)
  }

  async saveNodeLecture(goalId, nodeId, content, { expectedHash = '' } = {}) {
    const node = this._repo().getNode(nodeId)
    if (!node || node.goal_id !== goalId) throw new Error('节点不属于当前学习目标')
    const body = lectureBody(content)
    const current = this._repo().getPrimaryDocument(goalId, nodeId)
    if (current) {
      if (!expectedHash || expectedHash !== current.content_hash) throw new Error('讲义状态已变化，请重新读取后再保存')
      await this._replace(current.relative_path, body, expectedHash)
      this._repo().updateLearningDocument(current.id, { contentHash: digest(body), status: 'available' })
      return { documentId: current.id, lecture: body, lectureHash: digest(body) }
    }
    if (!body) return { documentId: '', lecture: '', lectureHash: '' }
    const relativePath = this._relative(goalId, nodeId)
    const filePath = this._resolve(relativePath)
    let createdFile = false
    if (await exists(filePath)) {
      await this._assertSafeParent(filePath)
      if (await fs.readFile(filePath, 'utf8') !== body) throw new Error('学习文档目标文件已存在且内容不同，未覆盖现有文件')
    } else {
      await this._writeNew(relativePath, body)
      createdFile = true
    }
    try {
      const document = await this._register(goalId, nodeId, relativePath, body)
      return { documentId: document.id, lecture: body, lectureHash: digest(body) }
    } catch (error) {
      if (createdFile) error.recoverableDocumentFile = relativePath
      throw error
    }
  }

  async linkToNode(goalId, nodeId, documentId) {
    const document = this._repo().getDocument(documentId)
    if (!document) throw new Error('学习文档不存在')
    await this.getDocument(documentId)
    return this._repo().linkLearningDocument(goalId, nodeId, documentId)
  }

  async audit() {
    const unresolved = []
    for (const goal of this._repo().listGoals()) for (const node of this._repo().listNodes(goal.id)) {
      const doc = this._repo().getPrimaryDocument(goal.id, node.id)
      if (!doc && node.lecture) unresolved.push({ goalId: goal.id, nodeId: node.id, status: 'legacy_unmigrated' })
      if (doc) {
        try {
          const content = await this._readFile(doc.relative_path)
          if (digest(content) !== doc.content_hash) unresolved.push({ goalId: goal.id, nodeId: node.id, documentId: doc.id, status: 'hash_mismatch' })
        } catch (error) {
          unresolved.push({ goalId: goal.id, nodeId: node.id, documentId: doc.id, status: error.code === 'ENOENT' ? 'missing_file' : 'unreadable', message: error.message })
        }
      }
    }
    return { ok: unresolved.length === 0, unresolved }
  }
}
