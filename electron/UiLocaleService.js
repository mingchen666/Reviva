import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const preferences = ['system', 'zh-CN', 'en']

export class UiLocaleService {
  constructor(userData, getLanguages) {
    this.file = path.join(userData, 'ui-locale.json')
    this.getLanguages = getLanguages
  }

  resolve(uiLocale) {
    let systemLocale = 'zh-CN'
    try {
      const first = this.getLanguages()?.[0]
      if (typeof first === 'string' && /^en(?:[-_]|$)/i.test(first.trim())) systemLocale = 'en'
    } catch (error) {
      console.warn('[Locale] Cannot read system languages', error)
    }
    return { uiLocale, systemLocale, resolvedLocale: uiLocale === 'system' ? systemLocale : uiLocale }
  }

  read() {
    let uiLocale = 'system'
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'))?.uiLocale
      if (preferences.includes(saved)) uiLocale = saved
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('[Locale] Cannot read preference', error)
    }
    return this.resolve(uiLocale)
  }

  save(uiLocale, preparedLocale) {
    if (!preferences.includes(uiLocale)) throw new Error('Invalid UI locale')
    const state = this.resolve(uiLocale)
    if (state.resolvedLocale !== preparedLocale) throw new Error('Locale changed during preparation')
    const temporary = `${this.file}.${randomUUID()}.tmp`
    try {
      fs.writeFileSync(temporary, JSON.stringify({ uiLocale }), { flag: 'wx' })
      fs.renameSync(temporary, this.file)
    } catch (error) {
      fs.rmSync(temporary, { force: true })
      throw error
    }
    return state
  }
}
