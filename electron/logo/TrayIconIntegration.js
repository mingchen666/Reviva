import path from 'node:path'
import { DEFAULT_LOGO_VARIANT, resolveLogoVariant } from '../../src/assets/branding/logoVariants.js'

export function createTrayIconIntegration({ nativeImage, getTray, publicDirectory, platform = process.platform } = {}) {
  let brandingVariant = DEFAULT_LOGO_VARIANT
  let brandingMode = 'light'

  function brandingIconPath() {
    return path.join(publicDirectory, 'branding', brandingVariant, 'mark-' + brandingMode + '.png')
  }

  function applyBrandingToTray() {
    const tray = getTray?.()
    if (!tray) return { success: true, skipped: true }
    const image = nativeImage.createFromPath(brandingIconPath())
    if (image.isEmpty()) return { success: false, error: 'Logo 托盘资源加载失败' }
    if (platform === 'darwin') image.setTemplateImage(brandingVariant === DEFAULT_LOGO_VARIANT)
    tray.setImage(image)
    return { success: true }
  }

  function setBrandingIcon(variant, mode) {
    brandingVariant = resolveLogoVariant(variant)
    brandingMode = mode === 'dark' ? 'dark' : 'light'
    return applyBrandingToTray()
  }

  return { applyBrandingToTray, setBrandingIcon }
}
