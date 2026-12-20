import { t } from '@/i18n'

export const navGroups = [
  { id: 'models', keys: ['default-models', 'models', 'speech-models', 'image-models', 'ocr'] },
  { id: 'workspace', keys: ['directory', 'environment', 'python-env', 'sandbox', 'creation-tools'] },
  { id: 'history', keys: ['memory', 'learning-memory', 'usage'] },
  { id: 'interface', keys: ['theme', 'preference', 'shortcuts', 'quick-inputs', 'notifications'] },
  { id: 'system', keys: ['guide', 'local-gateway', 'data', 'about', 'author'] },
]

export const sectionIcons = {
  'default-models': 'ri-cloudy-line', models: 'ri-ai-generate-3d-line', 'speech-models': 'ri-mic-ai-line',
  'image-models': 'ri-image-ai-line', ocr: 'ri-character-recognition-line', directory: 'ri-folder-shield-line',
  environment: 'ri-tools-line', 'python-env': 'ri-terminal-window-line', sandbox: 'ri-shield-check-line',
  'creation-tools': 'ri-quill-pen-ai-line', memory: 'ri-brain-line', 'learning-memory': 'ri-seedling-line',
  usage: 'ri-line-chart-line', theme: 'ri-palette-line', preference: 'ri-user-settings-line',
  shortcuts: 'ri-keyboard-line', 'quick-inputs': 'ri-at-line', notifications: 'ri-notification-3-line',
  'local-gateway': 'ri-router-line', data: 'ri-database-2-line', about: 'ri-information-line',
  author: 'ri-user-heart-line', guide: 'ri-compass-3-line', account: 'ri-user-3-line', network: 'ri-global-line',
}

export function sectionName(key) {
  return t(`navigation.sections.${key}.name`)
}

export function settingsMeta(settingsSection) {
  return { settingsSection, get title() { return sectionName(settingsSection) } }
}
