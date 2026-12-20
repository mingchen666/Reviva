import { performance } from 'node:perf_hooks'
import fs from 'node:fs'
import path from 'node:path'

let diagnosticFile = ''
function writeDevDiagnostic(message) {
  console.info(message)
  if (!diagnosticFile) return
  try {
    fs.appendFileSync(diagnosticFile, `[${new Date().toISOString()}] ${message}\n`)
  } catch { /* Diagnostics must never prevent a build. */ }
}

// These trees contain snapshots, indexes, generated output and shipped runtimes,
// not renderer source. Keep actual Electron/Vue code and Skill definitions watched.
export const DEV_WATCH_IGNORED = [
  /[/\\]\.tmp(?:[/\\]|$)/,
  /[/\\]\.codegraph(?:[/\\]|$)/,
  /[/\\]dist-electron(?:[/\\]|$)/,
  /[/\\]electron[/\\]builtin-assets[/\\]bin(?:[/\\]|$)/,
]

export function createDevBuildDiagnostics(label, { now = () => performance.now(), log = writeDevDiagnostic } = {}) {
  let started = 0
  let phase = 0
  const report = message => log(`[dev:${label}] ${message}`)
  const elapsed = since => `${Math.round(now() - since)}ms`
  return {
    name: `reviva:dev-build:${label}`,
    buildStart() {
      started = phase = now()
      report('开始构建依赖图')
    },
    buildEnd(error) {
      if (error) { report(`依赖图失败，耗时 ${elapsed(phase)}`); return }
      const ids = [...this.getModuleIds()]
      const local = ids.filter(id => !this.getModuleInfo(id)?.isExternal)
      const external = ids.filter(id => this.getModuleInfo(id)?.isExternal && !id.startsWith('node:') && id !== 'electron')
      report(`依赖图完成 ${elapsed(phase)}；本地模块 ${local.length} 个；运行时外部依赖：${external.join(', ') || '无'}`)
      phase = now()
    },
    renderStart() {
      report(`链接/Tree-shaking ${elapsed(phase)}`)
      phase = now()
    },
    generateBundle() {
      report(`生成代码 ${elapsed(phase)}`)
      phase = now()
    },
    writeBundle() {
      report(`写出/报告 ${elapsed(phase)}；累计 ${elapsed(started)}`)
    },
    closeBundle() {
      report(`本次构建结束 ${elapsed(started)}；构建进程 RSS ${Math.round(process.memoryUsage().rss / 1048576)}MiB`)
    },
  }
}

export function createDevServerDiagnostics({ now = () => performance.now(), log = writeDevDiagnostic } = {}) {
  let started = 0
  return {
    name: 'reviva:dev-server-diagnostics',
    apply: 'serve',
    configResolved(config) {
      started = now()
      if (log === writeDevDiagnostic) {
        diagnosticFile = path.join(config.root, '.tmp', 'dev-startup.log')
        try {
          fs.mkdirSync(path.dirname(diagnosticFile), { recursive: true })
          fs.writeFileSync(diagnosticFile, `[${new Date().toISOString()}] dev 启动计时开始\n`)
        } catch { diagnosticFile = '' }
      }
    },
    configureServer(server) {
      log(`[dev:server] 显式预构建依赖：${server.config.optimizeDeps.include.join(', ')}`)
      log('[dev:server] 文件监听排除 .tmp、.codegraph、dist-electron 和内置 bin；保留源码和 Skill 定义的热更新')
      server.ws?.on('reviva:route-load', (timing) => {
        if (typeof timing?.path !== 'string' || !timing.path.startsWith('/') || timing.path.length > 512) return
        if (![timing.moduleMs, timing.dataMs].every(value => Number.isFinite(value) && value >= 0)) return
        const route = timing.path.replace(/[\r\n]/g, '')
        log(`[dev:route] ${route}；组件/依赖准备（含 CSS）${Math.round(timing.moduleMs)}ms；共享数据等待 ${Math.round(timing.dataMs)}ms`)
      })
      server.watcher.once('ready', () => {
        const watched = server.watcher.getWatched()
        const entries = Object.values(watched).reduce((sum, names) => sum + names.length, 0)
        log(`[dev:server] 文件监听就绪 ${Math.round(now() - started)}ms；目录 ${Object.keys(watched).length} 个，条目 ${entries} 个`)
      })
    },
  }
}
