import fs from 'node:fs'
import path from 'node:path'

export function createStartupMetrics({ enabled = false, now = () => performance.now(), uptime = () => process.uptime(), log = console.info, logFile = '' } = {}) {
  const started = now()
  let previous = started
  return {
    mark(label) {
      if (!enabled) return
      const current = now()
      const message = `[dev:startup] ${label}；本段 ${Math.round(current - previous)}ms；进入主模块后 ${Math.round(current - started)}ms；进程已运行 ${Math.round(uptime() * 1000)}ms`
      log(message)
      if (logFile) {
        try {
          fs.mkdirSync(path.dirname(logFile), { recursive: true })
          fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${message}\n`)
        } catch { /* Diagnostics must never prevent application startup. */ }
      }
      previous = current
    },
  }
}
