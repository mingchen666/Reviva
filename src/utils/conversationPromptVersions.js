import { normalizeInputDocument } from './chatInputDocument.js'

function snapshotPrompt(message) {
  const content = String(message?.content || '')
  const { inputDocument, resolvedContent } = message?.meta || {}
  return {
    content,
    ...(Array.isArray(inputDocument) ? { inputDocument: normalizeInputDocument(inputDocument) } : {}),
    ...(typeof resolvedContent === 'string' ? { resolvedContent } : {}),
  }
}

export function getPromptVersions(message) {
  const stored = message?.meta?.promptHistory
  const versions = Array.isArray(stored)
    ? stored.filter(version => typeof version?.content === 'string')
    : []
  return [...versions, snapshotPrompt(message)]
}

export function appendPromptVersion(previousMessage, nextMessage) {
  return {
    ...nextMessage,
    meta: { ...nextMessage.meta, promptHistory: getPromptVersions(previousMessage) },
  }
}
