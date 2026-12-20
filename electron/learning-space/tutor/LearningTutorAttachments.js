import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { text, IMAGE_EXTENSIONS, MAX_IMAGE_BYTES, MAX_IMAGES } from './tutorShared.js'

const IMAGE_MIMES = new Set(Object.keys(IMAGE_EXTENSIONS))

export class LearningTutorAttachments {
  constructor(space) { this.space = space }

  pathFor(attachmentId, mimeType) {
    const space = this.space
    const extension = IMAGE_EXTENSIONS[mimeType]
    if (!extension) throw new Error('不支持的图片格式，请使用 PNG、JPEG、WebP、GIF 或 BMP。')
    const docs = space.workDir?.getDocsPath?.()
    if (!docs) throw new Error('请先配置当前工作区，再添加图片附件。')
    return path.join(docs, '.learning-space', 'attachments', `${attachmentId}${extension}`)
  }
  async read(goalId, attachmentId) {
    const space = this.space
    const goal = space._goal(goalId)
    const row = space._repo().getAttachment(goal.id, text(attachmentId, 160))
    if (!row) throw new Error('图片附件不存在或已从当前目标移除。')
    space._repo().getSession(goal.id, row.conversation_id)
    const filePath = this.pathFor(row.id, row.mime_type)
    const validated = space.sources._file(filePath)
    const stat = await fs.stat(validated.realPath)
    if (stat.size !== row.size_bytes || stat.size > MAX_IMAGE_BYTES) throw new Error('图片附件已变化或超过允许大小，请重新添加。')
    const data = await fs.readFile(validated.realPath)
    return { id: row.id, name: row.name, mimeType: row.mime_type, sizeBytes: row.size_bytes, dataUrl: `data:${row.mime_type};base64,${data.toString('base64')}` }
  }
  async persist(goal, conversationId, messageId, input = []) {
    const space = this.space
    if (!Array.isArray(input) || input.length > MAX_IMAGES) throw new Error(`每条消息最多可添加 ${MAX_IMAGES} 张图片。`)
    const prepared = []
    let total = 0
    for (const item of input) {
      const match = String(item?.dataUrl || '').match(/^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i)
      if (!match || !IMAGE_MIMES.has(match[1].toLowerCase())) throw new Error('图片格式无效，请重新粘贴或选择 PNG、JPEG、WebP、GIF 或 BMP 图片。')
      const mimeType = match[1].toLowerCase()
      const data = Buffer.from(match[2].replace(/\s/g, ''), 'base64')
      if (!data.length || data.length > MAX_IMAGE_BYTES) throw new Error('单张图片不能超过 10MB，请压缩后重试。')
      total += data.length
      if (total > MAX_IMAGE_BYTES * 2) throw new Error('本轮图片合计不能超过 20MB，请减少图片后重试。')
      prepared.push({ id: `attachment_${crypto.randomUUID()}`, name: text(item.name, 400) || '粘贴图片', mimeType, data })
    }
    const rows = []
    for (const item of prepared) {
      const destination = this.pathFor(item.id, item.mimeType)
      await fs.mkdir(path.dirname(destination), { recursive: true })
      await fs.writeFile(destination, item.data, { flag: 'wx' })
      rows.push({ id: item.id, name: item.name, mime_type: item.mimeType, size_bytes: item.data.length, conversation_id: conversationId })
    }
    return { rows, prepared }
  }

  async collect(goal, nodeId, history, messageId, saved, modelHasVision, assertActive) {
    const space = this.space
    const candidates = saved.rows.map(row => ({ ...row, message_id: messageId }))
    for (const message of [...history].reverse()) {
      if (message.id === messageId || message.role !== 'user' || (message.status && message.status !== 'completed')) continue
      const scope = message.meta?.learningSpace
      if (scope?.goalId !== goal.id || (scope.nodeId || '') !== nodeId) continue
      for (const row of space._repo().listAttachments?.(message.id) || []) {
        if (row.conversation_id === goal.conversation_id) candidates.push({ ...row, message_id: message.id })
      }
    }
    const byMessage = new Map(), rows = []
    let bytes = 0
    for (const row of candidates) {
      assertActive()
      if (rows.length >= MAX_IMAGES || bytes + row.size_bytes > MAX_IMAGE_BYTES * 2 || rows.some(item => item.id === row.id)) continue
      if (modelHasVision) {
        const prepared = saved.prepared.find(item => item.id === row.id)
        let image
        if (prepared) image = { name: row.name, mime: row.mime_type, dataUrl: `data:${row.mime_type};base64,${prepared.data.toString('base64')}` }
        else {
          try {
            const content = await this.read(goal.id, row.id)
            image = { name: row.name, mime: content.mimeType, dataUrl: content.dataUrl }
          } catch {
            assertActive()
            continue // An old missing image must not block a new text question.
          }
        }
        const attached = byMessage.get(row.message_id) || []
        attached.push(image)
        byMessage.set(row.message_id, attached)
      }
      assertActive()
      rows.push(row)
      bytes += row.size_bytes
    }
    return { rows, byMessage }
  }
}
