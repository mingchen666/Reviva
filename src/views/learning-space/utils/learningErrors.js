export function cleanErrorMessage(error, fallback) {
  const raw = String(error?.message || '').trim()
  const cleaned = raw.replace(/^Error (?:invoking remote method|occurred in handler for) ['"][^'"]+['"]:\s*(?:Error:\s*)?/i, '').trim()
  return cleaned || fallback
}
