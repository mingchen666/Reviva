// Keep the reading column usable while sharing the desktop workspace.
const MIN_READING_SPACE = 384

export function tutorWidthBounds(workspaceWidth, pathOpen = true, pathWidth = 224, minReadingSpace = MIN_READING_SPACE) {
  const max = Math.min(640, Math.max(240, workspaceWidth - (pathOpen ? pathWidth : 0) - minReadingSpace))
  return { min: Math.min(320, max), max }
}

export function clampTutorWidth(width, workspaceWidth, pathOpen = true, pathWidth = 224, minReadingSpace = MIN_READING_SPACE) {
  const { min, max } = tutorWidthBounds(workspaceWidth, pathOpen, pathWidth, minReadingSpace)
  return Math.round(Math.max(min, Math.min(max, width)))
}

export function defaultTutorWidth(workspaceWidth, pathOpen = true, pathWidth = 224, minReadingSpace = MIN_READING_SPACE) {
  return clampTutorWidth(Math.min(420, workspaceWidth / 3), workspaceWidth, pathOpen, pathWidth, minReadingSpace)
}
