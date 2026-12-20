<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'

const appStore = useAppStore()
const isDark = computed(() => appStore.isDark)
const msg = useMessage()
const mbox = useMessageBox()
const { t, tm } = useI18n({ useScope: 'global' })

const loading = ref(true)
const saving = ref(false)
const status = ref(null)
const port = ref('1210')
const lanHost = ref('')
const visibleKey = ref('')
const showKey = ref(false)

const gateway = () => window.electronAPI?.localGateway
const available = computed(() => !!gateway())
const running = computed(() => !!status.value?.running)
const keyConfigured = computed(() => !!status.value?.apiKey?.configured)
const serviceAddress = computed(() => status.value?.address || `http://127.0.0.1:${port.value || 1210}`)
const maskedKey = computed(() => keyConfigured.value ? `msk_••••••••••••••••••••••••••••${status.value?.apiKey?.hint || ''}` : t('settings.localGateway.key.notCreated'))
const displayedKey = computed(() => showKey.value && visibleKey.value ? visibleKey.value : maskedKey.value)

const DOCS_URL = 'https://www.reviva.cn'

const endpointGroups = computed(() => [
  {
    label: t('settings.localGateway.api.groups.openai'),
    items: [
      {
        id: 'models', method: 'GET', path: '/v1/models', name: t('settings.localGateway.api.endpoints.models.name'), auth: true,
        desc: t('settings.localGateway.api.endpoints.models.description'),
        requestTitle: t('settings.localGateway.api.requestExample'), requestLang: 'bash',
        request: `curl http://127.0.0.1:1210/v1/models \\
  -H "Authorization: Bearer $REVIVA_API_KEY"`,
        responseTitle: t('settings.localGateway.api.responseExample'), responseLang: 'json',
        response: `{
  "object": "list",
  "data": [
    {
      "id": "agent_123",
      "object": "model",
      "owned_by": "reviva"
    }
  ]
}`,
        notes: tm('settings.localGateway.api.endpoints.models.notes'),
      },
      {
        id: 'chat', method: 'POST', path: '/v1/chat/completions', name: t('settings.localGateway.api.endpoints.chat.name'), auth: true,
        desc: t('settings.localGateway.api.endpoints.chat.description'),
        requestTitle: t('settings.localGateway.api.requestBody'), requestLang: 'json',
        request: `{
  "model": "agent_123",
  "messages": [
    { "role": "system", "content": "${t('settings.localGateway.api.examples.chatSystem')}" },
    { "role": "user", "content": "${t('settings.localGateway.api.examples.chatUser')}" }
  ],
  "stream": true,
  "stream_options": { "include_usage": true }
}`,
        responseTitle: t('settings.localGateway.api.streamResponse'), responseLang: 'sse',
        response: `data: {"id":"chatcmpl_xxx","object":"chat.completion.chunk","choices":[{"delta":{"content":"${t('settings.localGateway.api.examples.chatResponse')}"},"finish_reason":null}]}

data: [DONE]`,
        notes: tm('settings.localGateway.api.endpoints.chat.notes'),
      },
      {
        id: 'responses', method: 'POST', path: '/v1/responses', name: t('settings.localGateway.api.endpoints.responses.name'), auth: true,
        desc: t('settings.localGateway.api.endpoints.responses.description'),
        requestTitle: t('settings.localGateway.api.requestBody'), requestLang: 'json',
        request: `{
  "model": "agent_123",
  "instructions": "${t('settings.localGateway.api.examples.responsesInstructions')}",
  "input": "${t('settings.localGateway.api.examples.responsesInput')}",
  "tools": [{ "type": "web_search" }],
  "reasoning": { "effort": "high" },
  "stream": true
}`,
        responseTitle: t('settings.localGateway.api.streamEvents'), responseLang: 'text',
        response: `response.created
response.reasoning_summary_text.delta
response.output_text.delta
response.output_item.added / done
response.completed   ${t('settings.localGateway.api.examples.responsesCompletedComment')}
response.failed`,
        notes: tm('settings.localGateway.api.endpoints.responses.notes'),
      },
    ],
  },
  {
    label: t('settings.localGateway.api.groups.debug'),
    items: [
      {
        id: 'health', method: 'GET', path: '/api/v1/health', name: t('settings.localGateway.api.endpoints.health.name'), auth: false,
        desc: t('settings.localGateway.api.endpoints.health.description'),
        requestTitle: t('settings.localGateway.api.requestExample'), requestLang: 'bash',
        request: `curl http://127.0.0.1:1210/api/v1/health`,
        responseTitle: t('settings.localGateway.api.responseExample'), responseLang: 'json',
        response: `{
  "service": "reviva-local-gateway",
  "status": "ok",
  "protocolVersion": "1.0",
  "appVersion": "0.2.1-beta",
  "instanceId": "public-instance-fingerprint",
  "lanEnabled": false
}`,
        notes: tm('settings.localGateway.api.endpoints.health.notes'),
      },
      {
        id: 'status', method: 'GET', path: '/api/v1/gateway/status', name: t('settings.localGateway.api.endpoints.gatewayStatus.name'), auth: true,
        desc: t('settings.localGateway.api.endpoints.gatewayStatus.description'),
        requestTitle: t('settings.localGateway.api.requestExample'), requestLang: 'bash',
        request: `curl http://127.0.0.1:1210/api/v1/gateway/status \\
  -H "Authorization: Bearer $REVIVA_API_KEY"`,
        responseTitle: t('settings.localGateway.api.responseExample'), responseLang: 'json',
        response: `{
  "running": true,
  "address": "http://127.0.0.1:1210",
  "host": "127.0.0.1",
  "port": 1210,
  "enabled": true,
  "lanEnabled": false,
  "configuredPort": 1210,
  "configuredHost": "127.0.0.1",
  "apiKey": {
    "configured": true,
    "enabled": true,
    "hint": "C8oZ",
    "status": "enabled"
  },
  "protocolVersion": "1.0"
}`,
        notes: tm('settings.localGateway.api.endpoints.gatewayStatus.notes'),
      },
    ],
  },
])

function methodClass(method) {
  const map = {
    GET: isDark.value ? 'bg-emerald-400/10 text-emerald-400' : 'bg-emerald-50 text-emerald-600',
    POST: isDark.value ? 'bg-amber-400/10 text-amber-400' : 'bg-amber-50 text-amber-600',
    DELETE: isDark.value ? 'bg-red-400/10 text-red-400' : 'bg-red-50 text-red-600',
  }
  return map[method] || (isDark.value ? 'bg-white/6 text-wt-aux' : 'bg-l4 text-lt-aux')
}

/* ── 代码高亮（静态示例，轻量正则即可） ── */
function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
function highlightJson(code) {
  return escapeHtml(code).replace(
    /("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?/g,
    (m, str, colon, bool) => {
      if (str) return colon ? `<span class="tk-key">${str}</span>${colon}` : `<span class="tk-str">${str}</span>`
      if (bool) return `<span class="tk-bool">${bool}</span>`
      return `<span class="tk-num">${m}</span>`
    },
  )
}
function highlightBash(code) {
  return escapeHtml(code).replace(
    /\b(curl(?:\.exe)?)\b|(https?:\/\/[^\s"']+)|(^|\s)(-{1,2}[A-Za-z][\w-]*)|("[^"]*")|(#[^\n]*)/g,
    (m, kw, url, pre, flag, str, cmt) => {
      if (kw) return `<span class="tk-kw">${kw}</span>`
      if (url) return `<span class="tk-url">${url}</span>`
      if (flag) return `${pre}<span class="tk-flag">${flag}</span>`
      if (str) return `<span class="tk-str">${str}</span>`
      if (cmt) return `<span class="tk-cmt">${cmt}</span>`
      return m
    },
  )
}
function highlightSse(code) {
  return escapeHtml(code)
    .replace(/^(data)(:)/gm, '<span class="tk-kw">$1</span>$2')
    .replace(/\[DONE\]/g, '<span class="tk-bool">[DONE]</span>')
}
function codeHtml(code, lang) {
  if (lang === 'json') return highlightJson(code)
  if (lang === 'bash') return highlightBash(code)
  if (lang === 'sse') return highlightSse(code)
  return escapeHtml(code)
}
function langMeta(lang) {
  const map = {
    json: { label: 'JSON', dot: '#eab308' },
    bash: { label: 'cURL', dot: '#34d399' },
    sse: { label: 'SSE', dot: '#38bdf8' },
    text: { label: 'TEXT', dot: '#9ca3af' },
  }
  return map[lang] || { label: (lang || '').toUpperCase(), dot: '#9ca3af' }
}

/* ── 接口详情抽屉 ── */
const activeEndpoint = ref(null)
function openEndpoint(ep) { activeEndpoint.value = ep }
function closeDrawer() { activeEndpoint.value = null }
function onEsc(e) { if (e.key === 'Escape') closeDrawer() }
watch(activeEndpoint, (ep) => {
  document.body.style.overflow = ep ? 'hidden' : ''
  if (ep) document.addEventListener('keydown', onEsc)
  else document.removeEventListener('keydown', onEsc)
})
const drawerBlocks = computed(() => {
  const ep = activeEndpoint.value
  if (!ep) return []
  return [
    { title: ep.requestTitle, code: ep.request, lang: ep.requestLang },
    { title: ep.responseTitle, code: ep.response, lang: ep.responseLang },
  ]
})

function openDocs() {
  window.electronAPI?.openExternal?.(DOCS_URL)
}

/* ── 测试连接 ── */
const testing = ref(false)
const testResult = ref(null)
async function testConnection() {
  if (!running.value || testing.value) return
  testing.value = true
  testResult.value = null
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5000)
    const res = await fetch(`${serviceAddress.value}/api/v1/health`, { signal: controller.signal })
    clearTimeout(timer)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    testResult.value = { ok: true, message: data?.status === 'ok' ? t('settings.localGateway.status.reachableVersion', { version: data.appVersion || '?' }) : t('settings.localGateway.status.reachable') }
  } catch (error) {
    testResult.value = { ok: false, message: error?.name === 'AbortError' ? t('settings.localGateway.status.timeout') : t('settings.localGateway.status.unreachable') }
  } finally {
    testing.value = false
  }
}
watch([serviceAddress, running], () => { testResult.value = null })

function isLanIpv4(value) {
  const parts = String(value || '').trim().split('.')
  if (parts.length !== 4 || parts.some(part => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return false
  const first = Number(parts[0])
  return first !== 0 && first !== 127 && first < 224
}

async function refreshStatus() {
  if (!available.value) { loading.value = false; return }
  loading.value = true
  try {
    const next = await gateway().getStatus()
    status.value = next
    port.value = String(next?.configuredPort || 1210)
    lanHost.value = next?.lanHost || ''
  } catch (error) {
    msg.error(error?.message || t('settings.localGateway.errors.readStatus'))
  } finally {
    loading.value = false
  }
}

async function updateConfig(patch, successText = '') {
  if (!available.value || saving.value) return
  saving.value = true
  try {
    status.value = await gateway().updateConfig(patch)
    port.value = String(status.value?.configuredPort || 1210)
    if (successText) msg.success(successText)
  } catch (error) {
    msg.error(error?.message || t('settings.localGateway.errors.saveSettings'))
    await refreshStatus()
  } finally {
    saving.value = false
  }
}

async function toggleService() {
  await updateConfig({ enabled: !status.value?.enabled }, status.value?.enabled ? t('settings.localGateway.status.disabled') : t('settings.localGateway.status.enabled'))
}
async function savePort() {
  const value = Number(port.value)
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    msg.warning(t('settings.localGateway.listener.invalidPort'))
    port.value = String(status.value?.configuredPort || 1210)
    return
  }
  if (value === Number(status.value?.configuredPort || 1210)) return
  await updateConfig({ port: value }, t('settings.localGateway.listener.portSaved'))
}
async function toggleLan() {
  if (!status.value?.lanEnabled && !isLanIpv4(lanHost.value)) {
    msg.warning(t('settings.localGateway.listener.invalidLanAddressExample'))
    return
  }
  await updateConfig({ lanEnabled: !status.value?.lanEnabled, lanHost: lanHost.value.trim() },
    status.value?.lanEnabled ? t('settings.localGateway.listener.lanClosed') : t('settings.localGateway.listener.lanOpened'))
}
async function saveLanHost() {
  const value = lanHost.value.trim()
  if (value && !isLanIpv4(value)) { msg.warning(t('settings.localGateway.listener.invalidLanAddress')); return }
  if (value === String(status.value?.lanHost || '')) return
  await updateConfig({ lanHost: value }, t('settings.localGateway.listener.lanAddressSaved'))
}
async function createKey() {
  if (!available.value) return
  try {
    const result = await gateway().createKey()
    visibleKey.value = result.key
    showKey.value = true
    await refreshStatus()
    msg.success(t('settings.localGateway.key.created'))
  } catch (error) { msg.error(error?.message || t('settings.localGateway.key.createFailed')) }
}
async function resetKey() {
  const confirmed = await mbox.confirm({
    title: t('settings.localGateway.key.regenerateTitle'),
    subtitle: t('settings.localGateway.key.regenerateSubtitle'),
    message: t('settings.localGateway.key.regenerateMessage'),
    variant: 'warning', confirmText: t('settings.localGateway.key.regenerateConfirm'), cancelText: t('common.cancel'),
  })
  if (!confirmed) return
  try {
    const result = await gateway().resetKey()
    visibleKey.value = result.key
    showKey.value = true
    await refreshStatus()
    msg.success(t('settings.localGateway.key.regenerateSuccess'))
  } catch (error) { msg.error(error?.message || t('settings.localGateway.key.regenerateFailed')) }
}
async function copyText(text, successText) {
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    msg.success(successText)
  } catch { msg.error(t('settings.localGateway.errors.copyFailed')) }
}
async function toggleKeyVisibility() {
  if (!keyConfigured.value) return
  if (!visibleKey.value) {
    try { visibleKey.value = await gateway().getKey() }
    catch (error) { msg.error(error?.message || t('settings.localGateway.key.readFailed')); return }
  }
  if (!visibleKey.value) { msg.error(t('settings.localGateway.key.unreadable')); return }
  showKey.value = !showKey.value
}
async function restartService() {
  if (!available.value || saving.value) return
  saving.value = true
  try {
    status.value = await gateway().restart()
    msg.success(t('settings.localGateway.status.restarted'))
  } catch (error) { msg.error(error?.message || t('settings.localGateway.status.restartFailed')) }
  finally { saving.value = false }
}

onMounted(refreshStatus)
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onEsc)
  document.body.style.overflow = ''
})
</script>

<template>
  <div class="max-w-6xl mx-auto px-6 lg:px-8 py-6 space-y-5">
    <div class="rounded-xl p-3" :class="isDark ? 'bg-brand-400/6 border border-brand-400/20' : 'bg-blue-50/60 border border-blue-100'">
      <div class="flex items-start gap-2.5">
        <i class="ri-server-line text-brand-400 text-[15px] mt-[1px]" />
        <div class="flex-1 min-w-0">
          <div class="text-[12px] font-semibold mb-0.5" :class="isDark ? 'text-brand-400' : 'text-brand-600'">{{ t('settings.localGateway.intro.title') }}</div>
          <p class="text-[11px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.localGateway.intro.description') }}</p>
        </div>
      </div>
    </div>

    <div v-if="!available" class="rounded-xl p-4" :class="isDark ? 'bg-red-400/6 border border-red-400/20' : 'bg-red-50 border border-red-100'">
      <div class="text-[12px] font-semibold text-red-400">{{ t('settings.localGateway.intro.unavailable') }}</div>
    </div>

    <template v-else>
      <div class="rounded-xl p-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
        <div class="flex items-center justify-between gap-4">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-9 h-9 rounded-lg flex items-center justify-center" :class="running ? (isDark ? 'bg-emerald-400/10 text-emerald-400' : 'bg-emerald-50 text-emerald-600') : (isDark ? 'bg-white/5 text-wt-dim' : 'bg-l4 text-lt-aux')">
              <i :class="running ? 'ri-wifi-line' : 'ri-wifi-off-line'" class="text-[17px]" />
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2">
                <span class="text-[13px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('settings.localGateway.status.title') }}</span>
                <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold" :class="running ? (isDark ? 'bg-emerald-400/10 text-emerald-400' : 'bg-emerald-50 text-emerald-600') : (isDark ? 'bg-white/5 text-wt-dim' : 'bg-l4 text-lt-aux')">{{ loading ? t('settings.localGateway.status.loading') : running ? t('settings.localGateway.status.running') : t('settings.localGateway.status.stopped') }}</span>
              </div>
              <div class="text-[11px] font-mono truncate mt-0.5" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ serviceAddress }}</div>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button class="h-8 px-3 rounded-lg text-[11px] font-medium disabled:opacity-40" :class="isDark ? 'bg-d0 border border-d4 text-wt-sub hover:bg-white/5' : 'bg-l2 border border-bdrF text-lt-sub hover:bg-l4'" :disabled="saving || !status?.enabled" @click="restartService">
              <i class="ri-refresh-line mr-1" />{{ t('settings.localGateway.status.restart') }}
            </button>
            <div class="toggle" :class="status?.enabled ? 'on' : (isDark ? 'off' : 'light-off')" @click="toggleService" />
          </div>
        </div>
      </div>

      <div class="rounded-xl p-4 space-y-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
        <div>
          <div class="flex items-center gap-2 mb-1"><i class="ri-router-line text-brand-400 text-[15px]" /><span class="section-title text-[13px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.localGateway.listener.title') }}</span></div>
          <p class="text-[11px]" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.localGateway.listener.description') }}</p>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-[11px] font-semibold mb-1" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.localGateway.listener.port') }}</label>
            <input v-model="port" type="number" min="1" max="65535" class="w-full h-8 px-3 rounded-lg text-[14px] font-mono outline-none" :class="isDark ? 'bg-d0 border border-d4 text-wt-sub focus:border-brand-400/40' : 'bg-l2 border border-bdrF text-lt-sub focus:border-brand-400'" @blur="savePort">
          </div>
          <div>
            <label class="block text-[11px] font-semibold mb-1" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.localGateway.listener.localAddress') }}</label>
            <div class="h-8 px-3 rounded-lg flex items-center justify-between font-mono text-[14px]" :class="isDark ? 'bg-d0 border border-d4 text-wt-aux' : 'bg-l2 border border-bdrF text-lt-aux'">
              <span class="truncate">http://127.0.0.1:{{ port || 1210 }}</span>
              <button class="ml-2" @click="copyText(`http://127.0.0.1:${port || 1210}`, t('settings.localGateway.listener.localAddressCopied'))"><i class="ri-file-copy-line" /></button>
            </div>
          </div>
        </div>

        <div class="pt-3 border-t" :class="isDark ? 'border-d4' : 'border-bdrF'">
          <div class="flex items-center justify-between gap-4">
            <div>
              <div class="text-[12px] font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.localGateway.listener.allowLan') }}</div>
              <div class="text-[10px] mt-0.5" :class="isDark ? 'text-amber-400' : 'text-amber-600'">{{ t('settings.localGateway.listener.lanWarning') }}</div>
            </div>
            <div class="toggle" :class="status?.lanEnabled ? 'on' : (isDark ? 'off' : 'light-off')" @click="toggleLan" />
          </div>
          <div class="mt-3">
            <label class="block text-[11px] font-semibold mb-1" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.localGateway.listener.lanAddress') }}</label>
            <input v-model="lanHost" type="text" placeholder="192.168.1.20" class="w-full h-8 px-3 rounded-lg text-[14px] font-mono outline-none" :class="isDark ? 'bg-d0 border border-d4 text-wt-sub focus:border-amber-400/40' : 'bg-l2 border border-bdrF text-lt-sub focus:border-amber-400'" @blur="saveLanHost">
          </div>
        </div>
      </div>

      <div class="rounded-xl p-4 space-y-3" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
        <div class="flex items-center justify-between gap-3">
          <div>
            <div class="flex items-center gap-2"><i class="ri-key-2-line text-amber-400 text-[15px]" /><span class="section-title text-[13px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">API Key</span></div>
            <p class="text-[11px] mt-1" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ t('settings.localGateway.key.description') }}</p>
          </div>
          <button v-if="!keyConfigured" class="h-8 px-3 rounded-lg text-[11px] font-semibold bg-brand-500 text-white hover:bg-brand-600" @click="createKey">{{ t('settings.localGateway.key.create') }}</button>
          <button v-else class="h-8 px-3 rounded-lg text-[11px] font-medium" :class="isDark ? 'bg-d0 border border-d4 text-wt-sub hover:border-amber-400/30' : 'bg-l2 border border-bdrF text-lt-sub hover:border-amber-300'" @click="resetKey">{{ t('settings.localGateway.key.regenerate') }}</button>
        </div>

        <div class="h-8 px-3 rounded-lg flex items-center gap-2" :class="isDark ? 'bg-d0 border border-d4' : 'bg-l2 border border-bdrF'">
          <code class="flex-1 min-w-0 truncate text-[14.5px]" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ displayedKey }}</code>
          <button v-if="keyConfigured" class="shrink-0 text-[11.5px] text-brand-400" @click="toggleKeyVisibility"><i :class="showKey ? 'ri-eye-off-line' : 'ri-eye-line'" class="mr-1" />{{ showKey ? t('settings.localGateway.key.hide') : t('settings.localGateway.key.show') }}</button>
          <button v-if="showKey && visibleKey" class="shrink-0 text-[11.5px] text-brand-400" @click="copyText(visibleKey, t('settings.localGateway.key.copied'))"><i class="ri-file-copy-line mr-1" />{{ t('settings.localGateway.key.copy') }}</button>
        </div>
      </div>

      <!-- ═══ 接口速查 ═══ -->
      <div class="rounded-xl p-4 space-y-3" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
        <div class="flex items-center justify-between gap-3 flex-wrap">
          <div class="flex items-center gap-2">
            <i class="ri-plug-line text-brand-400 text-[15px]" />
            <span class="section-title text-[13px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.localGateway.api.title') }}</span>
          </div>
          <div class="flex items-center gap-2">
            <Transition name="fade">
              <span v-if="testResult" class="flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-semibold"
                :class="testResult.ok ? (isDark ? 'bg-emerald-400/10 text-emerald-400' : 'bg-emerald-50 text-emerald-600') : (isDark ? 'bg-red-400/10 text-red-400' : 'bg-red-50 text-red-600')">
                <span class="w-1.5 h-1.5 rounded-full" :class="testResult.ok ? 'bg-emerald-400' : 'bg-red-400'" />
                {{ testResult.message }}
              </span>
            </Transition>
            <button class="h-7 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              :class="isDark ? 'bg-d0 border border-d4 text-wt-sub hover:bg-white/5' : 'bg-l2 border border-bdrF text-lt-sub hover:bg-l4'"
              :disabled="!running || testing"
              :title="running ? t('settings.localGateway.status.testTitle') : t('settings.localGateway.status.enableFirst')"
              @click="testConnection">
              <i :class="testing ? 'ri-loader-4-line animate-spin' : 'ri-pulse-line'" />
              {{ testing ? t('settings.localGateway.status.testing') : t('settings.localGateway.status.test') }}
            </button>
          </div>
        </div>

        <!-- 引导文案 -->
        <p class="text-[11px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
          {{ t('settings.localGateway.api.guide') }}
        </p>

        <!-- 基础地址 -->
        <div class="h-9 px-3 rounded-lg flex items-center gap-2.5" :class="isDark ? 'bg-d0 border border-d4' : 'bg-l2 border border-bdrF'">
          <span class="text-[11px] shrink-0" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.localGateway.api.requestAddress') }}</span>
          <code class="flex-1 min-w-0 truncate text-[13px] font-mono" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ serviceAddress }}</code>
          <button class="shrink-0 text-[13px] transition-colors" :class="isDark ? 'text-wt-aux hover:text-brand-400' : 'text-lt-aux hover:text-brand-500'" @click="copyText(serviceAddress, t('settings.localGateway.api.baseAddressCopied'))">
            <i class="ri-file-copy-line" />
          </button>
        </div>

        <!-- 端点列表 -->
        <div class="space-y-3">
          <div v-for="group in endpointGroups" :key="group.label">
            <div class="text-[10.5px] font-semibold mb-1.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ group.label }}</div>
            <div class="space-y-0.5">
              <button v-for="ep in group.items" :key="ep.id"
                class="group w-full flex items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors"
                :class="isDark ? 'hover:bg-white/3' : 'hover:bg-l4/60'"
                @click="openEndpoint(ep)">
                <span class="w-12 shrink-0 text-center py-0.5 rounded text-[10px] font-bold font-mono" :class="methodClass(ep.method)">{{ ep.method }}</span>
                <code class="flex-1 min-w-0 truncate text-[12px] font-mono" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ ep.path }}</code>
                <span class="hidden sm:block shrink-0 text-[11px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ ep.name }}</span>
                <i class="ri-arrow-right-s-line text-[16px] shrink-0 opacity-40 group-hover:opacity-100 transition-opacity" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'" />
              </button>
            </div>
          </div>
        </div>

        <!-- 官方文档 -->
        <div class="flex items-center justify-between gap-3 pt-3 border-t" :class="isDark ? 'border-d4' : 'border-bdrF'">
          <span class="text-[11px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.localGateway.api.coreFooter') }}</span>
          <button class="flex items-center gap-1 text-[11.5px] font-semibold text-brand-400 transition-colors" :class="isDark ? 'hover:text-brand-300' : 'hover:text-brand-500'" @click="openDocs">
            {{ t('settings.localGateway.api.openDocs') }} <i class="ri-external-link-line text-[12px]" />
          </button>
        </div>
      </div>
    </template>

    <!-- ═══ 接口详情抽屉 ═══ -->
    <Teleport to="body">
      <Transition name="drawer">
        <div v-if="activeEndpoint" class="fixed inset-0 z-50">
          <div class="absolute inset-0 bg-black/40" @click="closeDrawer" />
          <div class="drawer-panel absolute right-0 top-0 h-full w-full max-w-lg flex flex-col shadow-2xl"
            :class="isDark ? 'bg-d2 border-l border-bdr' : 'bg-white border-l border-bdrF'">

            <!-- 头部 -->
            <div class="shrink-0 px-5 py-4 border-b" :class="isDark ? 'border-bdr' : 'border-bdrF'">
              <div class="flex items-center gap-2.5">
                <span class="w-14 shrink-0 text-center py-1 rounded text-[11px] font-bold font-mono" :class="methodClass(activeEndpoint.method)">{{ activeEndpoint.method }}</span>
                <code class="flex-1 min-w-0 truncate text-[14px] font-mono font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ activeEndpoint.path }}</code>
                <button class="w-7 h-7 rounded-lg flex items-center justify-center transition-colors shrink-0" :class="isDark ? 'text-wt-aux hover:bg-white/5' : 'text-lt-aux hover:bg-l4'" @click="closeDrawer">
                  <i class="ri-close-line text-[18px]" />
                </button>
              </div>
              <div class="flex items-center gap-2 mt-2">
                <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0"
                  :class="activeEndpoint.auth ? (isDark ? 'bg-amber-400/10 text-amber-400' : 'bg-amber-50 text-amber-600') : (isDark ? 'bg-emerald-400/10 text-emerald-400' : 'bg-emerald-50 text-emerald-600')">
                  {{ activeEndpoint.auth ? t('settings.localGateway.api.authRequired') : t('settings.localGateway.api.authNotRequired') }}
                </span>
                <span class="text-[11px] truncate" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ activeEndpoint.name }}</span>
              </div>
              <!-- URL 栏 -->
              <div class="mt-3 h-8 px-3 rounded-lg flex items-center gap-2" :class="isDark ? 'bg-d0 border border-d4' : 'bg-l2 border border-bdrF'">
                <code class="flex-1 min-w-0 truncate text-[11.5px] font-mono" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ serviceAddress + activeEndpoint.path }}</code>
                <button class="shrink-0 text-[13px] transition-colors" :class="isDark ? 'text-wt-aux hover:text-brand-400' : 'text-lt-aux hover:text-brand-500'" @click="copyText(serviceAddress + activeEndpoint.path, t('settings.localGateway.api.endpointCopied'))">
                  <i class="ri-file-copy-line" />
                </button>
              </div>
            </div>

            <!-- 内容 -->
            <div class="flex-1 overflow-y-auto thin-scroll px-5 py-4 space-y-4">
              <p class="text-[12px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-sub'">{{ activeEndpoint.desc }}</p>

              <!-- 请求 / 响应代码块 -->
              <div v-for="b in drawerBlocks" :key="b.title">
                <div class="text-[11px] font-semibold mb-1.5" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ b.title }}</div>
                <div class="overflow-hidden rounded-lg border" :class="isDark ? 'border-white/8' : 'border-black/10'">
                  <div class="flex items-center gap-2 px-3 h-8" :class="isDark ? 'bg-white/5 border-b border-white/8' : 'bg-black/4 border-b border-black/8'">
                    <span class="w-1.5 h-1.5 rounded-full shrink-0" :style="{ background: langMeta(b.lang).dot }" />
                    <span class="text-[10px] font-mono font-semibold tracking-wider" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ langMeta(b.lang).label }}</span>
                    <button class="ml-auto flex items-center gap-1 text-[10.5px] font-medium transition-colors"
                      :class="isDark ? 'text-wt-aux hover:text-wt-main' : 'text-lt-aux hover:text-lt-main'"
                      @click="copyText(b.code, t('settings.localGateway.api.clipboardCopied'))">
                      <i class="ri-file-copy-line text-[12px]" />{{ t('settings.localGateway.key.copy') }}
                    </button>
                  </div>
                  <pre class="code-pre overflow-x-auto p-3.5 text-[11.5px] leading-relaxed"
                    :class="isDark ? 'bg-[#0d0e13] text-[#c0caf5] hl-dark' : 'bg-[#f6f8fa] text-[#24292f] hl-light'"><code v-html="codeHtml(b.code, b.lang)" /></pre>
                </div>
              </div>

              <!-- 要点 -->
              <div v-if="activeEndpoint.notes?.length">
                <div class="text-[11px] font-semibold mb-2" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('settings.localGateway.api.detailsTitle') }}</div>
                <ul class="space-y-1.5">
                  <li v-for="(note, i) in activeEndpoint.notes" :key="i" class="flex gap-2 text-[11.5px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                    <span class="w-1 h-1 rounded-full mt-1.5 shrink-0 bg-brand-400" />
                    <span>{{ note }}</span>
                  </li>
                </ul>
              </div>
            </div>

            <!-- 底部 -->
            <div class="shrink-0 px-5 py-3.5 border-t flex items-center justify-between gap-3" :class="isDark ? 'border-bdr' : 'border-bdrF'">
              <span class="text-[11px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('settings.localGateway.api.detailsFooter') }}</span>
              <button class="flex items-center gap-1 text-[11.5px] font-semibold text-brand-400 transition-colors" :class="isDark ? 'hover:text-brand-300' : 'hover:text-brand-500'" @click="openDocs">
                {{ t('settings.localGateway.api.openDocs') }} <i class="ri-external-link-line text-[12px]" />
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.toggle{width:32px;height:18px;border-radius:9px;position:relative;cursor:pointer;transition:background .2s;flex-shrink:0}
.toggle::after{content:'';position:absolute;width:14px;height:14px;border-radius:50%;top:2px;left:2px;transition:transform .2s;background:#fff}
.toggle.on{background:var(--brand)}
.toggle.on::after{transform:translateX(14px)}
.toggle.off{background:#555568}
.toggle.light-off{background:#b0b0ba}

.fade-enter-active,.fade-leave-active{transition:opacity .2s ease}
.fade-enter-from,.fade-leave-to{opacity:0}

/* 抽屉动画 */
.drawer-enter-active,.drawer-leave-active{transition:opacity .25s ease}
.drawer-enter-active .drawer-panel,.drawer-leave-active .drawer-panel{transition:transform .28s cubic-bezier(.22,.8,.36,1)}
.drawer-enter-from,.drawer-leave-to{opacity:0}
.drawer-enter-from .drawer-panel,.drawer-leave-to .drawer-panel{transform:translateX(100%)}

/* 代码块 */
pre.code-pre{
  font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;
  white-space:pre;
  tab-size:2;
}
/* 深色主题 token 配色（Tokyo Night 系） */
.hl-dark :deep(.tk-key){color:#7aa2f7}
.hl-dark :deep(.tk-str){color:#9ece6a}
.hl-dark :deep(.tk-num){color:#ff9e64}
.hl-dark :deep(.tk-bool){color:#bb9af7}
.hl-dark :deep(.tk-kw){color:#7dcfff}
.hl-dark :deep(.tk-flag){color:#e0af68}
.hl-dark :deep(.tk-url){color:#73daca}
.hl-dark :deep(.tk-cmt){color:#565f89}
/* 浅色主题 token 配色（GitHub 系） */
.hl-light :deep(.tk-key){color:#0550ae}
.hl-light :deep(.tk-str){color:#116329}
.hl-light :deep(.tk-num){color:#953800}
.hl-light :deep(.tk-bool){color:#8250df}
.hl-light :deep(.tk-kw){color:#0969da}
.hl-light :deep(.tk-flag){color:#9a6700}
.hl-light :deep(.tk-url){color:#0969da}
.hl-light :deep(.tk-cmt){color:#6e7781}
</style>
