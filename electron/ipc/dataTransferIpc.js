import { app, dialog } from 'electron'
import path from 'node:path'

export function registerDataTransferIpc(ipcMain, { getWin, dataTransferService }) {
  ipcMain.handle('dataTransfer:getCategories', async () => {
    try {
      if (!dataTransferService) throw new Error('数据导出服务未就绪')
      return { success: true, data: dataTransferService.getCategories() }
    } catch (error) {
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('dataTransfer:getSummary', async () => {
    try {
      if (!dataTransferService) throw new Error('数据导出服务未就绪')
      return { success: true, data: await dataTransferService.getSummary() }
    } catch (error) {
      return { success: false, error: error.message }
    }
  })

  ipcMain.handle('dataTransfer:export', async (_event, options = {}) => {
    try {
      if (!dataTransferService) throw new Error('数据导出服务未就绪')
      const categories = Array.isArray(options?.categories) ? options.categories : []
      if (!categories.length) throw new Error('至少选择一类数据')
      const date = new Date().toISOString().slice(0, 10)
      const result = await dialog.showSaveDialog(getWin(), {
        title: '导出数据到 App',
        defaultPath: path.join(app.getPath('documents'), `reviva-transfer-${date}.reviva.zip`),
        filters: [{ name: 'Reviva 跨端数据包', extensions: ['zip'] }],
        properties: ['createDirectory', 'showOverwriteConfirmation'],
      })
      if (result.canceled || !result.filePath) return { success: false, canceled: true }
      const outputPath = /\.reviva\.zip$/i.test(result.filePath)
        ? result.filePath
        : `${result.filePath.replace(/\.zip$/i, '')}.reviva.zip`
      return await dataTransferService.exportPackage({
        categories,
        outputPath,
        includeCredentials: options?.includeCredentials === true,
      })
    } catch (error) {
      console.error('[DataTransfer] export failed:', error)
      return { success: false, error: error.message }
    }
  })
}

