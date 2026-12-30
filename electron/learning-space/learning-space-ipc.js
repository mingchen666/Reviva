import { BrowserWindow, dialog, ipcMain } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { learningDocumentExtensions } from './sources/LearningSourceService.js'
import { tutorMessageLimitError } from '../../src/views/learning-space/utils/tutorMessageLimits.js'

const string = (value, max = 200000) => typeof value === 'string' ? value.slice(0, max) : String(value ?? '').slice(0, max)

export function registerLearningSpaceIpc(ipc = ipcMain, service) {
  const handle = (channel, fn) => ipc.handle(channel, async (_event, ...args) => fn(...args))
  const pendingPaths = new Map()
  const pendingPreparations = new Map()
  handle('learningSpace:list', () => service.list())
  handle('learningSpace:get', goalId => service.get(string(goalId, 120)))
  handle('learningSpace:getMessages', (goalId, options) => service.getMessages(string(goalId, 120), options))
  handle('learningSpace:createSession', (goalId, title) => service.createSession(string(goalId, 120), title === undefined ? '新对话' : string(title, 160)))
  handle('learningSpace:switchSession', (goalId, conversationId) => service.switchSession(string(goalId, 120), string(conversationId, 160)))
  handle('learningSpace:renameSession', (goalId, conversationId, title) => service.renameSession(string(goalId, 120), string(conversationId, 160), string(title, 160)))
  handle('learningSpace:archiveSession', (goalId, conversationId, archived) => service.archiveSession(string(goalId, 120), string(conversationId, 160), archived))
  handle('learningSpace:sourceStatus', goalId => service.sourceStatus(string(goalId, 120)))
  handle('learningSpace:listKnowledgeBases', sourceId => service.listKnowledgeBases(string(sourceId, 160)))
  handle('learningSpace:readSource', (goalId, request) => service.readSource(string(goalId, 120), request || {}))
  handle('learningSpace:createGoal', data => service.createGoal(data || {}))
  handle('learningSpace:updateGoal', (goalId, patch) => service.updateGoal(string(goalId, 120), patch || {}))
  handle('learningSpace:deleteGoal', goalId => service.deleteGoal(string(goalId, 120)))
  handle('learningSpace:searchConcepts', (goalId, query, limit) => service.searchConcepts(string(goalId, 120), string(query, 240), limit))
  handle('learningSpace:getDocument', documentId => service.getDocument(string(documentId, 160)))
  handle('learningSpace:getDocumentAsset', (goalId, documentId, source) => service.getDocumentAssetDataUrl(string(goalId, 120), string(documentId, 160), string(source, 1200)))
  handle('learningSpace:listDocuments', goalId => service.listDocuments(string(goalId, 120)))
  handle('learningSpace:listDocumentAssets', (goalId, nodeId, documentId) => service.listDocumentAssets(string(goalId, 120), string(nodeId, 120), string(documentId, 160)))
  handle('learningSpace:removeDocumentAsset', (goalId, nodeId, documentId, assetName) => service.removeDocumentAsset(string(goalId, 120), string(nodeId, 120), string(documentId, 160), string(assetName, 120)))
  handle('learningSpace:saveDocument', (goalId, nodeId, documentId, content, expectedHash) => {
    if (typeof content !== 'string' || content.length > 20000) throw new Error('讲义正文须为不超过 20000 字符的文本')
    return service.saveDocument(string(goalId, 120), string(nodeId, 120), string(documentId, 160), content, string(expectedHash, 128))
  })
  handle('learningSpace:importDocumentClipboardImages', (goalId, nodeId, documentId, images) => {
    if (!Array.isArray(images) || !images.length || images.length > 8) throw new Error('剪贴板图片列表无效')
    return service.importDocumentClipboardImages(string(goalId, 120), string(nodeId, 120), string(documentId, 160), images)
  })
  ipc.handle('learningSpace:importDocumentAsset', async (event, goalId, nodeId, documentId) => {
    const owner = BrowserWindow.fromWebContents(event.sender)
    const options = {
      title: '插入学习讲义图片',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
    }
    const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options)
    if (result.canceled || !result.filePaths.length) return { canceled: true }
    if (result.filePaths.length > 8) throw new Error('每次最多选择 8 张图片。')
    return service.importDocumentAssets(string(goalId, 120), string(nodeId, 120), string(documentId, 160), result.filePaths)
  })
  handle('learningSpace:linkDocument', (goalId, nodeId, documentId) => service.linkDocument(string(goalId, 120), string(nodeId, 120), string(documentId, 160)))
  handle('learningSpace:createNode', (goalId, data) => service.createNode(string(goalId, 120), data || {}))
  handle('learningSpace:savePathDraft', (goalId, nodes, confirmation) => service.savePathDraft(string(goalId, 120), nodes, confirmation))
  handle('learningSpace:updateNode', (goalId, nodeId, patch) => service.updateNode(string(goalId, 120), string(nodeId, 120), patch || {}))
  handle('learningSpace:deleteNode', (goalId, nodeId) => service.deleteNode(string(goalId, 120), string(nodeId, 120)))
  handle('learningSpace:reorderNodes', (goalId, ids) => service.reorderNodes(string(goalId, 120), Array.isArray(ids) ? ids : []))
  handle('learningSpace:addEdge', (goalId, from, to) => service.addEdge(string(goalId, 120), string(from, 120), string(to, 120)))
  handle('learningSpace:removeEdge', (goalId, from, to) => service.removeEdge(string(goalId, 120), string(from, 120), string(to, 120)))
  handle('learningSpace:listNotes', (goalId, nodeId) => service.listNotes(string(goalId, 120), string(nodeId, 120)))
  handle('learningSpace:listNoteFolders', goalId => service.listNoteFolders(string(goalId, 120)))
  handle('learningSpace:createNoteFolder', (goalId, data) => service.createNoteFolder(string(goalId, 120), data))
  handle('learningSpace:saveNote', (goalId, nodeId, data) => service.saveNote(string(goalId, 120), string(nodeId, 120), data || {}))
  handle('learningSpace:createQuiz', (goalId, nodeId, questions) => service.createQuiz(string(goalId, 120), string(nodeId, 120), questions))
  handle('learningSpace:submitQuiz', input => service.submitQuiz(input || {}))
  handle('learningSpace:listAttempts', (goalId, nodeId) => service.listAttempts(string(goalId, 120), string(nodeId, 120)))
  handle('learningSpace:listReviewItems', (goalId, options) => service.listReviewItems(string(goalId, 120), options || {}))
  handle('learningSpace:updateReviewItem', (goalId, itemId, patch) => service.updateReviewItem(string(goalId, 120), string(itemId, 160), patch || {}))
  handle('learningSpace:confirmReviewList', (goalId, input) => service.confirmReviewList(string(goalId, 120), input || {}))
  handle('learningSpace:readAttachment', (goalId, attachmentId) => service.readAttachment(string(goalId, 120), string(attachmentId, 160)))
  handle('learningSpace:pickImages', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择要发给学习导师的图片',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
    })
    if (result.canceled) return []
    if (result.filePaths.length > 8) throw new Error('每次最多选择 8 张图片。')
    const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp' }
    const output = []
    let total = 0
    for (const filePath of result.filePaths) {
      const stat = await fs.stat(filePath)
      if (!stat.isFile() || stat.size <= 0 || stat.size > 10 * 1024 * 1024) throw new Error(`${path.basename(filePath)} 无法读取或超过 10MB。`)
      total += stat.size
      if (total > 20 * 1024 * 1024) throw new Error('选择的图片合计不能超过 20MB。')
      const contentType = mime[path.extname(filePath).toLowerCase()]
      if (!contentType) throw new Error(`${path.basename(filePath)} 不是支持的图片格式。`)
      const data = await fs.readFile(filePath)
      output.push({ id: `draft_${Date.now()}_${output.length}`, name: path.basename(filePath), mimeType: contentType, sizeBytes: data.length, dataUrl: `data:${contentType};base64,${data.toString('base64')}` })
    }
    return output
  })
  handle('learningSpace:updateUserMessage', (goalId, messageId, content) => {
    const next = String(content ?? '').trim()
    const messageLimitError = tutorMessageLimitError(next)
    if (messageLimitError) throw new Error(messageLimitError)
    return service.updateUserMessage(string(goalId, 120), string(messageId, 160), next)
  })
  handle('learningSpace:deleteMessage', (goalId, messageId) => service.deleteMessage(string(goalId, 120), string(messageId, 160)))
  handle('learningSpace:listAgents', () => service.listAgents())
  handle('learningSpace:listSourceOptions', () => service.listSourceOptions())
  handle('learningSpace:sourceChapters', (source, request) => service.sourceChapters(source, request || {}))
  ipc.handle('learningSpace:importSourceDocuments', (event, remaining) => {
    const limit = Math.min(30, Math.trunc(Number(remaining) || 0))
    if (limit <= 0) throw new Error('关联资料最多 30 项。')
    return service.importSourceDocuments(async () => {
      const owner = BrowserWindow.fromWebContents(event.sender)
      const options = {
        title: '导入学习资料',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: '学习文档', extensions: learningDocumentExtensions }],
      }
      const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options)
      return result.canceled ? [] : result.filePaths
    }, limit)
  })
  handle('learningSpace:recordEvidence', (goalId, nodeId, input) => service.recordEvidence(string(goalId, 120), string(nodeId, 120), input || {}))
  handle('learningSpace:chat', input => service.chat(input || {}))
  ipc.handle('learningSpace:preparePath', async (event, input = {}) => {
    const sender = event.sender
    const requestId = string(input?.requestId, 120)
    const key = `${sender.id}:${requestId}`
    if (pendingPreparations.has(key)) throw new Error('学习需求正在整理。')
    const controller = new AbortController()
    const abort = () => controller.abort()
    let finishCancellation
    const cancelled = new Promise(resolve => { finishCancellation = () => resolve({ cancelled: true }) })
    controller.signal.addEventListener('abort', finishCancellation, { once: true })
    pendingPreparations.set(key, controller)
    sender.once('destroyed', abort)
    try {
      return await Promise.race([service.preparePath(input || {}, { signal: controller.signal }), cancelled])
    } catch (error) {
      if (controller.signal.aborted) return { cancelled: true }
      throw error
    } finally {
      pendingPreparations.delete(key)
      controller.signal.removeEventListener('abort', finishCancellation)
      sender.removeListener('destroyed', abort)
    }
  })
  ipc.handle('learningSpace:cancelPreparation', (event, requestId) => {
    const controller = pendingPreparations.get(`${event.sender.id}:${string(requestId, 120)}`)
    controller?.abort()
    return !!controller
  })
  handle('learningSpace:confirmPath', input => service.confirmPath(input || {}))
  ipc.handle('learningSpace:generatePath', async (event, input = {}) => {
    const requestId = string(input?.requestId, 120)
    const sender = event.sender
    const key = `${sender.id}:${requestId}`
    if (pendingPaths.has(key)) throw new Error('学习路径正在生成。')
    const controller = new AbortController()
    const abort = () => controller.abort()
    let finishCancellation
    const cancelled = new Promise(resolve => { finishCancellation = () => resolve({ cancelled: true }) })
    controller.signal.addEventListener('abort', finishCancellation, { once: true })
    pendingPaths.set(key, controller)
    sender.once('destroyed', abort)
    try {
      const draft = service.generatePath(input || {}, {
        signal: controller.signal,
        onProgress: progress => {
          if (requestId && !controller.signal.aborted && !sender.isDestroyed()) {
            sender.send('learningSpace:pathProgress', { ...progress, requestId, goalId: string(input.goalId, 120) })
          }
        },
      })
      return await Promise.race([draft, cancelled])
    } catch (error) {
      if (controller.signal.aborted) return { cancelled: true }
      throw error
    } finally {
      pendingPaths.delete(key)
      controller.signal.removeEventListener('abort', finishCancellation)
      sender.removeListener('destroyed', abort)
    }
  })
  ipc.handle('learningSpace:cancelPath', (event, requestId) => {
    const controller = pendingPaths.get(`${event.sender.id}:${string(requestId, 120)}`)
    controller?.abort()
    return !!controller
  })
  handle('learningSpace:generateQuiz', input => service.generateQuiz(input || {}))
}
