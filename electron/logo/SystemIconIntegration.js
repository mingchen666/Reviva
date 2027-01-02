import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DEFAULT_LOGO_VARIANT, resolveLogoVariant } from '../../src/assets/branding/logoVariants.js'

function existing(paths) {
  return paths.filter(filePath => fs.lstatSync(filePath, { throwIfNoEntry: false })?.isFile())
}

export function getAppUserModelId(appId, isPackaged) {
  return isPackaged ? appId : appId + '.dev'
}

export function updateWindowsShortcuts({ app, shell, iconPath, desktopIconPath = iconPath, appName = 'Reviva', platform = process.platform }) {
  if (platform !== 'win32' || !app || !shell || !iconPath) return { platform: 'win32', updated: 0, paths: [] }

  const appData = app.getPath('appData')
  const desktop = app.getPath('desktop')
  const executable = app.getPath?.('exe') || ''
  const exe = executable ? path.win32.normalize(executable).toLowerCase() : ''
  const startMenu = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  const pinnedTaskbar = path.join(appData, 'Microsoft', 'Internet Explorer', 'Quick Launch', 'User Pinned', 'TaskBar')
  const names = [...new Set([appName, app.getName?.(), 'reviva-desktop'].filter(Boolean))]
  const candidates = new Map(names.flatMap(name => [
    [path.join(desktop, name + '.lnk'), desktopIconPath],
    [path.join(startMenu, name + '.lnk'), iconPath],
    [path.join(startMenu, name, name + '.lnk'), iconPath],
    [path.join(pinnedTaskbar, name + '.lnk'), iconPath],
  ]))
  const updated = []
  for (const [shortcutPath, shortcutIconPath] of candidates) {
    try {
      if (!fs.lstatSync(shortcutPath, { throwIfNoEntry: false })?.isFile()) continue
      const current = shell.readShortcutLink(shortcutPath)
      if (!current.target || !exe || path.win32.normalize(current.target).toLowerCase() !== exe) continue
      if (current.icon === shortcutIconPath && current.iconIndex === 0) continue
      const ok = shell.writeShortcutLink(shortcutPath, 'update', {
        ...current,
        icon: shortcutIconPath,
        iconIndex: 0,
      })
      if (ok) updated.push(shortcutPath)
    } catch (error) {
      console.warn('[Branding] Cannot update Windows shortcut:', shortcutPath, error.message)
    }
  }
  return { platform: 'win32', updated: updated.length, paths: updated }
}

export function updateLinuxDesktopLaunchers({ appName = 'Reviva', iconPath, homeDirectory = os.homedir(), platform = process.platform } = {}) {
  if (platform !== 'linux' || !iconPath) return { platform: 'linux', updated: 0, paths: [] }

  const appId = appName.toLowerCase().replace(/[^a-z0-9-]+/g, '-')
  const candidates = [...new Set([
    path.join(homeDirectory, '.local', 'share', 'applications', appId + '.desktop'),
    path.join(homeDirectory, '.local', 'share', 'applications', 'reviva.desktop'),
    path.join(homeDirectory, 'Desktop', appId + '.desktop'),
    path.join(homeDirectory, 'Desktop', 'Reviva.desktop'),
  ])]
  const updated = []
  for (const launcherPath of existing(candidates)) {
    try {
      const source = fs.readFileSync(launcherPath, 'utf8')
      const lines = source.split(/\r?\n/)
      const desktopEntry = lines.findIndex(line => line.trim() === '[Desktop Entry]')
      if (desktopEntry < 0) continue
      const iconIndex = lines.findIndex((line, index) => index > desktopEntry && /^Icon=/i.test(line))
      const nextEntry = lines.findIndex((line, index) => index > desktopEntry && line.trimStart().startsWith('['))
      const iconEntry = 'Icon=' + iconPath
      if (iconIndex >= 0 && (nextEntry < 0 || iconIndex < nextEntry)) {
        if (lines[iconIndex] === iconEntry) continue
        lines[iconIndex] = iconEntry
      } else {
        lines.splice(desktopEntry + 1, 0, iconEntry)
      }
      fs.writeFileSync(launcherPath, lines.join(source.includes('\r\n') ? '\r\n' : '\n'), 'utf8')
      updated.push(launcherPath)
    } catch (error) {
      console.warn('[Branding] Cannot update Linux launcher:', launcherPath, error.message)
    }
  }
  return { platform: 'linux', updated: updated.length, paths: updated }
}

function materializeShortcutIcon({ app, sourcePath, variant, mode, suffix = '' }) {
  if (app?.isPackaged !== true) return sourcePath
  const directory = path.join(app.getPath('userData'), 'logo-icons', 'shortcuts')
  const iconPath = path.join(directory, variant + '-' + mode + suffix + path.extname(sourcePath))
  try {
    const bytes = fs.readFileSync(sourcePath)
    if (!fs.existsSync(iconPath) || !fs.readFileSync(iconPath).equals(bytes)) {
      fs.mkdirSync(directory, { recursive: true })
      fs.writeFileSync(iconPath, bytes)
    }
    return iconPath
  } catch (error) {
    console.warn('[Branding] Cannot materialize installed shortcut icon:', error.message)
    return ''
  }
}

export function updateInstalledShortcuts({
  app, shell, iconPath, windowsIconPath, windowsDesktopIconPath, linuxIconPath,
  appName = 'Reviva', platform = process.platform, variant = DEFAULT_LOGO_VARIANT, mode = 'light',
} = {}) {
  const skipped = { platform, updated: 0, paths: [] }
  if (app?.isPackaged === false || (platform !== 'win32' && platform !== 'linux')) return skipped
  const sourcePath = platform === 'win32' ? (windowsIconPath || iconPath) : (linuxIconPath || iconPath)
  if (!app || !shell || !sourcePath) return skipped

  const materializedPath = materializeShortcutIcon({ app, sourcePath, variant, mode })
  if (!materializedPath) return skipped
  if (platform === 'win32') {
    const desktopIconPath = windowsDesktopIconPath
      ? materializeShortcutIcon({ app, sourcePath: windowsDesktopIconPath, variant, mode, suffix: '-desktop' })
      : ''
    return updateWindowsShortcuts({ app, shell, iconPath: materializedPath, desktopIconPath: desktopIconPath || materializedPath, appName, platform })
  }
  return updateLinuxDesktopLaunchers({ appName, iconPath: materializedPath, homeDirectory: app.getPath('home'), platform })
}

export function loadRuntimeLogoIcon({ nativeImage, publicDirectory, variant, mode }) {
  function load(candidate, appearance) {
    const pngPath = path.join(publicDirectory, 'branding', candidate, 'mark-' + appearance + '.png')
    const image = nativeImage.createFromPath(pngPath)
    return image.isEmpty() ? null : { variant: candidate, mode: appearance, pngPath, image }
  }

  const selectedVariant = resolveLogoVariant(variant)
  const selectedMode = mode === 'dark' ? 'dark' : 'light'
  const icon = load(selectedVariant, selectedMode)
  if (icon || (selectedVariant === DEFAULT_LOGO_VARIANT && selectedMode === 'light')) return icon
  return load(DEFAULT_LOGO_VARIANT, 'light')
}

export function loadWindowLogoIcon({ nativeImage, logoIcon, platform = process.platform } = {}) {
  if (!logoIcon) return null
  if (platform !== 'win32') return logoIcon.image

  const icoPath = path.join(path.dirname(logoIcon.pngPath), 'mark-' + logoIcon.mode + '.ico')
  const icoImage = nativeImage.createFromPath(icoPath)
  return icoImage.isEmpty() ? logoIcon.image : icoImage
}

export function applyRuntimeBranding({
  app, shell, nativeImage, getWin, trayManager, publicDirectory, appName = 'Reviva', platform = process.platform, variant, mode,
} = {}) {
  const icon = loadRuntimeLogoIcon({ nativeImage, publicDirectory, variant, mode })
  if (!icon) return { success: false, error: 'Logo 窗口资源加载失败' }
  const { variant: selectedVariant, mode: selectedMode, pngPath, image } = icon

  if (platform === 'darwin') app.dock?.setIcon(image)
  else {
    const window = getWin?.()
    const windowIcon = loadWindowLogoIcon({ nativeImage, logoIcon: icon, platform })
    window?.setIcon?.(windowIcon)
  }

  const tray = trayManager?.setBrandingIcon?.(selectedVariant, selectedMode)
  const variantDirectory = path.dirname(pngPath)
  const shortcuts = updateInstalledShortcuts({
    app,
    shell,
    windowsIconPath: path.join(variantDirectory, 'mark-' + selectedMode + '.ico'),
    windowsDesktopIconPath: path.join(variantDirectory, 'desktop-' + selectedMode + '.ico'),
    linuxIconPath: pngPath,
    appName,
    platform,
    variant: selectedVariant,
    mode: selectedMode,
  })
  return { success: tray?.success !== false, tray, shortcuts }
}
