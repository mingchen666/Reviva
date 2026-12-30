import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export function registerRecycleBinIpc(ipcMain, deps) {
  const {
    dbService, workDirService, noteFileService,
    pdfLifecycleService, mediaModule, learningMemoryService,
    validateFsPath,
  } = deps

  function updateTrashPayload(record, payload) {
    const updated = dbService.updateTrashItemPayload(record.id, payload)
    if (!updated) throw new Error('回收站记录已不存在，无法保存恢复进度')
    record.payload_json = JSON.stringify(payload)
  }

  function uniqueRestoredFolderName(name, parentId) {
    const base = String(name || '新文件夹').trim() || '新文件夹'
    const usedNames = new Set(dbService.listNoteFolders(parentId || '')
      .filter(folder => (folder.parent_id || '') === (parentId || ''))
      .map(folder => String(folder.name || '').trim().toLocaleLowerCase()))
    if (!usedNames.has(base.toLocaleLowerCase())) return base

    for (let suffix = 2; ; suffix += 1) {
      const candidate = base + ' (' + suffix + ')'
      if (!usedNames.has(candidate.toLocaleLowerCase())) return candidate
    }
  }

  async function _restoreNoteItem(record, folderId) {
    if (noteFileService) return await noteFileService.restoreNote(record, { folderId })

    const payload = record.payload_json ? JSON.parse(record.payload_json) : {}
    if (!payload.note) throw new Error('Note payload missing')
    const alreadyRestored = payload.restoredNoteId && dbService.getNote(payload.restoredNoteId)
    if (alreadyRestored) return { restoredId: alreadyRestored.id }

    const note = { ...payload.note }
    if (folderId !== undefined) note.folder_id = folderId
    if (note.folder_id && !dbService.getNoteFolder(note.folder_id)) note.folder_id = ''
    if (dbService.getNote(note.id)) note.id = 'nt_' + randomUUID()
    const restored = dbService.db.transaction(() => {
      const created = dbService.createNote(note)
      updateTrashPayload(record, {
        ...payload,
        note: { ...payload.note, folder_id: note.folder_id || '' },
        restoredNoteId: created.id,
      })
      return created
    })()
    return { restoredId: restored.id }
  }

  async function _restoreFileItem(record) {
    const originalDir = path.dirname(record.original_path)
    if (!fs.existsSync(originalDir)) await fs.promises.mkdir(originalDir, { recursive: true })
    let restorePath = record.original_path
    if (fs.existsSync(restorePath)) {
      const ext = path.extname(restorePath)
      const base = path.basename(restorePath, ext)
      restorePath = path.join(originalDir, base + '_restored' + ext)
    }
    if (fs.existsSync(record.trash_path)) {
      await fs.promises.rename(record.trash_path, restorePath)
    }
    return restorePath
  }

  async function _restoreDbItem(record, options = {}) {
    const payload = record.payload_json ? JSON.parse(record.payload_json) : {}
    if (record.item_type === 'conversation') {
      const conv = payload.conv
      const messages = payload.messages || []
      if (!conv) throw new Error('Conversation payload missing')
      const restoreConversation = dbService.db.transaction(() => {
        const originalGroupId = conv.group_id || conv.groupId || 'default'
        const groupExists = originalGroupId === 'default' || dbService.listConvGroups().some(g => g.id === originalGroupId)
        conv.group_id = groupExists ? originalGroupId : 'default'
        if (dbService.getConv(conv.id)) conv.id = 'conv_' + Date.now()
        dbService.createConv(conv)
        const messageIdMap = new Map(messages.map((message, index) => {
          const oldId = message.id || `missing_${index}`
          const nextId = message.id && !dbService.getMsg(message.id)
            ? message.id
            : 'msg_' + Date.now() + '_' + index + '_' + Math.random().toString(36).slice(2, 8)
          return [oldId, nextId]
        }))
        for (const message of messages) {
          const oldId = message.id
          dbService.createMsg({
            ...message,
            id: messageIdMap.get(oldId) || 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
            conversation_id: conv.id,
            parent_msg_id: messageIdMap.get(message.parentMsgId || message.parent_msg_id) || '',
          })
        }
        return { restoredId: conv.id, messageIdMap: Object.fromEntries(messageIdMap) }
      })
      const restored = restoreConversation()
      mediaModule?.lifecycle?.onConversationRestored?.(payload.mediaLifecycle, restored.messageIdMap)
      return { restoredId: restored.restoredId }
    }
    if (record.item_type === 'note') {
      return await _restoreNoteItem(record)
    }
    if (record.item_type === 'note_folder') {
      if (!payload.folder) throw new Error('Folder payload missing')
      const originalFolderId = payload.originalFolderId || payload.folder.id
      const requestedParentId = options.parentFolderId !== undefined ? options.parentFolderId : payload.folder.parent_id || ''
      const parentId = requestedParentId && dbService.getNoteFolder(requestedParentId) ? requestedParentId : ''
      let restoredFolder = payload.restoredFolderId
        ? dbService.getNoteFolder(payload.restoredFolderId)
        : null

      if (!restoredFolder) {
        const folder = {
          ...payload.folder,
          parent_id: parentId,
          name: uniqueRestoredFolderName(payload.folder.name, parentId),
        }
        if (dbService.getNoteFolder(folder.id)) folder.id = 'nf_' + randomUUID()
        payload.originalFolderId = originalFolderId
        payload.restoredFolderId = folder.id
        payload.folder = folder
        restoredFolder = dbService.db.transaction(() => {
          const created = dbService.createNoteFolder(folder)
          updateTrashPayload(record, payload)
          return created
        })()
      }
      const newFolderId = restoredFolder.id

      if (noteFileService?.hasWorkspace?.()) {
        const folderPath = noteFileService.resolveNotePath(noteFileService.getFolderRelativeDir(newFolderId))
        await fs.promises.mkdir(folderPath, { recursive: true })
      }

      // Cascade-restore children trashed alongside this folder.
      // Older records list every descendant folder and note in this field.
      const childFolderTrashIds = payload.childFolderTrashIds || []
      const childNoteTrashIds = payload.childNoteTrashIds || []
      let restoreError = null
      for (const childId of childFolderTrashIds) {
        const childRecord = dbService.getTrashItem(childId)
        if (!childRecord || childRecord.item_type !== 'note_folder') continue
        const childPayload = childRecord.payload_json ? JSON.parse(childRecord.payload_json) : {}
        const childParentId = childPayload.folder?.parent_id || ''
        if (childParentId !== originalFolderId && childParentId !== newFolderId) continue
        if (newFolderId !== originalFolderId) {
          if (childPayload.folder) childPayload.folder.parent_id = newFolderId
          childRecord.payload_json = JSON.stringify(childPayload)
        }
        try {
          await _restoreDbItem(childRecord, { parentFolderId: newFolderId })
          dbService.deleteTrashItem(childId)
        } catch (e) {
          restoreError ||= e
          console.error(`[RecycleBin] Cascade-restore child folder ${childId} failed:`, e.message)
        }
      }
      for (const childId of childNoteTrashIds) {
        const childRecord = dbService.getTrashItem(childId)
        if (!childRecord || childRecord.item_type !== 'note') continue
        try {
          await _restoreNoteItem(childRecord, newFolderId)
          dbService.deleteTrashItem(childId)
        } catch (e) {
          restoreError ||= e
          console.error(`[RecycleBin] Cascade-restore child note ${childId} failed:`, e.message)
        }
      }
      if (restoreError) throw restoreError
      return { restoredId: newFolderId, restoredName: restoredFolder.name }
    }
    if (record.item_type === 'task') {
      const task = payload.task
      if (!task) throw new Error('Task payload missing')
      if (task.group_id && task.group_id !== 'default') {
        const groupExists = dbService.listConvGroups().some(g => g.id === task.group_id)
        if (!groupExists) task.group_id = 'default'
      }
      if (dbService.getTask(task.id)) task.id = 'task_' + Date.now()
      dbService.createTask(task)
      return { restoredId: task.id }
    }
    if (record.item_type === 'conv_group') {
      const group = payload.group
      const convIds = payload.convIds || []
      if (!group) throw new Error('Conv group payload missing')
      if (dbService.listConvGroups().some(g => g.id === group.id)) group.id = 'grp_' + Date.now()
      dbService.createConvGroup({ id: group.id, name: group.name, sort_order: group.sortOrder ?? 0 })
      const restoredGroupId = group.id
      for (const convId of convIds) {
        if (dbService.getConv(convId)) dbService.updateConv(convId, { group_id: restoredGroupId })
      }
      return { restoredId: restoredGroupId }
    }
    if (record.item_type === 'artifact') {
      const artifact = payload.artifact
      const taskSnapshot = payload.task
      if (!artifact) throw new Error('Artifact payload missing')
      const originalArtifactId = artifact.id
      if (artifact.group_id && artifact.group_id !== 'default') {
        const groupExists = dbService.listConvGroups().some(g => g.id === artifact.group_id)
        if (!groupExists) artifact.group_id = 'default'
      }
      if (artifact.storage_type === 'file' && record.trash_path && record.original_path) {
        artifact.file_path = await _restoreFileItem(record)
      }
      if (dbService.getArtifact(artifact.id)) artifact.id = 'art_' + Date.now()
      const restored = dbService.createArtifact(artifact)
      let restoredTaskId = ''
      if (taskSnapshot && typeof taskSnapshot === 'object') {
        const baseParams = taskSnapshot.params && typeof taskSnapshot.params === 'object' ? taskSnapshot.params : {}
        const originalIds = Array.isArray(baseParams.artifactIds) ? baseParams.artifactIds : []
        const artifactIds = originalIds
          .map(id => id === originalArtifactId ? restored.id : id)
          .filter(Boolean)
        if (!artifactIds.includes(restored.id)) artifactIds.push(restored.id)

        const taskId = taskSnapshot.id || 'task_' + Date.now()
        const existingTask = dbService.getTask(taskId)
        if (existingTask) {
          const params = existingTask.params && typeof existingTask.params === 'object' ? existingTask.params : {}
          const mergedIds = new Set(Array.isArray(params.artifactIds) ? params.artifactIds : [])
          if (existingTask.artifact_id) mergedIds.add(existingTask.artifact_id)
          mergedIds.add(restored.id)
          dbService.updateTask(taskId, {
            status: 'completed',
            progress: 100,
            artifact_id: existingTask.artifact_id || restored.id,
            params: { ...params, artifactIds: [...mergedIds].filter(Boolean) },
          })
        } else {
          dbService.createTask({
            ...taskSnapshot,
            id: taskId,
            name: taskSnapshot.name || artifact.title || '生成结果',
            status: 'completed',
            progress: 100,
            error: '',
            group_id: artifact.group_id || taskSnapshot.group_id || 'default',
            conversation_id: artifact.conversation_id || taskSnapshot.conversation_id || '',
            artifact_id: taskSnapshot.artifact_id && taskSnapshot.artifact_id !== originalArtifactId ? taskSnapshot.artifact_id : restored.id,
            params: { ...baseParams, artifactIds },
            steps: Array.isArray(taskSnapshot.steps) ? taskSnapshot.steps : [],
          })
        }
        restoredTaskId = taskId
      }
      return { restoredId: restored.id, restoredTaskId }
    }
    throw new Error('Unknown item_type: ' + record.item_type)
  }

  async function _permanentlyDeleteItem(record) {
    if (record.item_type === 'file' || record.item_type === 'note' || record.item_type === 'artifact' || !record.item_type) {
      if (record.trash_path && fs.existsSync(record.trash_path)) {
        if (record.is_directory) {
          await fs.promises.rm(record.trash_path, { recursive: true, force: true })
        } else {
          await fs.promises.unlink(record.trash_path)
        }
      }
    }
  }

  async function _finalizePermanentlyDeletedItem(record) {
    if (pdfLifecycleService && (record.item_type === 'file' || !record.item_type)) {
      await pdfLifecycleService.onPermanentlyDeleted(record)
    }
    if (mediaModule?.lifecycle && (record.item_type === 'file' || !record.item_type)) {
      await mediaModule.lifecycle.onPermanentlyDeleted(record)
    }
    if (record.item_type === 'conversation') {
      const payload = record.payload_json ? JSON.parse(record.payload_json) : {}
      await mediaModule?.lifecycle?.onConversationPermanentlyDeleted?.(payload.mediaLifecycle)
      const conversationId = record.item_id || payload.conv?.id || ''
      if (conversationId) learningMemoryService?.deleteByConversation?.(conversationId)
    }
  }

  ipcMain.handle('recycleBin:moveToTrash', async (event, itemPath, itemMeta) => {
    try {
      const validatedPath = validateFsPath(itemPath)
      const rootPath = workDirService?.getRootPath()
      if (!rootPath) return { success: false, error: 'No workspace initialized' }

      const trashDir = path.join(rootPath, '.reviva', 'trash')
      if (!fs.existsSync(trashDir)) {
        await fs.promises.mkdir(trashDir, { recursive: true })
      }

      const timestamp = Date.now()
      const originalName = path.basename(validatedPath)
      const trashName = timestamp + '_' + originalName
      const trashPath = path.join(trashDir, trashName)

      let stat = null
      try { stat = await fs.promises.stat(validatedPath) } catch { /* ignore */ }
      const isDir = stat ? stat.isDirectory() : (itemMeta?.isDirectory || false)
      const pdfSnapshot = pdfLifecycleService
        ? await pdfLifecycleService.prepareMoveToTrash(validatedPath, { isDirectory: isDir })
        : null
      let mediaSnapshot = null
      try { mediaSnapshot = mediaModule?.lifecycle?.prepareMoveToTrash?.(validatedPath, { isDirectory: isDir }) || null }
      catch (error) { console.error('[MediaLifecycle] Failed to snapshot trashed path:', error) }

      await fs.promises.rename(validatedPath, trashPath)

      const ext = originalName.includes('.') ? originalName.split('.').pop().toLowerCase() : ''
      let category = 'other'
      if (isDir) category = 'folder'
      else if (['pdf', 'docx', 'doc', 'md', 'markdown', 'txt', 'xlsx', 'xls', 'pptx', 'ppt', 'csv'].includes(ext)) category = 'document'
      else if (['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'].includes(ext)) category = 'image'
      else if (['mp4', 'avi', 'mov', 'mkv'].includes(ext)) category = 'video'
      else if (['mp3', 'wav', 'flac', 'aac'].includes(ext)) category = 'audio'
      else if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) category = 'archive'
      else if (['js', 'py', 'json', 'java', 'cpp', 'ts', 'html', 'css'].includes(ext)) category = 'code'

      const trashId = 'trash_' + timestamp + '_' + Math.random().toString(36).slice(2, 7)
      const record = dbService.createTrashItem({
        id: trashId,
        original_path: validatedPath,
        original_name: originalName,
        trash_path: trashPath,
        is_directory: isDir,
        size: stat ? (isDir ? 0 : stat.size) : 0,
        file_type: ext,
        category,
        item_type: 'file',
        payload_json: pdfSnapshot || mediaSnapshot ? JSON.stringify({
          ...(pdfSnapshot ? { pdfLifecycle: pdfSnapshot } : {}),
          ...(mediaSnapshot ? { mediaLifecycle: mediaSnapshot } : {}),
        }) : '',
      })

      if (pdfLifecycleService && pdfSnapshot) {
        try {
          pdfLifecycleService.onMovedToTrash(record.id, pdfSnapshot)
        } catch (error) {
          console.error('[PdfLifecycle] Failed to mark PDF references as trashed:', error)
        }
      }
      if (mediaModule?.lifecycle && mediaSnapshot) {
        try {
          mediaModule.lifecycle.onMovedToTrash(record.id, mediaSnapshot)
        } catch (error) {
          console.error('[MediaLifecycle] Failed to mark media references as trashed:', error)
        }
      }

      return { success: true, data: record }
    } catch (err) {
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('recycleBin:trashArtifact', async (event, artifactId, options = {}) => {
    try {
      const artifact = dbService.getArtifact(artifactId)
      if (!artifact) return { success: false, error: 'Artifact not found' }
      const titleOverride = typeof options?.title === 'string' ? options.title.trim() : ''
      const artifactSnapshot = { ...artifact, title: titleOverride || artifact.title }
      const taskSnapshot = options?.task && typeof options.task === 'object'
        ? {
          id: options.task.id || '',
          name: options.task.name || titleOverride || artifact.title || '',
          type: options.task.type || 'agent',
          status: options.task.status || 'completed',
          architecture: options.task.architecture || '',
          space_id: options.task.space_id || '',
          agent_id: options.task.agent_id || '',
          skill_type: options.task.skill_type || '',
          progress: options.task.progress || 100,
          steps: Array.isArray(options.task.steps) ? options.task.steps : [],
          result: options.task.result || '',
          error: options.task.error || '',
          tool_id: options.task.tool_id || artifact.type || '',
          mode: options.task.mode || 'local',
          conversation_id: options.task.conversation_id || artifact.conversation_id || '',
          group_id: options.task.group_id || artifact.group_id || 'default',
          params: options.task.params && typeof options.task.params === 'object' ? options.task.params : {},
          artifact_id: options.task.artifact_id || artifact.id,
          cloud_task_id: options.task.cloud_task_id || '',
        }
        : null

      let originalPath = artifact.file_path || ''
      let trashPath = ''
      let size = (artifactSnapshot.content || '').length
      let fileType = artifact.type || 'artifact'

      if (artifact.storage_type === 'file' && artifact.file_path) {
        const validatedPath = validateFsPath(artifact.file_path)
        originalPath = validatedPath
        const originalName = path.basename(validatedPath)
        const ext = originalName.includes('.') ? originalName.split('.').pop().toLowerCase() : ''
        fileType = ext || artifact.type || 'artifact'

        if (fs.existsSync(validatedPath)) {
          const rootPath = workDirService?.getRootPath()
          if (!rootPath) return { success: false, error: 'No workspace initialized' }
          const trashDir = path.join(rootPath, '.reviva', 'trash')
          if (!fs.existsSync(trashDir)) {
            await fs.promises.mkdir(trashDir, { recursive: true })
          }

          const stat = await fs.promises.stat(validatedPath)
          size = stat.isDirectory() ? 0 : stat.size
          const trashName = `${Date.now()}_${artifact.id}_${originalName}`
          trashPath = path.join(trashDir, trashName)
          await fs.promises.rename(validatedPath, trashPath)
        }
      }

      const record = dbService.createTrashItem({
        original_path: originalPath,
        original_name: artifactSnapshot.title || (originalPath ? path.basename(originalPath) : 'Untitled artifact'),
        trash_path: trashPath,
        is_directory: 0,
        size,
        file_type: fileType,
        category: 'artifact',
        item_type: 'artifact',
        item_id: artifactId,
        payload_json: JSON.stringify({ artifact: artifactSnapshot, task: taskSnapshot, fileMoved: !!trashPath }),
      })
      dbService.deleteArtifact(artifactId)
      return { success: true, data: record }
    } catch (err) {
      console.error('[RecycleBin] trashArtifact failed:', err)
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('recycleBin:trashConversation', async (event, convId) => {
    try {
      const conv = dbService.getConv(convId)
      if (!conv) return { success: false, error: 'Conversation not found' }
      const messages = dbService.listMsgs(convId)
      const mediaLifecycle = mediaModule?.lifecycle?.prepareConversationTrash?.(messages.map(message => message.id)) || null
      const record = dbService.createTrashItem({
        original_path: '', trash_path: '',
        original_name: conv.title || '未命名对话',
        is_directory: 0, size: messages.length, file_type: 'chat',
        category: 'chat',
        item_type: 'conversation', item_id: convId,
        payload_json: JSON.stringify({ conv, messages, mediaLifecycle }),
      })
      mediaModule?.lifecycle?.onConversationTrashed?.(record.id, mediaLifecycle)
      dbService.deleteConv(convId)
      console.log(`[RecycleBin] Trashed conversation ${convId} -> ${record.id} (${messages.length} msgs)`)
      return { success: true, data: record }
    } catch (err) {
      console.error('[RecycleBin] trashConversation failed:', err)
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('recycleBin:trashNote', async (event, noteId) => {
    try {
      if (noteFileService) return await noteFileService.trashNote(noteId)
      const note = dbService.getNote(noteId)
      if (!note) return { success: false, error: 'Note not found' }
      const record = dbService.createTrashItem({
        original_path: '', trash_path: '',
        original_name: note.title || '未命名笔记',
        is_directory: 0, size: (note.content || '').length, file_type: 'note',
        category: 'note',
        item_type: 'note', item_id: noteId,
        payload_json: JSON.stringify({ note }),
      })
      dbService.deleteNote(noteId)
      return { success: true, data: record }
    } catch (err) {
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('recycleBin:trashNoteFolder', async (event, folderId) => {
    try {
      if (noteFileService?.trashNoteFolder) return await noteFileService.trashNoteFolder(folderId)
      const records = []
      async function trashRecursive(fid) {
        const folder = dbService.getNoteFolder(fid)
        if (!folder) return
        const childNotes = dbService.listNotes(fid)
        const childFolders = dbService.listNoteFolders(fid)
        const childFolderTrashIds = []
        const childNoteTrashIds = []
        for (const sub of childFolders) {
          const childRecord = await trashRecursive(sub.id)
          if (childRecord) childFolderTrashIds.push(childRecord.id)
        }
        for (const n of childNotes) {
          if (noteFileService) {
            const result = await noteFileService.trashNote(n.id)
            if (result?.data) {
              records.push(result.data)
              childNoteTrashIds.push(result.data.id)
            }
          } else {
            const rec = dbService.createTrashItem({
              original_path: '', trash_path: '',
              original_name: n.title || '未命名笔记',
              is_directory: 0, size: (n.content || '').length, file_type: 'note',
              category: 'note',
              item_type: 'note', item_id: n.id,
              payload_json: JSON.stringify({ note: n }),
            })
            records.push(rec)
            childNoteTrashIds.push(rec.id)
            dbService.deleteNote(n.id)
          }
        }
        const record = dbService.createTrashItem({
          original_path: '', trash_path: '',
          original_name: folder.name,
          is_directory: 1, size: 0, file_type: 'folder',
          category: 'note',
          item_type: 'note_folder', item_id: fid,
          payload_json: JSON.stringify({ folder, childFolderTrashIds, childNoteTrashIds }),
        })
        records.push(record)
        dbService.deleteNoteFolder(fid)
        return record
      }
      await trashRecursive(folderId)
      return { success: true, data: records, count: records.length }
    } catch (err) {
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('recycleBin:trashTask', async (event, taskId) => {
    try {
      const task = dbService.getTask(taskId)
      if (!task) return { success: false, error: 'Task not found' }
      const record = dbService.createTrashItem({
        original_path: '', trash_path: '',
        original_name: task.name || '未命名任务',
        is_directory: 0, size: 0, file_type: task.type || 'task',
        category: 'task',
        item_type: 'task', item_id: taskId,
        payload_json: JSON.stringify({ task }),
      })
      dbService.deleteTask(taskId)
      console.log(`[RecycleBin] Trashed task ${taskId} -> ${record.id}`)
      return { success: true, data: record }
    } catch (err) {
      console.error('[RecycleBin] trashTask failed:', err)
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('recycleBin:trashConvGroup', async (event, groupId) => {
    try {
      if (groupId === 'default') return { success: false, error: 'Cannot trash default group' }
      const group = dbService.listConvGroups().find(g => g.id === groupId)
      if (!group) return { success: false, error: 'Conversation group not found' }
      // Collect conversation IDs so they can be re-assigned to the group on restore
      const allConvs = dbService.listConvs()
      const convIds = allConvs.filter(c => (c.groupId || c.group_id) === groupId).map(c => c.id)
      const record = dbService.createTrashItem({
        original_path: '', trash_path: '',
        original_name: group.name || '未命名分组',
        is_directory: 0, size: convIds.length, file_type: 'conv_group',
        category: 'chat',
        item_type: 'conv_group', item_id: groupId,
        payload_json: JSON.stringify({ group, convIds }),
      })
      // Migrate conversations to default so they stay visible while group is trashed
      for (const convId of convIds) {
        dbService.updateConv(convId, { group_id: 'default' })
      }
      dbService.deleteConvGroup(groupId)
      console.log(`[RecycleBin] Trashed conv group ${groupId} -> ${record.id} (${convIds.length} convs migrated to default)`)
      return { success: true, data: record }
    } catch (err) {
      console.error('[RecycleBin] trashConvGroup failed:', err)
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('recycleBin:restore', async (event, trashId) => {
    try {
      const record = dbService.getTrashItem(trashId)
      if (!record) return { success: false, error: 'Item not found in recycle bin' }

      if (record.item_type === 'file' || !record.item_type) {
        const restoredPath = await _restoreFileItem(record)
        if (pdfLifecycleService) await pdfLifecycleService.onRestored(record, restoredPath)
        if (mediaModule?.lifecycle) {
          try { mediaModule.lifecycle.onRestored(record, restoredPath) }
          catch (error) { console.error('[MediaLifecycle] Failed after restoring file:', error) }
        }
        dbService.deleteTrashItem(trashId)
        return { success: true, data: { restoredPath } }
      } else {
        const result = await _restoreDbItem(record)
        dbService.deleteTrashItem(trashId)
        return { success: true, data: result }
      }
    } catch (err) {
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('recycleBin:restoreBatch', async (event, trashIds) => {
    const results = []
    for (const id of trashIds) {
      const record = dbService.getTrashItem(id)
      if (!record) { results.push({ id, success: false, error: 'Not found' }); continue }
      try {
        if (record.item_type === 'file' || !record.item_type) {
          const restoredPath = await _restoreFileItem(record)
          if (pdfLifecycleService) await pdfLifecycleService.onRestored(record, restoredPath)
          if (mediaModule?.lifecycle) {
            try { mediaModule.lifecycle.onRestored(record, restoredPath) }
            catch (error) { console.error('[MediaLifecycle] Failed after restoring file:', error) }
          }
          dbService.deleteTrashItem(id)
          results.push({ id, success: true, restoredPath })
        } else {
          const res = await _restoreDbItem(record)
          dbService.deleteTrashItem(id)
          results.push({ id, success: true, ...res })
        }
      } catch (err) {
        results.push({ id, success: false, error: err.message })
      }
    }
    return { success: true, results }
  })

  ipcMain.handle('recycleBin:deletePermanently', async (event, trashId) => {
    try {
      const record = dbService.getTrashItem(trashId)
      if (!record) return { success: false, error: 'Item not found' }
      await _permanentlyDeleteItem(record)
      await _finalizePermanentlyDeletedItem(record)
      dbService.deleteTrashItem(trashId)
      return { success: true }
    } catch (err) {
      return { success: false, error: err.message }
    }
  })

  ipcMain.handle('recycleBin:deleteBatchPermanently', async (event, trashIds) => {
    const results = []
    for (const id of trashIds) {
      const record = dbService.getTrashItem(id)
      if (!record) { results.push({ id, success: false, error: 'Not found' }); continue }
      try {
        await _permanentlyDeleteItem(record)
        await _finalizePermanentlyDeletedItem(record)
        dbService.deleteTrashItem(id)
        results.push({ id, success: true })
      } catch (err) {
        console.error('Failed to permanently delete trash item:', id, err)
        results.push({ id, success: false, error: err.message })
      }
    }
    const failed = results.filter(item => !item.success)
    return {
      success: failed.length === 0,
      results,
      deletedIds: results.filter(item => item.success).map(item => item.id),
      failedIds: failed.map(item => item.id),
      error: failed.length ? `${failed.length} 个回收站项目未能永久删除。` : '',
    }
  })

  ipcMain.handle('recycleBin:emptyTrash', async () => {
    try {
      const items = dbService.listTrash()
      const results = []
      for (const item of items) {
        try {
          await _permanentlyDeleteItem(item)
          await _finalizePermanentlyDeletedItem(item)
          dbService.deleteTrashItem(item.id)
          results.push({ id: item.id, success: true })
        } catch (e) {
          console.error('emptyTrash item failed:', item.id, e.message)
          results.push({ id: item.id, success: false, error: e.message })
        }
      }
      const failed = results.filter(item => !item.success)
      return {
        success: failed.length === 0,
        results,
        deletedIds: results.filter(item => item.success).map(item => item.id),
        failedIds: failed.map(item => item.id),
        error: failed.length ? `${failed.length} 个回收站项目未能永久删除。` : '',
      }
    } catch (err) {
      return { success: false, error: err.message }
    }
  })
}
