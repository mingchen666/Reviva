import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export const USAGE_STATS_ENDPOINT = 'https://stats.reviva.cn/api/report'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function normalizeVersion(value) {
  if (typeof value !== 'string' || value.length > 64) return ''
  const match = /^v?(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(value)
  if (!match) return ''
  const suffix = match[4]?.split('.') ?? []
  if (suffix.some(part => /^\d+$/.test(part) && part.length > 1 && part[0] === '0')) return ''
  return match.slice(1, 4).join('.') + (suffix.length ? '-' + suffix.join('.') : '')
}

/**
 * 累计运行设备与版本统计。只发送随机安装编号、版本和固定事件 run。
 * 默认关闭，由 main.js 仅为正式打包版开启；不监听操作、不采集活跃。
 * 每个进程最多尝试一次，失败下次启动重试，同版本确认成功后不再发送。
 */
export class UsageStatsService {
  constructor({ stateRoot, version, enabled = false, endpoint = USAGE_STATS_ENDPOINT,
    fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {}) {
    this._version = normalizeVersion(version)
    this._endpoint = endpoint
    this._fetch = fetchImpl
    this._timeoutMs = timeoutMs
    this._enabled = enabled && !!stateRoot && !!this._version && typeof fetchImpl === 'function'
    try {
      const url = new URL(endpoint)
      this._enabled = this._enabled && url.protocol === 'https:' && !url.username && !url.password
        && !url.search && !url.hash
    } catch {
      this._enabled = false
    }
    this._directory = stateRoot ? path.join(stateRoot, 'usage-stats') : ''
    this._idPath = path.join(this._directory, 'installation-id')
    this._ackPath = path.join(this._directory, 'confirmed.json')
    this._timer = null
    this._attempt = null
    this._controller = null
    this._cancelRequest = null
    this._disposed = false
  }

  start(delayMs = 3000) {
    if (!this._enabled || this._disposed || this._timer || this._attempt) return
    this._timer = setTimeout(() => {
      this._timer = null
      void this.reportRun()
    }, delayMs)
    this._timer.unref?.()
  }

  reportRun() {
    if (!this._enabled || this._disposed) return Promise.resolve({ ok: false, skipped: true })
    // 并发调用共用同一次尝试，失败也不在本次进程内循环重试。
    if (!this._attempt) {
      this._attempt = this._report().catch(() => ({ ok: false, retryNextLaunch: true }))
    }
    return this._attempt
  }

  dispose() {
    this._disposed = true
    clearTimeout(this._timer)
    this._timer = null
    this._controller?.abort()
    this._cancelRequest?.(new Error('Usage statistics stopped'))
  }

  async _installationId() {
    await fs.mkdir(this._directory, { recursive: true })
    let value
    try {
      value = await fs.readFile(this._idPath, 'utf8')
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      const candidate = randomUUID()
      try {
        // wx 防止允许多实例时两个进程覆盖对方的安装编号。
        await fs.writeFile(this._idPath, candidate + '\n', { encoding: 'utf8', flag: 'wx', mode: 0o600 })
        return candidate
      } catch (writeError) {
        if (writeError.code !== 'EEXIST') throw writeError
        value = await fs.readFile(this._idPath, 'utf8')
      }
    }
    const id = value.trim()
    // 已有文件损坏或正在被另一进程首次写入时，本次放弃，不生成临时编号重复计数。
    if (!UUID.test(id)) throw new Error('Invalid installation identifier')
    return id.toLowerCase()
  }

  async _readConfirmation() {
    try {
      const value = JSON.parse(await fs.readFile(this._ackPath, 'utf8'))
      return value && typeof value === 'object' ? value : {}
    } catch {
      return {}
    }
  }

  async _saveState(value) {
    const temporaryPath = this._ackPath + '.tmp-' + process.pid + '-' + randomUUID()
    try {
      await fs.writeFile(temporaryPath, JSON.stringify(value, null, 2), { encoding: 'utf8', mode: 0o600 })
      await fs.rename(temporaryPath, this._ackPath)
    } finally {
      await fs.rm(temporaryPath, { force: true }).catch(() => {})
    }
  }

  async _report() {
    const installationId = await this._installationId()
    const confirmation = await this._readConfirmation()
    if (this._disposed) return { ok: false, skipped: true }
    if (!confirmation.pendingVersion && confirmation.lastReportedVersion === this._version
      && confirmation.endpoint === this._endpoint) {
      return { ok: true, skipped: true }
    }
    // 网络断开时服务端可能已经落库。保留待确认标记，避免用户回退旧版本后
    // 因为旧确认记录恰好匹配而跳过上报，令服务端一直保留未确认的新版本。
    await this._saveState({
      lastReportedVersion: confirmation.endpoint === this._endpoint ? confirmation.lastReportedVersion ?? '' : '',
      endpoint: this._endpoint,
      pendingVersion: this._version,
    })
    if (this._disposed) return { ok: false, skipped: true }
    const controller = new AbortController()
    this._controller = controller
    let timer
    try {
      const operation = (async () => {
        const response = await this._fetch(this._endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ installationId, version: this._version, event: 'run' }),
          signal: controller.signal,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
          cache: 'no-store',
        })
        if (!response.ok) throw new Error('Usage report not accepted')
        const value = await response.json()
        if (value?.ok !== true || value.event !== 'run' || value.version !== this._version) {
          throw new Error('Usage report was not acknowledged')
        }
      })()
      const deadline = new Promise((_, reject) => {
        this._cancelRequest = reject
        // 同时限制请求和读取响应的时间，不只等待 fetch 返回响应头。
        timer = setTimeout(() => {
          controller.abort()
          reject(new Error('Usage report timed out'))
        }, this._timeoutMs)
      })
      await Promise.race([operation, deadline])
      if (this._disposed) return { ok: false, skipped: true }
      await this._saveState({
        lastReportedVersion: this._version,
        endpoint: this._endpoint,
        confirmedAt: new Date().toISOString(),
      })
      return { ok: true, skipped: false }
    } finally {
      clearTimeout(timer)
      this._controller = null
      this._cancelRequest = null
    }
  }
}
