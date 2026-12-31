import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { DEFAULT_LOGO_VARIANT, resolveLogoVariant, isLogoVariant } from '../../src/assets/branding/logoVariants.js'

export class LogoBrandingService {
  constructor(userDataPath) {
    this.file = path.join(userDataPath, 'logo-branding.json')
  }

  read() {
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'))
      return { success: true, logoVariant: resolveLogoVariant(saved?.logoVariant) }
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('[Branding] Cannot read Logo preference:', error.message)
      return { success: true, logoVariant: DEFAULT_LOGO_VARIANT }
    }
  }

  save(logoVariant) {
    if (!isLogoVariant(logoVariant)) return { success: false, error: 'Invalid Logo variant' }

    const temporary = this.file + '.' + randomUUID() + '.tmp'
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(temporary, JSON.stringify({ logoVariant }), { flag: 'wx' })
      fs.renameSync(temporary, this.file)
      return { success: true, logoVariant }
    } catch (error) {
      try {
        fs.rmSync(temporary, { force: true })
      } catch (cleanupError) {
        console.warn('[Branding] Cannot remove temporary Logo preference:', cleanupError.message)
      }
      return { success: false, error: error.message }
    }
  }
}
