// 与 LearningSpaceService 的限制保持一致，在发送前给出具体原因；主进程保存图片时仍会再次校验。
export const TUTOR_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp'])
export const MAX_TUTOR_IMAGES = 8
export const MAX_TUTOR_IMAGE_BYTES = 10 * 1024 * 1024
export const MAX_TUTOR_TOTAL_BYTES = 20 * 1024 * 1024

let serial = 0
export function tutorAttachmentId(prefix = 'draft') {
  serial += 1
  return `${prefix}_${Date.now().toString(36)}_${serial.toString(36)}`
}

export function formatAttachmentSize(bytes) {
  const size = Number(bytes) || 0
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

export function addTutorAttachments(current = [], incoming = []) {
  const attachments = [...current]
  const ids = new Set(attachments.map(item => item.id))
  const problems = []
  let overCount = 0
  let total = attachments.reduce((sum, item) => sum + (Number(item.sizeBytes) || 0), 0)
  for (const item of incoming) {
    const name = String(item?.name || '图片')
    const size = Number(item?.sizeBytes) || 0
    if (!item || !TUTOR_IMAGE_TYPES.has(String(item.mimeType || '').toLowerCase())) problems.push(`「${name}」不是 PNG、JPEG、WebP、GIF 或 BMP 图片`)
    else if (size > MAX_TUTOR_IMAGE_BYTES) problems.push(`「${name}」超过 10MB，请压缩后再添加`)
    else if (!String(item.dataUrl || '').startsWith('data:image/')) problems.push(`「${name}」读取失败，请重新选择或粘贴`)
    else if (attachments.length >= MAX_TUTOR_IMAGES) overCount += 1
    else if (total + size > MAX_TUTOR_TOTAL_BYTES) problems.push(`加入「${name}」后合计会超过 20MB，未添加`)
    else {
      const id = item.id && !ids.has(item.id) ? item.id : tutorAttachmentId()
      ids.add(id)
      attachments.push({ id, name, mimeType: String(item.mimeType).toLowerCase(), sizeBytes: size, dataUrl: item.dataUrl })
      total += size
    }
  }
  if (overCount) problems.push(`每条消息最多 ${MAX_TUTOR_IMAGES} 张图片，另有 ${overCount} 张没有添加`)
  const error = problems.length > 3 ? `${problems.slice(0, 3).join('；')}；另有 ${problems.length - 3} 个问题` : problems.join('；')
  return { attachments, error: error ? `${error}。` : '' }
}

export function readImageFile(file) {
  return new Promise(resolve => {
    const base = { id: tutorAttachmentId('paste'), name: file.name || '粘贴图片', mimeType: file.type, sizeBytes: file.size, dataUrl: '' }
    // 格式不支持或超过大小的文件不读取内容，由 addTutorAttachments 给出原因。
    if (!TUTOR_IMAGE_TYPES.has(String(file.type).toLowerCase()) || file.size > MAX_TUTOR_IMAGE_BYTES) { resolve(base); return }
    const reader = new FileReader()
    reader.onload = () => resolve({ ...base, dataUrl: typeof reader.result === 'string' ? reader.result : '' })
    reader.onerror = () => resolve(base)
    reader.readAsDataURL(file)
  })
}
