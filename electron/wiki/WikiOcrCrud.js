// wiki/WikiOcrCrud.js — extracted from WikiService.js
// Simple CRUD wrappers for OCR provider and job DB operations.

import { isOcrProviderConfigured } from '../../src/utils/ocrProviders.js'

function normalizeProvider(data) {
  if (data === null) return null
  if (!['mineru', 'paddleocr'].includes(data?.type)
    || (data.id !== undefined && typeof data.id !== 'string')
    || typeof data.base_url !== 'string' || typeof data.api_key_ref !== 'string'
    || (data.config !== undefined && (!data.config || typeof data.config !== 'object' || Array.isArray(data.config)))) {
    throw new Error('Invalid OCR provider settings')
  }
  const provider = {
    id: data.id,
    type: data.type,
    name: data.type === 'mineru' ? 'MinerU' : 'PaddleOCR',
    base_url: data.base_url.trim(),
    api_key_ref: data.api_key_ref.trim(),
  }
  if (!isOcrProviderConfigured(provider)) throw new Error('Incomplete OCR provider settings')
  return { ...provider, config: data.config || {} }
}

export class WikiOcrCrud {
  constructor({ db }) {
    this._db = db
  }

  async listProviders() {
    try {
      return { success: true, data: this._db?.listOcrProviders?.() || [] }
    } catch (err) {
      return { success: false, error: err.message, data: [] }
    }
  }

  async setActiveProvider(data) {
    try {
      const provider = normalizeProvider(data)
      return { success: true, data: this._db.setActiveOcrProvider(provider) }
    } catch (err) {
      return { success: false, error: err.message }
    }
  }

  async createProvider(data = {}) {
    try {
      if (!this._db?.createOcrProvider) throw new Error('OCR provider storage is not available')
      return { success: true, data: this._db.createOcrProvider(data) }
    } catch (err) {
      return { success: false, error: err.message }
    }
  }

  async updateProvider(providerId, data = {}) {
    try {
      if (!providerId) throw new Error('Provider id is required')
      if (!this._db?.updateOcrProvider) throw new Error('OCR provider storage is not available')
      return { success: true, data: this._db.updateOcrProvider(providerId, data) }
    } catch (err) {
      return { success: false, error: err.message }
    }
  }

  async deleteProvider(providerId) {
    try {
      if (!providerId) throw new Error('Provider id is required')
      if (!this._db?.deleteOcrProvider) throw new Error('OCR provider storage is not available')
      return this._db.deleteOcrProvider(providerId)
    } catch (err) {
      return { success: false, error: err.message }
    }
  }

  async listJobs(id, sourceId = '') {
    try {
      return { success: true, data: this._db?.listWikiOcrJobs?.(id, sourceId) || [] }
    } catch (err) {
      return { success: false, error: err.message, data: [] }
    }
  }

}
