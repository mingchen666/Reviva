import { computed, reactive } from 'vue'
import { cleanErrorMessage } from '../utils/learningErrors.js'
import { getWorkspaceStorageKey } from '../../../utils/workspaceStorage.js'

export function useLearningDocumentEdits(store, goalId) {
  const states = reactive(new Map())
  const timers = new Map()
  const saves = new Map()
  const pastes = new Map()
  const session = store.sessionId
  const workspace = getWorkspaceStorageKey('learning-space')
  const active = () => session === store.sessionId && workspace === getWorkspaceStorageKey('learning-space')
  const problems = computed(() => [...states.values()].filter(state => state.saveError || state.imageError))

  function forDocument(document) {
    // Metadata arrives before the body. Only a loaded string (including '')
    // can be compared with a retained draft's original text.
    if (!active() || typeof document?.content !== 'string') return null
    const key = document.documentId && document.use_type !== 'primary_lecture' ? document.id : `node:${document.node_id}`
    const stored = document.content
    const missing = document.missing || document.status === 'missing'
    if (!states.has(key)) {
      const cached = store.getLearningDocumentDraft(goalId, document.id)
      states.set(key, {
        key, node_id: document.node_id, title: document.node_title, documentId: document.documentId || '',
        content_hash: document.content_hash || '', content: cached?.content ?? stored, baseContent: cached?.baseContent ?? stored,
        saving: false, composing: false, importing: false, imageError: '',
        saveError: cached ? '上次修改未保存。' : '',
      })
    }
    const state = states.get(key)
    if (state.saving) return state
    if (state.content === state.baseContent) {
      state.content = state.baseContent = stored
      state.content_hash = document.content_hash || ''
      state.documentId = document.documentId || ''
    } else if (missing || stored !== state.baseContent || state.documentId !== (document.documentId || '')) {
      state.content_hash = ''
      state.saveError = '原文件已变化，请先保留你的修改。'
    } else if (!state.content_hash && document.content_hash) {
      state.content_hash = document.content_hash
      state.saveError = '上次修改未保存。'
    }
    return state
  }

  function remember(state) {
    if (active()) store.setLearningDocumentDraft(goalId, state.documentId || state.key, state)
  }

  function cancelTimer(state) {
    clearTimeout(timers.get(state))
    timers.delete(state)
  }

  function edit(state, content, composing = false) {
    cancelTimer(state)
    state.content = content
    state.composing = composing
    state.saveError = ''
    remember(state)
    if (!composing && state.content !== state.baseContent) {
      timers.set(state, setTimeout(() => save(state), 700))
    }
  }

  async function write(state) {
    state.saving = true
    state.saveError = ''
    try {
      while (state.content !== state.baseContent && !state.composing && active()) {
        cancelTimer(state)
        const content = state.content
        if (state.documentId && !state.content_hash) throw new Error('原文件已变化，请先保留你的修改。')
        if (content.length > 20000) throw new Error('讲义超过 20000 字符，请缩短后再保存。')
        const previousKey = state.documentId || state.key
        const updated = await store.saveLearningDocument(goalId, state, content)
        if (!active()) return
        if (previousKey !== updated.id) store.setLearningDocumentDraft(goalId, previousKey, null)
        state.documentId = updated.id
        state.content_hash = updated.content_hash
        state.baseContent = content
        remember(state)
      }
    } catch (cause) {
      cancelTimer(state)
      if (state.content !== state.baseContent) state.saveError = cleanErrorMessage(cause, '讲义保存失败。')
    } finally {
      state.saving = false
    }
  }

  function save(state) {
    if (!state || !active()) return
    cancelTimer(state)
    if (saves.has(state)) return saves.get(state)
    if (state.composing || state.content === state.baseContent) return
    const job = write(state).finally(() => saves.delete(state))
    saves.set(state, job)
    return job
  }

  async function insertImages(state, files, start, end) {
    state.importing = true
    state.imageError = ''
    const source = state.content
    try {
      if (!store.api.importDocumentClipboardImages) throw new Error('示例讲义不支持粘贴本地图片。')
      if (files.some(file => !/^image\/(png|jpe?g|webp|gif)$/i.test(file.type))) throw new Error('支持 PNG、JPG、WebP 和 GIF 图片。')
      if (files.length > 8 || files.some(file => !file.size || file.size > 8 * 1024 * 1024)
        || files.reduce((sum, file) => sum + file.size, 0) > 20 * 1024 * 1024) {
        throw new Error('一次最多粘贴 8 张图片，单张不超过 8MB，合计不超过 20MB。')
      }
      const images = await Promise.all(files.map(async file => ({
        fileName: file.name, mimeType: file.type, bytes: new Uint8Array(await file.arrayBuffer()),
      })))
      if (!state.documentId) await saves.get(state)
      if (!active()) return
      const result = await store.api.importDocumentClipboardImages(goalId, state.node_id, state.documentId, images)
      if (!active()) return
      if (state.content !== source) throw new Error('插入位置已变化，请重新粘贴。')
      if (!result?.assets?.length) throw new Error('未能读取剪贴板图片。')
      const markdown = result.assets.map(asset => {
        const alt = String(asset.fileName || '插图').replace(/[\[\]\\\r\n]/g, '')
        return `![${alt}](${asset.markdownPath})`
      }).join('\n')
      const text = source.replace(/\r\n?/g, '\n')
      const before = text.slice(0, start)
      const after = text.slice(end)
      const prefix = before && !before.endsWith('\n') ? '\n' : ''
      const suffix = after && !after.startsWith('\n') ? '\n' : ''
      const insertion = `${prefix}${markdown}${suffix}`
      edit(state, `${before}${insertion}${after}`)
      return start + insertion.length
    } catch (cause) {
      state.imageError = cleanErrorMessage(cause, '粘贴图片失败。')
    } finally {
      state.importing = false
    }
  }

  function paste(state, files, start, end) {
    if (state.importing) return
    cancelTimer(state)
    const job = insertImages(state, files, start, end).finally(() => {
      pastes.delete(state)
      if (!timers.has(state) && !state.saveError) save(state)
    })
    pastes.set(state, job)
    return job
  }

  async function flush() {
    if (pastes.size) await Promise.all(pastes.values())
    await Promise.all([...states.values()].filter(state => !state.saveError).map(save))
  }

  return { forDocument, edit, paste, save, flush, problems }
}
