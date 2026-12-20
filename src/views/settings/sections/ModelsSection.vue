<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import { useSettingsStore } from '@/stores/settings'
import { useUserStore } from '@/stores/user'
import { useUserProfileStore } from '@/stores/userProfile'
import { cloudLlmApi } from '@/apis/cloudLlm'
import MsModal from '@/components/MsModal/MsModal.vue'
import { useMessage } from '@/components/MsMessage/useMessage'
import { t, resolvedLocale } from '@/i18n'
import ProviderSidebar from './model-components/ProviderSidebar.vue'
import ProviderHeader from './model-components/ProviderHeader.vue'
import ProviderConfigPanel from './model-components/ProviderConfigPanel.vue'
import OfficialProviderPanel from './model-components/OfficialProviderPanel.vue'
import ModelList from './model-components/ModelList.vue'
import OfficialUsageRecords from './model-components/OfficialUsageRecords.vue'

const appStore = useAppStore()
const settingsStore = useSettingsStore()
const userStore = useUserStore()
const userProfileStore = useUserProfileStore()
const msg = useMessage()
const copy = (key, params) => t(`settings.models.${key}`, params)
const isDark = computed(() => appStore.isDark)
const accentHex = computed(() => settingsStore.currentAccentHex)

const selectedProviderId = ref(null)
const showApiKeys = ref({})
const fetchingModels = ref(false)
const fetchError = ref(null)
const hasUnsavedChanges = ref(false)

const OFFICIAL_API_KEY_DESC = 'Reviva 官方模型服务'

// Fetch modal state
const showFetchModal = ref(false)
const fetchSearchQuery = ref('')
const fetchedModels = ref([])
const fetchSelectedIds = ref([])
const fetchCapabilityDrafts = ref({})

// Add model modal state
const showAddModal = ref(false)
const addForm = ref({ id: '', name: '', ctx: '', maxOutput: '', tier: 'balanced', capabilities: { tool_calling: false, vision: false, search: false, vector: false, reranking: false }, costInput: 0, costOutput: 0, costCacheRead: 0 })

// Delete confirmation modal state
const showDeleteModal = ref(false)
const pendingDeleteModel = ref(null)

// Add provider modal state
const showAddProviderModal = ref(false)
const addProviderForm = ref({ name: '', apiFormat: 'openai' })

// Delete provider modal state
const showDeleteProviderModal = ref(false)
const pendingDeleteProvider = ref(null)

// Test connection modal state
const showTestModal = ref(false)
const testModelId = ref('')
const testLoading = ref(false)
const testResult = ref(null)

// Edit model modal state
const showEditModal = ref(false)
const editForm = ref({ providerId: '', modelId: '', name: '', ctx: '', maxOutput: '', tier: 'balanced', capabilities: { tool_calling: false, vision: false, search: false, vector: false, reranking: false }, costInput: 0, costOutput: 0, costCacheRead: 0 })

// Official cloud provider state
const officialKeyLoading = ref(false)
const officialKeyError = ref(null)
const officialBalance = ref(0)
const officialBalanceLoading = ref(false)
const officialBalanceLoaded = ref(false)
const officialModelsLoaded = ref(false)
const usageRecords = ref([])
const usageRecordsLoading = ref(false)
const usageRecordsError = ref(null)
const usageRecordsPage = ref(1)
const usageRecordsTotal = ref(0)
const usageRecordsHasNext = ref(false)
const usageStatusFilter = ref('')
const usageModelFilter = ref('')

onMounted(() => {
  const first = settingsStore.providers.find(p => p.enabled)
  if (first) selectedProviderId.value = first.id
  else if (settingsStore.providers.length) selectedProviderId.value = settingsStore.providers[0].id
})

const selectedProvider = computed(() =>
  settingsStore.providers.find(p => p.id === selectedProviderId.value)
)

watch(selectedProviderId, () => {
  fetchError.value = null
  if (selectedProvider.value?.official) {
    if (userStore.isLoggedIn) loadOfficialProviderData({ silent: true })
    else resetOfficialCloudState()
  }
})

watch(() => userStore.isLoggedIn, (loggedIn) => {
  if (!selectedProvider.value?.official) return
  if (loggedIn) loadOfficialProviderData({ silent: true })
  else resetOfficialCloudState()
})

watch(showFetchModal, (visible) => {
  if (visible) return
  fetchSelectedIds.value = []
  fetchCapabilityDrafts.value = {}
})

const isOfficialProvider = computed(() => !!selectedProvider.value?.official)
const canEditBaseUrl = computed(() => !!selectedProvider.value && !isOfficialProvider.value)
const isBaseUrlDefault = computed(() => selectedProvider.value?.baseUrl === settingsStore.getProviderDefaultBaseUrl(selectedProvider.value?.id))
const isProviderConfigured = computed(() => {
  if (!selectedProvider.value) return false
  return settingsStore.providerConfigured(selectedProvider.value)
})
const canFetchModels = computed(() => {
  if (!selectedProvider.value) return false
  return isOfficialProvider.value ? userStore.isLoggedIn : isProviderConfigured.value
})
const officialStatus = computed(() => {
  if (!userStore.isLoggedIn) {
    return {
      label: copy('official.status.loggedOut'),
      desc: copy('official.status.loggedOutDesc'),
      icon: 'ri-user-3-line',
      className: isDark.value ? 'text-amber-400 bg-amber-400/8 border border-amber-400/20' : 'text-amber-600 bg-amber-50 border border-amber-100',
    }
  }
  if (officialKeyLoading.value || officialBalanceLoading.value || fetchingModels.value) {
    return {
      label: copy('official.status.syncing'),
      desc: copy('official.status.syncingDesc'),
      icon: 'ri-loader-4-line',
      className: isDark.value ? 'text-sky-400 bg-sky-400/8 border border-sky-400/20' : 'text-sky-600 bg-sky-50 border border-sky-100',
    }
  }
  if (!selectedProvider.value?.apiKey) {
    return {
      label: copy('official.status.keyPending'),
      desc: copy('official.status.keyPendingDesc'),
      icon: 'ri-key-2-line',
      className: isDark.value ? 'text-amber-400 bg-amber-400/8 border border-amber-400/20' : 'text-amber-600 bg-amber-50 border border-amber-100',
    }
  }
  if (officialBalance.value <= 0) {
    return {
      label: copy('official.status.lowBalance'),
      desc: copy('official.status.lowBalanceDesc'),
      icon: 'ri-error-warning-line',
      className: isDark.value ? 'text-red-400 bg-red-400/8 border border-red-400/20' : 'text-red-600 bg-red-50 border border-red-100',
    }
  }
  return {
    label: copy('official.status.available'),
    desc: copy('official.status.availableDesc'),
    icon: 'ri-checkbox-circle-line',
    className: isDark.value ? 'text-emerald-400 bg-emerald-400/8 border border-emerald-400/20' : 'text-emerald-600 bg-emerald-50 border border-emerald-100',
  }
})
const usageRecordSummary = computed(() => {
  const rows = usageRecords.value || []
  const totalPoints = rows.reduce((sum, r) => sum + (Number(r.charged_points) || 0), 0)
  const totalTokens = rows.reduce((sum, r) => sum + (Number(r.total_tokens) || 0), 0)
  const successCount = rows.filter(r => r.status === 'succeeded').length
  const latencyRows = rows.map(r => Number(r.latency_ms)).filter(n => Number.isFinite(n) && n > 0)
  const avgLatency = latencyRows.length ? Math.round(latencyRows.reduce((sum, n) => sum + n, 0) / latencyRows.length) : 0
  return { totalPoints, totalTokens, successCount, avgLatency }
})

const enabledProvidersCount = computed(() => settingsStore.enabledProviders.length)
const availableModelsCount = computed(() => settingsStore.availableModels)

const enabledModels = computed(() => {
  if (!selectedProvider.value) return []
  return selectedProvider.value.models.filter(m => m.enabled)
})

// Capability visual map
const CAPABILITY_META = {
  tool_calling: { icon: 'ri-tools-line', label: copy('capabilities.tool_calling'), darkClass: 'text-emerald-400 bg-emerald-400/10 border-emerald-400/20', lightClass: 'text-emerald-600 bg-emerald-50 border-emerald-200' },
  vision: { icon: 'ri-eye-line', label: copy('capabilities.vision'), darkClass: 'text-sky-400 bg-sky-400/10 border-sky-400/20', lightClass: 'text-sky-600 bg-sky-50 border-sky-200' },
  search: { icon: 'ri-search-line', label: copy('capabilities.search'), darkClass: 'text-amber-400 bg-amber-400/10 border-amber-400/20', lightClass: 'text-amber-600 bg-amber-50 border-amber-200' },
  vector: { icon: 'ri-database-2-line', label: copy('capabilities.vector'), darkClass: 'text-violet-400 bg-violet-400/10 border-violet-400/20', lightClass: 'text-violet-600 bg-violet-50 border-violet-200' },
  reranking: { icon: 'ri-sort-desc', label: copy('capabilities.reranking'), darkClass: 'text-pink-400 bg-pink-400/10 border-pink-400/20', lightClass: 'text-pink-600 bg-pink-50 border-pink-200' },
}

function tierLabel(tier) {
  const map = { flagship: 'tiers.flagship', balanced: 'tiers.balanced', fast: 'tiers.fast', embedding: 'tiers.embedding' }
  return map[tier] ? copy(map[tier]) : tier
}

function tierColor(tier) {
  const map = {
    flagship: { text: isDark.value ? '#F87171' : '#DC2626', bg: isDark.value ? 'rgba(248,113,113,.08)' : 'rgba(220,38,38,.06)', border: isDark.value ? 'rgba(248,113,113,.2)' : 'rgba(220,38,38,.12)' },
    balanced: { text: isDark.value ? '#6C8AFF' : '#4F46E5', bg: isDark.value ? 'rgba(108,138,255,.08)' : 'rgba(79,70,229,.06)', border: isDark.value ? 'rgba(108,138,255,.2)' : 'rgba(79,70,229,.12)' },
    fast: { text: isDark.value ? '#34D399' : '#059669', bg: isDark.value ? 'rgba(52,211,153,.08)' : 'rgba(5,150,105,.06)', border: isDark.value ? 'rgba(52,211,153,.2)' : 'rgba(5,150,105,.12)' },
    embedding: { text: isDark.value ? '#FACC15' : '#D97706', bg: isDark.value ? 'rgba(250,204,21,.08)' : 'rgba(217,119,6,.06)', border: isDark.value ? 'rgba(250,204,21,.2)' : 'rgba(217,119,6,.12)' },
  }
  return map[tier] || map.balanced
}

function capClass(key) {
  return isDark.value ? CAPABILITY_META[key].darkClass : CAPABILITY_META[key].lightClass
}

function getActiveCapabilities(capabilities) {
  if (!capabilities) return []
  return Object.entries(capabilities).filter(([, v]) => v).map(([k]) => k)
}

function normalizeCapabilities(capabilities) {
  return Object.fromEntries(
    Object.keys(CAPABILITY_META).map(key => [key, !!capabilities?.[key]])
  )
}

function fetchCapabilitiesFor(model) {
  const existing = selectedProvider.value?.models?.find(item => item.id === model.id)
  const hasSavedCapabilities = Object.keys(CAPABILITY_META)
    .some(key => Object.hasOwn(existing?.capabilities || {}, key))
  if (hasSavedCapabilities) return normalizeCapabilities(existing.capabilities)
  return fetchCapabilityDrafts.value[model.id] || normalizeCapabilities(model.capabilities)
}

function formatCost(val) {
  if (val === 0 || val === undefined || val === null) return '0'
  if (val >= 1) return String(val)
  if (val >= 0.01) return val.toFixed(2)
  return val.toFixed(3)
}

function toggleProviderEnabled(providerId) {
  const p = settingsStore.providers.find(p => p.id === providerId)
  if (!p) return
  p.enabled = !p.enabled
  p.configured = settingsStore.providerConfigured(p)
  hasUnsavedChanges.value = true
  debouncedAutoSave()
}

function toggleModelEnabled(providerId, modelId) {
  const p = settingsStore.providers.find(p => p.id === providerId)
  if (!p) return
  const m = p.models.find(m => m.id === modelId)
  if (!m) return
  m.enabled = !m.enabled
  hasUnsavedChanges.value = true
  debouncedAutoSave()
}

function toggleApiKeyVisibility(providerId) {
  showApiKeys.value[providerId] = !showApiKeys.value[providerId]
}

function copyApiKey(providerId) {
  const p = settingsStore.providers.find(p => p.id === providerId)
  if (!p?.apiKey) return
  if (!navigator.clipboard?.writeText) {
    msg.error(copy('messages.clipboardUnsupported'))
    return
  }
  navigator.clipboard.writeText(p.apiKey)
    .then(() => msg.success(copy('messages.apiKeyCopied')))
    .catch(() => msg.error(copy('messages.copyFailed')))
}

function onApiKeyInput(providerId) {
  const p = settingsStore.providers.find(p => p.id === providerId)
  if (p) p.configured = settingsStore.providerConfigured(p)
  hasUnsavedChanges.value = true
  debouncedAutoSave()
}

function onBaseUrlInput() {
  if (selectedProvider.value) selectedProvider.value.configured = settingsStore.providerConfigured(selectedProvider.value)
  hasUnsavedChanges.value = true
  debouncedAutoSave()
}

let _autoSaveTimer = null
async function saveProvidersOrThrow() {
  const ok = await settingsStore.saveProviders()
  if (!ok) throw new Error(copy('messages.saveFailed'))
}

function debouncedAutoSave() {
  clearTimeout(_autoSaveTimer)
  _autoSaveTimer = setTimeout(async () => {
    try {
      if (selectedProvider.value) selectedProvider.value.configured = settingsStore.providerConfigured(selectedProvider.value)
      await saveProvidersOrThrow()
      hasUnsavedChanges.value = false
    } catch (e) {
      msg.error(e.message || copy('messages.autoSaveFailed'), { title: copy('messages.saveFailedTitle'), duration: 4000 })
    }
  }, 1500)
}

function resetOfficialCloudState() {
  officialBalance.value = 0
  officialBalanceLoaded.value = false
  officialKeyError.value = null
  usageRecords.value = []
  usageRecordsTotal.value = 0
  usageRecordsHasNext.value = false
}

function resetBaseUrlToDefault() {
  if (!selectedProvider.value) return
  if (settingsStore.resetProviderBaseUrl(selectedProvider.value.id)) {
    onBaseUrlInput()
  }
}

// Test connection
function openTestModal() {
  if (!selectedProvider.value || !isProviderConfigured.value) return
  testModelId.value = enabledModels.value.length > 0 ? enabledModels.value[0].id : (selectedProvider.value.models.length > 0 ? selectedProvider.value.models[0].id : '')
  testResult.value = null
  testLoading.value = false
  showTestModal.value = true
}

async function runTestConnection() {
  if (!selectedProvider.value || !testModelId.value || !settingsStore.providerConfigured(selectedProvider.value)) {
    testResult.value = { success: false, error: copy('messages.fillTestRequirements') }
    return
  }
  testLoading.value = true
  testResult.value = null
  try {
    const result = await window.electronAPI?.models?.testConnection(
      selectedProvider.value.id,
      selectedProvider.value.apiKey,
      selectedProvider.value.baseUrl,
      testModelId.value,
      providerApiFormat(selectedProvider.value)
    )
    testResult.value = result || { success: false, error: copy('messages.testFailed') }
  } catch (e) {
    testResult.value = { success: false, error: e.message }
  }
  testLoading.value = false
}

async function fetchModelList() {
  if (isOfficialProvider.value) {
    await fetchOfficialModelList()
    return
  }
  if (!selectedProvider.value || !settingsStore.providerConfigured(selectedProvider.value)) {
    fetchError.value = !selectedProvider.value?.apiKey ? copy('messages.apiKeyRequired') : copy('messages.baseUrlRequired')
    return
  }
  fetchingModels.value = true
  fetchError.value = null
  try {
    const result = await window.electronAPI?.models?.fetchList(
      selectedProvider.value.id,
      selectedProvider.value.apiKey,
      selectedProvider.value.baseUrl,
      providerApiFormat(selectedProvider.value)
    )
    if (!result) {
      fetchError.value = copy('messages.apiUnavailable')
    } else if (result.success) {
      fetchedModels.value = result.models || []
      fetchSearchQuery.value = ''
      fetchSelectedIds.value = []
      fetchCapabilityDrafts.value = Object.fromEntries(
        fetchedModels.value.map(model => [model.id, normalizeCapabilities(model.capabilities)])
      )
      showFetchModal.value = true
    } else {
      fetchError.value = result.error || copy('messages.fetchFailed')
    }
  } catch (e) {
    fetchError.value = e.message
  }
  fetchingModels.value = false
}

async function fetchOfficialModelList({ silent = false } = {}) {
  if (!selectedProvider.value?.official) return
  if (!userStore.isLoggedIn) {
    fetchError.value = copy('messages.loginToFetchOfficial')
    return
  }
  const providerId = selectedProvider.value.id
  fetchingModels.value = true
  if (!silent) fetchError.value = null
  try {
    const result = await cloudLlmApi.models()
    const models = normalizeOfficialModels(result)
    settingsStore.syncFetchedModels(providerId, models, {
      replaceMissing: true,
      enableNew: true,
      addedBy: 'official',
    })
    await saveProvidersOrThrow()
    officialModelsLoaded.value = true
  } catch (e) {
    fetchError.value = e.message || copy('messages.fetchOfficialFailed')
  } finally {
    fetchingModels.value = false
  }
}

function normalizeOfficialModels(payload) {
  const rows = Array.isArray(payload?.data) ? payload.data : (Array.isArray(payload?.models) ? payload.models : [])
  return rows.map((item) => {
    const id = item.id || item.name || ''
    const pricing = item.pricing || {}
    return {
      id,
      name: item.name || id,
      ctx: item.ctx || item.context_window || '?',
      maxOutput: item.maxOutput || item.max_output || '?',
      tier: settingsStore.guessTier(id),
      capabilities: inferModelCapabilities(id),
      billingUnit: pricing.billing_unit || 'points',
      costInput: numberOrZero(pricing.input_points_per_1m),
      costOutput: numberOrZero(pricing.output_points_per_1m),
      costCacheRead: numberOrZero(pricing.cached_input_points_per_1m),
      costCacheWrite: numberOrZero(pricing.cached_input_points_per_1m),
      requestMinPoints: numberOrZero(pricing.request_min_points),
      pointsPerCny: numberOrZero(pricing.points_per_cny) || 100,
      minPositiveChargePoints: numberOrZero(pricing.min_positive_charge_points) || 1,
      addedBy: 'official',
      enabled: true,
    }
  }).filter(m => m.id)
}

function inferModelCapabilities(modelId) {
  const id = String(modelId || '').toLowerCase()
  const embedding = id.includes('embed')
  const reranking = id.includes('rerank')
  return {
    tool_calling: !embedding && !reranking,
    vision: /vision|vl|gpt-4o|gemini|claude|qwen-vl/.test(id),
    search: false,
    vector: embedding,
    reranking,
  }
}

function numberOrZero(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

async function loadOfficialProviderData({ silent = false } = {}) {
  if (!selectedProvider.value?.official || !userStore.isLoggedIn) return
  await Promise.allSettled([
    loadOfficialBalance(),
    loadOfficialApiKey({ silent }),
    fetchOfficialModelList({ silent: true }),
    loadUsageRecords({ page: 1, append: false, silent: true }),
  ])
}

async function loadOfficialBalance() {
  officialBalanceLoading.value = true
  try {
    const res = await userProfileStore.loadBalance()
    officialBalance.value = Number(res?.points_balance ?? userProfileStore.credits.balance ?? 0) || 0
    officialBalanceLoaded.value = true
    return res
  } catch (e) {
    officialBalance.value = 0
    return null
  } finally {
    officialBalanceLoading.value = false
  }
}

async function loadOfficialApiKey({ silent = false } = {}) {
  if (!selectedProvider.value?.official || !userStore.isLoggedIn) return
  officialKeyLoading.value = true
  if (!silent) officialKeyError.value = null
  try {
    const result = await cloudLlmApi.apiKeys()
    const item = (result?.items || []).find(k => String(k.description || '').includes(OFFICIAL_API_KEY_DESC))
    if (item?.key) {
      selectedProvider.value.apiKey = item.key
      selectedProvider.value.apiKeyId = item.id || ''
      selectedProvider.value.configured = true
      await saveProvidersOrThrow()
    }
  } catch (e) {
    officialKeyError.value = e.message || copy('messages.officialKeyStatusFailed')
  } finally {
    officialKeyLoading.value = false
  }
}

async function resetOfficialApiKey() {
  if (!selectedProvider.value?.official) return
  if (!userStore.isLoggedIn) {
    officialKeyError.value = copy('messages.loginToResetOfficialKey')
    return
  }
  officialKeyLoading.value = true
  officialKeyError.value = null
  const provider = selectedProvider.value
  const oldKeyId = provider.apiKeyId
  try {
    const created = await cloudLlmApi.createApiKey(`${OFFICIAL_API_KEY_DESC} ${new Date().toISOString().slice(0, 10)}`)
    provider.apiKey = created.key || ''
    provider.apiKeyId = created.id || ''
    provider.configured = settingsStore.providerConfigured(provider)
    await saveProvidersOrThrow()
    if (oldKeyId && oldKeyId !== provider.apiKeyId) {
      cloudLlmApi.deleteApiKey(oldKeyId).catch(() => {})
    }
    msg.success(copy('messages.officialKeyReset'))
  } catch (e) {
    officialKeyError.value = e.message || copy('messages.officialKeyResetFailed')
    msg.error(officialKeyError.value)
  } finally {
    officialKeyLoading.value = false
  }
}

function toggleFetchSelect(modelId) {
  const idx = fetchSelectedIds.value.indexOf(modelId)
  if (idx >= 0) fetchSelectedIds.value.splice(idx, 1)
  else {
    const model = fetchedModels.value.find(item => item.id === modelId)
    if (!fetchCapabilityDrafts.value[modelId]) {
      fetchCapabilityDrafts.value[modelId] = normalizeCapabilities(model?.capabilities)
    }
    fetchSelectedIds.value.push(modelId)
  }
}

function toggleFetchCapability(modelId, key) {
  const model = fetchedModels.value.find(item => item.id === modelId)
  const isExisting = selectedProvider.value?.models?.some(item => item.id === modelId)
  if (!model || isExisting || !CAPABILITY_META[key]) return
  if (!fetchCapabilityDrafts.value[modelId]) {
    fetchCapabilityDrafts.value[modelId] = normalizeCapabilities(model.capabilities)
  }
  fetchCapabilityDrafts.value[modelId][key] = !fetchCapabilityDrafts.value[modelId][key]
}

function confirmFetchAdd() {
  if (!selectedProvider.value || fetchSelectedIds.value.length === 0) return
  const modelsToAdd = fetchedModels.value
    .filter(m => fetchSelectedIds.value.includes(m.id))
    .map(model => ({
      ...model,
      capabilities: { ...fetchCapabilitiesFor(model) },
    }))
  settingsStore.addFetchedModels(selectedProvider.value.id, modelsToAdd)
  hasUnsavedChanges.value = true
  debouncedAutoSave()
  showFetchModal.value = false
  msg.info(copy('messages.modelsAdded', { count: modelsToAdd.length }))
}

// Delete
function requestDeleteModel(providerId, modelId) {
  const p = settingsStore.providers.find(p => p.id === providerId)
  const m = p?.models.find(m => m.id === modelId)
  if (!p || !m) return
  pendingDeleteModel.value = { providerId, providerName: p.name, modelId, modelName: m.name }
  showDeleteModal.value = true
}

async function confirmDeleteModel() {
  if (!pendingDeleteModel.value) return
  settingsStore.removeModelFromProvider(pendingDeleteModel.value.providerId, pendingDeleteModel.value.modelId)
  try {
    await saveProvidersOrThrow()
    hasUnsavedChanges.value = false
    msg.success(copy('messages.modelDeleted'))
    pendingDeleteModel.value = null
  } catch (e) {
    hasUnsavedChanges.value = true
    msg.error(e.message || copy('messages.deleteSaveFailed'), { title: copy('messages.saveFailedTitle'), duration: 4000 })
  }
}

// Add model
function openAddModal() {
  if (isOfficialProvider.value || !isProviderConfigured.value) return
  addForm.value = { id: '', name: '', ctx: '', maxOutput: '', tier: 'balanced', capabilities: { tool_calling: false, vision: false, search: false, vector: false, reranking: false }, costInput: 0, costOutput: 0, costCacheRead: 0 }
  showAddModal.value = true
}

function toggleAddCapability(key) {
  addForm.value.capabilities[key] = !addForm.value.capabilities[key]
}

function confirmAddModel() {
  if (!addForm.value.id || !selectedProvider.value) return
  const cacheCost = Number(addForm.value.costCacheRead) || 0
  settingsStore.addModelToProvider(selectedProvider.value.id, {
    id: addForm.value.id,
    name: addForm.value.name || addForm.value.id,
    ctx: addForm.value.ctx || '?',
    maxOutput: addForm.value.maxOutput || '?',
    tier: addForm.value.tier,
    capabilities: { ...addForm.value.capabilities },
    costInput: Number(addForm.value.costInput) || 0,
    costOutput: Number(addForm.value.costOutput) || 0,
    costCacheRead: cacheCost,
    costCacheWrite: cacheCost,
    addedBy: 'user',
    enabled: true,
  })
  hasUnsavedChanges.value = true
  debouncedAutoSave()
  showAddModal.value = false
  msg.success(copy('messages.modelAdded'))
}

// Add provider
function openAddProviderModal() {
  addProviderForm.value = { name: '', apiFormat: 'openai' }
  showAddProviderModal.value = true
}

function confirmAddProvider() {
  const name = addProviderForm.value.name.trim()
  if (!name) return
  const id = settingsStore.addCustomProvider({ name, apiFormat: addProviderForm.value.apiFormat })
  if (id) {
    selectedProviderId.value = id
    hasUnsavedChanges.value = true
    debouncedAutoSave()
    showAddProviderModal.value = false
    msg.success(copy('messages.providerAdded'))
  }
}

function requestDeleteProvider() {
  if (!selectedProvider.value?.custom) return
  pendingDeleteProvider.value = { id: selectedProvider.value.id, name: selectedProvider.value.name }
  showDeleteProviderModal.value = true
}

async function confirmDeleteProvider() {
  if (!pendingDeleteProvider.value) return
  const id = pendingDeleteProvider.value.id
  settingsStore.removeCustomProvider(id)
  try {
    await saveProvidersOrThrow()
    if (selectedProviderId.value === id) {
      const first = settingsStore.providers.find(p => p.enabled) || settingsStore.providers[0]
      selectedProviderId.value = first ? first.id : null
    }
    hasUnsavedChanges.value = false
    msg.success(copy('messages.providerDeleted'))
    pendingDeleteProvider.value = null
  } catch (e) {
    hasUnsavedChanges.value = true
    msg.error(e.message || copy('messages.deleteSaveFailed'), { title: copy('messages.saveFailedTitle'), duration: 4000 })
  }
}

// Edit model
function openEditModal(providerId, model) {
  editForm.value = {
    providerId,
    modelId: model.id,
    name: model.name || '',
    ctx: model.ctx || '',
    maxOutput: model.maxOutput || '',
    tier: model.tier || 'balanced',
    capabilities: { ...(model.capabilities || { tool_calling: false, vision: false, search: false, vector: false, reranking: false }) },
    costInput: model.costInput ?? 0,
    costOutput: model.costOutput ?? 0,
    costCacheRead: model.costCacheRead ?? 0,
  }
  showEditModal.value = true
}

function toggleEditCapability(key) {
  editForm.value.capabilities[key] = !editForm.value.capabilities[key]
}

function confirmEditModel() {
  if (!editForm.value.modelId) return
  const cacheCost = Number(editForm.value.costCacheRead) || 0
  settingsStore.updateModelInProvider(editForm.value.providerId, editForm.value.modelId, {
    name: editForm.value.name,
    ctx: editForm.value.ctx || '?',
    maxOutput: editForm.value.maxOutput || '?',
    tier: editForm.value.tier,
    capabilities: { ...editForm.value.capabilities },
    costInput: Number(editForm.value.costInput) || 0,
    costOutput: Number(editForm.value.costOutput) || 0,
    costCacheRead: cacheCost,
    costCacheWrite: cacheCost,
  })
  hasUnsavedChanges.value = true
  debouncedAutoSave()
  showEditModal.value = false
  msg.success(copy('messages.modelEdited'))
}

const filteredFetchedModels = computed(() => {
  if (!fetchSearchQuery.value) return fetchedModels.value
  const q = fetchSearchQuery.value.toLowerCase()
  return fetchedModels.value.filter(m => m.id.toLowerCase().includes(q) || (m.name && m.name.toLowerCase().includes(q)))
})

const existingModelIds = computed(() => {
  if (!selectedProvider.value) return []
  return selectedProvider.value.models.map(m => m.id)
})
const fetchSelectableModels = computed(() =>
  filteredFetchedModels.value.filter(m => !existingModelIds.value.includes(m.id))
)

const fetchAllChecked = computed(() =>
  fetchSelectableModels.value.length > 0 &&
  fetchSelectableModels.value.every(m => fetchSelectedIds.value.includes(m.id))
)

const fetchIndeterminate = computed(() => {
  const selectable = fetchSelectableModels.value
  if (!selectable.length) return false
  const checked = selectable.filter(m => fetchSelectedIds.value.includes(m.id)).length
  return checked > 0 && checked < selectable.length
})

function toggleFetchSelectAll() {
  const selectable = fetchSelectableModels.value
  if (!selectable.length) return
  if (selectable.every(m => fetchSelectedIds.value.includes(m.id))) {
    const ids = new Set(selectable.map(m => m.id))
    fetchSelectedIds.value = fetchSelectedIds.value.filter(id => !ids.has(id))
  } else {
    for (const m of selectable) {
      if (!fetchSelectedIds.value.includes(m.id)) {
        if (!fetchCapabilityDrafts.value[m.id]) {
          fetchCapabilityDrafts.value[m.id] = normalizeCapabilities(m.capabilities)
        }
        fetchSelectedIds.value.push(m.id)
      }
    }
  }
}

function enableAllModels() {
  if (!selectedProvider.value) return
  let changed = false
  for (const m of selectedProvider.value.models) {
    if (!m.enabled) { m.enabled = true; changed = true }
  }
  if (changed) { hasUnsavedChanges.value = true; debouncedAutoSave() }
}

function disableAllModels() {
  if (!selectedProvider.value) return
  let changed = false
  for (const m of selectedProvider.value.models) {
    if (m.enabled) { m.enabled = false; changed = true }
  }
  if (changed) { hasUnsavedChanges.value = true; debouncedAutoSave() }
}


async function loadUsageRecords({ page = 1, append = false, silent = false } = {}) {
  if (!selectedProvider.value?.official || !userStore.isLoggedIn) return
  usageRecordsLoading.value = true
  if (!silent) usageRecordsError.value = null
  try {
    const params = { page, page_size: 10 }
    if (usageStatusFilter.value) params.status = usageStatusFilter.value
    if (usageModelFilter.value) params.model_alias = usageModelFilter.value.trim()
    const result = await cloudLlmApi.usageRecords(params)
    const items = result?.items || []
    usageRecords.value = append ? [...usageRecords.value, ...items] : items
    usageRecordsPage.value = result?.page ?? page
    usageRecordsTotal.value = result?.total ?? usageRecords.value.length
    usageRecordsHasNext.value = !!result?.has_next
  } catch (e) {
    usageRecordsError.value = e.message || copy('messages.usageFetchFailed')
  } finally {
    usageRecordsLoading.value = false
  }
}

function reloadUsageRecords() {
  loadUsageRecords({ page: 1, append: false })
}

function loadMoreUsageRecords() {
  if (usageRecordsLoading.value || !usageRecordsHasNext.value) return
  loadUsageRecords({ page: usageRecordsPage.value + 1, append: true })
}

function costUnitLabel(model) {
  return copy(model?.billingUnit === 'points' ? 'costUnits.points' : 'costUnits.cny')
}

function providerConfigHint() {
  if (!selectedProvider.value) return ''
  if (isOfficialProvider.value) {
    if (!userStore.isLoggedIn) return copy('config.hint.officialLogin')
    if (!selectedProvider.value.apiKey) return copy('config.hint.officialKey')
    return ''
  }
  if (!selectedProvider.value.baseUrl) return copy('config.hint.baseUrl')
  if (!selectedProvider.value.apiKey) return selectedProvider.value.local
    ? copy('config.hint.localApiKey')
    : copy('config.hint.apiKey')
  return ''
}

function providerApiFormat(provider) {
  return settingsStore.normalizeProviderApiFormat
    ? settingsStore.normalizeProviderApiFormat(provider?.apiFormat, provider?.id)
    : (provider?.apiFormat || (provider?.id === 'anthropic' ? 'anthropic' : 'openai'))
}

function selectApiFormat(format) {
  if (!selectedProvider.value || isOfficialProvider.value) return
  selectedProvider.value.apiFormat = settingsStore.normalizeProviderApiFormat
    ? settingsStore.normalizeProviderApiFormat(format, selectedProvider.value.id)
    : format
  hasUnsavedChanges.value = true
  debouncedAutoSave()
}

function baseUrlHelpText(provider) {
  const format = providerApiFormat(provider)
  if (format === 'anthropic') {
    return copy('config.baseUrlHelp.anthropic')
  }
  if (format === 'openai_responses') {
    return copy('config.baseUrlHelp.responses')
  }
  return copy('config.baseUrlHelp.chat')
}



// Cost fields config for edit/add modals
const COST_FIELDS = [
  { key: 'costInput', label: copy('costUnits.fields.input'), icon: 'ri-arrow-down-line', placeholder: '0' },
  { key: 'costOutput', label: copy('costUnits.fields.output'), icon: 'ri-arrow-up-line', placeholder: '0' },
  { key: 'costCacheRead', label: copy('costUnits.fields.cacheRead'), icon: 'ri-database-2-line', placeholder: '0' },
]
</script>

<template>
  <div class="model-settings-page flex h-full overflow-hidden">
    <ProviderSidebar
      :providers="settingsStore.providers"
      :selected-provider-id="selectedProviderId"
      :enabled-providers-count="enabledProvidersCount"
      :available-models-count="availableModelsCount"
      :is-dark="isDark"
      :accent-hex="accentHex"
      @select-provider="selectedProviderId = $event"
      @toggle-provider="toggleProviderEnabled"
      @add-provider="openAddProviderModal"
    />

    <!-- Right Panel -->
    <div class="model-provider-content flex-1 overflow-y-auto relative">
      <template v-if="selectedProvider">
<div class="max-w-4xl mx-auto px-4 lg:px-6 py-4 space-y-4">
  <ProviderHeader
    :provider="selectedProvider"
    :is-dark="isDark"
    :accent-hex="accentHex"
    @toggle-provider="toggleProviderEnabled"
    @delete-provider="requestDeleteProvider"
  />

  <!-- Official provider placeholder -->
  <div v-if="isOfficialProvider"
    class="rounded-xl border py-16 flex flex-col items-center justify-center gap-3 select-none"
    :class="isDark ? 'border-bdr' : 'border-bdrF'">
    <div class="w-14 h-14 rounded-2xl flex items-center justify-center"
      :class="isDark ? 'bg-brand-400/8' : 'bg-brand-50'">
      <i class="ri-rocket-2-line text-[26px]" :class="isDark ? 'text-brand-400' : 'text-brand-500'" />
    </div>
    <p class="text-[15px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">
      {{ copy('official.placeholder.title') }}
    </p>
    <p class="text-[12px] max-w-[280px] text-center leading-relaxed"
      :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
      {{ copy('official.placeholder.description') }}
    </p>
    <span class="mt-1 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium"
      :class="isDark ? 'bg-amber-400/8 text-amber-400 border border-amber-400/20' : 'bg-amber-50 text-amber-600 border border-amber-200'">
      <i class="ri-time-line text-[12px]" />{{ copy('official.placeholder.comingSoon') }}
    </span>
  </div>

  <!--  
  <OfficialProviderPanel
    v-if="isOfficialProvider"
    :provider="selectedProvider"
    :is-dark="isDark"
    :user-logged-in="userStore.isLoggedIn"
    :official-status="officialStatus"
    :official-balance-loading="officialBalanceLoading"
    :official-balance="officialBalance"
    :official-balance-loaded="officialBalanceLoaded"
    :official-key-loading="officialKeyLoading"
    :official-key-error="officialKeyError"
    :fetching-models="fetchingModels"
    :is-provider-configured="isProviderConfigured"
    @refresh="loadOfficialProviderData()"
    @reset-key="resetOfficialApiKey"
    @copy-api-key="copyApiKey(selectedProvider.id)"
    @test="openTestModal"
  />
  -->

  <ProviderConfigPanel
    v-if="!isOfficialProvider"
    :provider="selectedProvider"
    :is-dark="isDark"
    :is-provider-configured="isProviderConfigured"
    :show-api-key="!!showApiKeys[selectedProvider.id]"
    :can-edit-base-url="canEditBaseUrl"
    :is-base-url-default="isBaseUrlDefault"
    :api-format="providerApiFormat(selectedProvider)"
    :base-url-help-text="baseUrlHelpText(selectedProvider)"
    @test="openTestModal"
    @toggle-api-key="toggleApiKeyVisibility(selectedProvider.id)"
    @copy-api-key="copyApiKey(selectedProvider.id)"
    @api-key-input="value => { selectedProvider.apiKey = value; onApiKeyInput(selectedProvider.id) }"
    @base-url-input="value => { selectedProvider.baseUrl = value; onBaseUrlInput() }"
    @reset-base-url="resetBaseUrlToDefault"
    @select-api-format="selectApiFormat"
  />

  <!-- Unconfigured hint -->
  <div v-if="!isOfficialProvider && !isProviderConfigured" class="rounded-lg px-3 py-2 flex items-center gap-2"
    :class="isDark ? 'bg-amber-400/6 border border-amber-400/15' : 'bg-amber-50 border border-amber-100'">
    <i class="ri-information-line text-[13px]" :class="isDark ? 'text-amber-400' : 'text-amber-500'" />
    <span class="text-[11px]" :class="isDark ? 'text-amber-400/80' : 'text-amber-600'">
      {{ providerConfigHint() }}
    </span>
  </div>

  <!-- The official provider uses its own model list. -->
  <ModelList
    v-if="!isOfficialProvider"
    :provider="selectedProvider"
    :is-dark="isDark"
    :is-english="resolvedLocale === 'en'"
    :accent-hex="accentHex"
    :is-official-provider="false"
    :official-models-loaded="false"
    :fetch-error="fetchError"
    :can-fetch-models="canFetchModels"
    :fetching-models="fetchingModels"
    :is-provider-configured="isProviderConfigured"
    :capability-meta="CAPABILITY_META"
    :tier-label="tierLabel"
    :tier-color="tierColor"
    :cap-class="capClass"
    :get-active-capabilities="getActiveCapabilities"
    :format-cost="formatCost"
    :cost-unit-label="costUnitLabel"
    @fetch-models="fetchModelList"
    @add-model="openAddModal"
    @edit-model="openEditModal"
    @delete-model="requestDeleteModel"
    @toggle-model="toggleModelEnabled"
    @enable-all-models="enableAllModels"
    @disable-all-models="disableAllModels"
  />

  <!-- 
  <OfficialUsageRecords
    v-if="isOfficialProvider"
    v-model:status-filter="usageStatusFilter"
    v-model:model-filter="usageModelFilter"
    :is-dark="isDark"
    :user-logged-in="userStore.isLoggedIn"
    :records="usageRecords"
    :total="usageRecordsTotal"
    :has-next="usageRecordsHasNext"
    :loading="usageRecordsLoading"
    :error="usageRecordsError"
    :summary="usageRecordSummary"
    @reload="reloadUsageRecords"
    @load-more="loadMoreUsageRecords"
  />
  -->
</div>
      </template>

      <!-- Empty State -->
      <div v-else class="flex items-center justify-center h-full">
        <div class="text-center">
          <i class="ri-cpu-line text-[40px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <p class="text-[13px] mt-3" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('empty.selectProvider') }}</p>
        </div>
      </div>
    </div>

    <!-- Model deletion confirmation -->
    <MsModal v-if="showDeleteModal" v-model:show="showDeleteModal" :width="360" :show-footer="true">
      <template #header>
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-red-400/8' : 'bg-red-50'">
            <i class="ri-delete-bin-line text-[16px] text-red-400" />
          </div>
          <span class="text-[13px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('modals.deleteModel.title') }}</span>
        </div>
      </template>
      <p class="text-[12px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
        {{ copy('modals.deleteModel.message', { provider: pendingDeleteModel?.providerName, model: pendingDeleteModel?.modelName }) }}
      </p>
      <template #footer="{ close }">
        <button @click="close()" class="px-4 py-2 rounded-lg text-[11px] font-medium transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ copy('modals.deleteModel.cancel') }}</button>
        <button @click="confirmDeleteModel(); close()" class="px-4 py-2 rounded-lg text-[11px] font-medium transition-colors bg-red-500 text-white hover:bg-red-600">{{ copy('modals.deleteModel.confirm') }}</button>
      </template>
    </MsModal>

    <!-- Connection test modal -->
    <MsModal v-if="showTestModal" v-model:show="showTestModal" :width="400" :show-footer="true">
      <template #header>
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-brand-400/8' : 'bg-brand-50'">
            <i class="ri-link text-[16px]" :class="isDark ? 'text-brand-400' : 'text-brand-600'" />
          </div>
          <span class="text-[13px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('modals.test.title') }}</span>
        </div>
      </template>

      <div class="space-y-4">
        <div>
          <label class="text-[11px] font-medium mb-1.5 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.test.chooseModel') }}</label>
          <NSelect :value="testModelId" @update:value="v => testModelId = v"
            :options="enabledModels.map(m => ({ label: m.name, value: m.id }))"
            size="small"
            :placeholder="copy('modals.test.selectEnabled')" />
        </div>

        <div v-if="testLoading" class="flex items-center gap-2 py-3">
          <div class="w-5 h-5 border-2 rounded-full animate-spin" :class="isDark ? 'border-brand-400 border-t-transparent' : 'border-brand-500 border-t-transparent'" />
          <span class="text-[12px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.test.testing') }}</span>
        </div>

        <div v-else-if="testResult" class="rounded-lg p-3" :class="testResult.success
          ? (isDark ? 'bg-emerald-400/8 border border-emerald-400/20' : 'bg-emerald-50 border border-emerald-100')
          : (isDark ? 'bg-red-400/8 border border-red-400/20' : 'bg-red-50 border border-red-100')">
          <div class="flex items-center gap-2 mb-1">
            <i :class="testResult.success ? 'ri-checkbox-circle-line text-emerald-400' : 'ri-error-warning-line text-red-400'" class="text-[16px]" />
            <span class="text-[13px] font-semibold" :class="testResult.success ? (isDark ? 'text-emerald-400' : 'text-emerald-600') : (isDark ? 'text-red-400' : 'text-red-600')">
              {{ copy(testResult.success ? 'modals.test.connected' : 'modals.test.failed') }}
            </span>
            <span v-if="testResult.latencyMs" class="ctx-pill" :class="isDark ? 'text-wt-dim bg-d0 border border-bdr' : 'text-lt-aux bg-l2 border border-bdrF'">
              {{ testResult.latencyMs }}ms
            </span>
          </div>
          <p v-if="!testResult.success && testResult.error" class="text-[11px]" :class="isDark ? 'text-red-400/80' : 'text-red-500'">{{ testResult.error }}</p>
        </div>

        <div v-else class="flex items-center justify-center py-4">
          <span class="text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('modals.test.idle') }}</span>
        </div>
      </div>

      <template #footer="{ close }">
        <button @click="close()" class="px-4 py-2 rounded-lg text-[11px] font-medium transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ copy('modals.test.close') }}</button>
        <button @click="runTestConnection" :disabled="testLoading || !testModelId" class="px-4 py-2 rounded-lg text-[11px] font-medium transition-colors"
          :class="(testLoading || !testModelId)
            ? (isDark ? 'bg-d4 text-wt-dim' : 'bg-l4 text-lt-aux')
            : (isDark ? 'bg-brand-400 text-d0 hover:bg-brand-500' : 'bg-brand-500 text-white hover:bg-brand-600')">
          {{ copy(testLoading ? 'modals.test.testingButton' : 'modals.test.start') }}
        </button>
      </template>
    </MsModal>

    <!-- Fetched models selection -->
    <MsModal v-if="showFetchModal" v-model:show="showFetchModal" :width="560" :show-footer="true">
      <template #header>
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-agent-400/8' : 'bg-agent-50'">
            <i class="ri-download-cloud-line text-[16px] text-agent-400" />
          </div>
          <span class="text-[13px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('modals.fetch.title') }}</span>
        </div>
      </template>

      <div class="space-y-3">
        <p class="text-[12px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
          {{ copy('modals.fetch.description', { provider: selectedProvider?.name, count: fetchedModels.length }) }}
        </p>
        <div class="relative">
          <i class="ri-search-line absolute left-2.5 top-[8px] text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <input v-model="fetchSearchQuery" type="text" :placeholder="copy('modals.fetch.search')"
            class="w-full h-8 rounded-lg py-0 pl-7 pr-2 text-[12px] outline-none transition-colors"
            :class="isDark ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub placeholder-lt-aux focus:border-brand-400'" />
        </div>
        <div v-if="fetchSelectableModels.length > 0" class="flex items-center gap-2 px-3 py-2 border-b" :class="isDark ? 'border-d4' : 'border-bdrF'">
          <div class="w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 cursor-pointer transition-all"
            :class="fetchAllChecked
              ? (isDark ? 'bg-brand-400 border-brand-400' : 'bg-brand-500 border-brand-500')
              : (fetchIndeterminate
                ? (isDark ? 'bg-d0 border-brand-400/60' : 'bg-l2 border-brand-400')
                : (isDark ? 'bg-d0 border-d4 hover:border-brand-400/60' : 'bg-l2 border-bdrL hover:border-brand-400'))"
            @click="toggleFetchSelectAll">
            <i v-if="fetchAllChecked" class="ri-check-line text-[12px] text-white" />
            <i v-else-if="fetchIndeterminate" class="ri-subtract-line text-[12px]" :class="isDark ? 'text-brand-400' : 'text-brand-600'" />
          </div>
          <span class="text-[12px] cursor-pointer select-none font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'" @click="toggleFetchSelectAll">{{ copy('modals.fetch.selectAll') }}</span>
          <span class="text-[11px] ml-auto" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('modals.fetch.selectedAvailable', { selected: fetchSelectedIds.length, available: fetchSelectableModels.length }) }}</span>
        </div>
        <div class="max-h-[300px] overflow-y-auto space-y-0.5">
          <div v-for="model in filteredFetchedModels" :key="model.id"
            class="flex items-center gap-2 px-3 py-2 rounded-lg cursor-pointer transition-colors"
            :class="existingModelIds.includes(model.id)
              ? (isDark ? 'bg-d3/50 text-wt-dim' : 'bg-l3/50 text-lt-aux')
              : (fetchSelectedIds.includes(model.id)
                ? (isDark ? 'bg-brand-400/8' : 'bg-brand-50')
                : (isDark ? 'hover:bg-white/4' : 'hover:bg-l4'))"
            @click="!existingModelIds.includes(model.id) && toggleFetchSelect(model.id)">
            <div class="w-5 h-5 rounded-md border flex items-center justify-center shrink-0"
              :class="existingModelIds.includes(model.id)
                ? (isDark ? 'bg-d4 border-d4' : 'bg-l4 border-l4')
                : (fetchSelectedIds.includes(model.id)
                  ? (isDark ? 'bg-brand-400 border-brand-400' : 'bg-brand-500 border-brand-500')
                  : (isDark ? 'border-d4' : 'border-bdrF'))">
              <i v-if="fetchSelectedIds.includes(model.id)" class="ri-check-line text-[12px] text-white" />
              <i v-else-if="existingModelIds.includes(model.id)" class="ri-check-line text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
            </div>
            <span class="flex-1 min-w-0 truncate text-[12px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ model.id }}</span>
            <div class="flex items-center gap-1 shrink-0" @click.stop>
              <button v-for="(meta, key) in CAPABILITY_META" :key="key" type="button"
                class="flex items-center ctx-pill border cursor-pointer transition-colors"
                :disabled="existingModelIds.includes(model.id)"
                :class="fetchCapabilitiesFor(model)[key]
                  ? capClass(key)
                  : (isDark ? 'text-wt-dim bg-d4 border-bdr' : 'text-lt-aux bg-l4 border-bdrF')"
                style="font-size:10px;padding:2px 5px"
                @click="toggleFetchCapability(model.id, key)">
                <i :class="meta.icon" class="text-[9px]" />{{ meta.label }}
              </button>
              <span v-if="model.maxOutput && model.maxOutput !== '?'"
                class="ctx-pill" :class="isDark ? 'text-wt-dim bg-d0 border border-bdr' : 'text-lt-aux bg-l2 border border-bdrF'"
                style="font-size:9px;padding:1px 4px">
                {{ model.maxOutput }}
              </span>
            </div>
            <span v-if="existingModelIds.includes(model.id)" class="ctx-pill shrink-0" :class="isDark ? 'text-wt-dim bg-d4 border border-bdr' : 'text-lt-aux bg-l4 border border-bdrF'">{{ copy('models.existing') }}</span>
          </div>
          <div v-if="filteredFetchedModels.length === 0" class="text-center py-6">
            <span class="text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('models.noMatch') }}</span>
          </div>
        </div>
      </div>

      <template #footer="{ close }">
        <div class="flex-1 text-[11px]" :class="isDark ? 'text-brand-400' : 'text-brand-600'">
          <span v-if="fetchSelectedIds.length > 0">{{ copy('modals.fetch.selectedCount', { count: fetchSelectedIds.length }) }}</span>
        </div>
        <button @click="close()" class="px-4 py-2 rounded-lg text-[12px] font-medium transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ copy('modals.fetch.cancel') }}</button>
        <button @click="confirmFetchAdd(); close()" :disabled="fetchSelectedIds.length === 0"
          class="px-4 py-2 rounded-lg text-[12px] font-medium transition-colors"
          :class="fetchSelectedIds.length === 0
            ? (isDark ? 'bg-d4 text-wt-dim' : 'bg-l4 text-lt-aux')
            : (isDark ? 'bg-brand-400 text-d0 hover:bg-brand-500' : 'bg-brand-500 text-white hover:bg-brand-600')">
          {{ copy('modals.fetch.addSelected', { count: fetchSelectedIds.length }) }}
        </button>
      </template>
    </MsModal>

    <!-- Add model modal -->
    <MsModal v-if="showAddModal" v-model:show="showAddModal" :width="460" :show-footer="true">
      <template #header>
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-violet-400/8' : 'bg-violet-50'">
            <i class="ri-add-line text-[16px] text-violet-400" />
          </div>
          <span class="text-[13px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('modals.addModel.title') }}</span>
        </div>
      </template>

      <div class="space-y-3">
        <div>
          <label class="text-[11px] font-medium mb-1 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addModel.id') }}</label>
          <input v-model="addForm.id" type="text" :placeholder="copy('modals.addModel.idPlaceholder')"
            class="w-full h-8 rounded-lg px-3 text-[13.5px] font-mono outline-none transition-colors"
            :class="isDark ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub placeholder-lt-aux focus:border-brand-400'" />
        </div>
        <div>
          <label class="text-[11px] font-medium mb-1 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addModel.displayName') }}</label>
          <input v-model="addForm.name" type="text" :placeholder="copy('modals.addModel.namePlaceholder')"
            class="w-full h-8 rounded-lg px-3 text-[13.5px] outline-none transition-colors"
            :class="isDark ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub placeholder-lt-aux focus:border-brand-400'" />
        </div>
        <div class="flex items-center gap-3">
          <div class="flex-1">
            <label class="text-[11px] font-medium mb-1 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addModel.contextSize') }}</label>
            <input v-model="addForm.ctx" type="text" :placeholder="copy('modals.addModel.contextPlaceholder')"
              class="w-full h-8 rounded-lg px-3 text-[13.5px] outline-none transition-colors"
              :class="isDark ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub placeholder-lt-aux focus:border-brand-400'" />
          </div>
          <div class="flex-1">
            <label class="text-[11px] font-medium mb-1 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addModel.maxOutput') }}</label>
            <input v-model="addForm.maxOutput" type="text" :placeholder="copy('modals.addModel.maxOutputPlaceholder')"
              class="w-full h-8 rounded-lg px-3 text-[13.5px] outline-none transition-colors"
              :class="isDark ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub placeholder-lt-aux focus:border-brand-400'" />
          </div>
          <div class="flex-1">
            <label class="text-[11px] font-medium mb-1 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addModel.tier') }}</label>
            <select v-model="addForm.tier"
              class="w-full h-8 rounded-lg px-3 text-[13px] outline-none transition-colors appearance-none"
              :class="isDark ? 'bg-d0 border border-d4 text-wt-sub focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub focus:border-brand-400'">
              <option value="flagship">{{ copy('tiers.flagship') }}</option>
              <option value="balanced">{{ copy('tiers.balanced') }}</option>
              <option value="fast">{{ copy('tiers.fast') }}</option>
              <option value="embedding">{{ copy('tiers.embedding') }}</option>
            </select>
          </div>
        </div>
        <div>
          <label class="text-[11px] font-medium mb-1.5 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addModel.capabilities') }}</label>
          <div class="flex items-center gap-2 flex-wrap">
            <button v-for="(meta, key) in CAPABILITY_META" :key="key" @click="toggleAddCapability(key)"
              class="flex items-center ctx-pill border cursor-pointer transition-colors"
              :class="addForm.capabilities[key] ? capClass(key) : (isDark ? 'text-wt-dim bg-d4 border-bdr' : 'text-lt-aux bg-l4 border-bdrF')">
              <i :class="meta.icon" class="text-[12px]" /><span>{{ meta.label }}</span>
            </button>
          </div>
        </div>
        <!-- Cost fields -->
        <div>
          <label class="text-[11px] font-medium mb-1.5 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
            <i class="ri-money-cny-circle-line text-[12.5px]" />{{ copy('costUnits.editorLabel') }}
          </label>
          <div class="grid grid-cols-3 gap-2">
            <div v-for="field in COST_FIELDS" :key="field.key">
              <div class="flex items-center gap-1 mb-1">
                <i :class="[field.icon, 'text-[13px]', isDark ? 'text-wt-dim' : 'text-lt-aux']" />
                <span class="text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ field.label }}</span>
              </div>
              <input v-model.number="addForm[field.key]" type="number" step="0.001" min="0" :placeholder="field.placeholder"
                class="w-full h-8 rounded-lg px-2 text-[13.5px] font-mono outline-none transition-colors"
                :class="isDark ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub placeholder-lt-aux focus:border-brand-400'" />
            </div>
          </div>
        </div>
      </div>

      <template #footer="{ close }">
        <button @click="close()" class="px-4 py-2 rounded-lg text-[12px] font-medium transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ copy('modals.addModel.cancel') }}</button>
        <button @click="confirmAddModel(); close()" :disabled="!addForm.id"
          class="px-4 py-2 rounded-lg text-[12px] font-medium transition-colors"
          :class="addForm.id
            ? (isDark ? 'bg-brand-400 text-d0 hover:bg-brand-500' : 'bg-brand-500 text-white hover:bg-brand-600')
            : (isDark ? 'bg-d4 text-wt-dim' : 'bg-l4 text-lt-aux')">
          {{ copy('modals.addModel.add') }}
        </button>
      </template>
    </MsModal>

    <!-- Edit model modal -->
    <MsModal v-if="showEditModal" v-model:show="showEditModal" :width="460" :show-footer="true">
      <template #header>
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-brand-400/8' : 'bg-brand-50'">
            <i class="ri-edit-line text-[16px]" :class="isDark ? 'text-brand-400' : 'text-brand-600'" />
          </div>
          <span class="text-[13px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('modals.editModel.title') }}</span>
        </div>
      </template>

      <div class="space-y-3">
        <div>
          <label class="text-[11px] font-medium mb-1 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addModel.id') }}</label>
          <input :value="editForm.modelId" type="text" disabled
            class="w-full h-8 rounded-lg px-3 text-[13.5px] font-mono outline-none"
            :class="isDark ? 'bg-d4 text-wt-dim border border-d4' : 'bg-l4 text-lt-aux border border-l4'" />
        </div>
        <div>
          <label class="text-[11px] font-medium mb-1 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addModel.displayName') }}</label>
          <input v-model="editForm.name" type="text" :placeholder="copy('modals.editModel.namePlaceholder')"
            class="w-full h-8 rounded-lg px-3 text-[13.5px] outline-none transition-colors"
            :class="isDark ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub placeholder-lt-aux focus:border-brand-400'" />
        </div>
        <div class="flex items-center gap-3">
          <div class="flex-1">
            <label class="text-[11px] font-medium mb-1 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addModel.contextSize') }}</label>
            <input v-model="editForm.ctx" type="text" :placeholder="copy('modals.addModel.contextPlaceholder')"
              class="w-full h-8 rounded-lg px-3 text-[13px] outline-none transition-colors"
              :class="isDark ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub placeholder-lt-aux focus:border-brand-400'" />
          </div>
          <div class="flex-1">
            <label class="text-[11px] font-medium mb-1 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addModel.maxOutput') }}</label>
            <input v-model="editForm.maxOutput" type="text" :placeholder="copy('modals.addModel.maxOutputPlaceholder')"
              class="w-full h-8 rounded-lg px-3 text-[13px] outline-none transition-colors"
              :class="isDark ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub placeholder-lt-aux focus:border-brand-400'" />
          </div>
          <div class="flex-1">
            <label class="text-[11px] font-medium mb-1 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addModel.tier') }}</label>
            <select v-model="editForm.tier"
              class="w-full h-8 rounded-lg px-3 text-[13px] outline-none transition-colors appearance-none"
              :class="isDark ? 'bg-d0 border border-d4 text-wt-sub focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub focus:border-brand-400'">
              <option value="flagship">{{ copy('tiers.flagship') }}</option>
              <option value="balanced">{{ copy('tiers.balanced') }}</option>
              <option value="fast">{{ copy('tiers.fast') }}</option>
              <option value="embedding">{{ copy('tiers.embedding') }}</option>
            </select>
          </div>
        </div>
        <div>
          <label class="text-[11px] font-medium mb-1.5 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addModel.capabilities') }}</label>
          <div class="flex items-center gap-2 flex-wrap">
            <button v-for="(meta, key) in CAPABILITY_META" :key="key" @click="toggleEditCapability(key)"
              class="ctx-pill flex items-center border cursor-pointer transition-colors"
              :class="editForm.capabilities[key] ? capClass(key) : (isDark ? 'text-wt-dim bg-d4 border-bdr' : 'text-lt-aux bg-l4 border-bdrF')">
              <i :class="meta.icon" class="text-[13px]" /><span>{{ meta.label }}</span>
            </button>
          </div>
        </div>
        <!-- Cost fields -->
        <div>
          <label class="text-[11px] font-medium mb-1.5 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
            <i class="ri-money-cny-circle-line text-[12.5px]" />{{ copy('costUnits.editorLabel') }}
          </label>
          <div class="grid grid-cols-3 gap-2">
            <div v-for="field in COST_FIELDS" :key="field.key">
              <div class="flex items-center gap-1 mb-1">
                <i :class="[field.icon, 'text-[12px]', isDark ? 'text-wt-dim' : 'text-lt-aux']" />
                <span class="text-[11px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ field.label }}</span>
              </div>
              <input v-model.number="editForm[field.key]" type="number" step="0.001" min="0" :placeholder="field.placeholder"
                class="w-full h-8 rounded-lg px-2 text-[12px] font-mono outline-none transition-colors"
                :class="isDark ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub placeholder-lt-aux focus:border-brand-400'" />
            </div>
          </div>
        </div>
      </div>

      <template #footer="{ close }">
        <button @click="close()" class="px-4 py-2 rounded-lg text-[12px] font-medium transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ copy('modals.editModel.cancel') }}</button>
        <button @click="confirmEditModel(); close()"
          class="px-4 py-2 rounded-lg text-[12px] font-medium transition-colors"
          :class="isDark ? 'bg-brand-400 text-d0 hover:bg-brand-500' : 'bg-brand-500 text-white hover:bg-brand-600'">
          {{ copy('modals.editModel.save') }}
        </button>
      </template>
    </MsModal>

    <!-- Add provider modal -->
    <MsModal v-if="showAddProviderModal" v-model:show="showAddProviderModal" :width="440" :show-footer="true">
      <template #header>
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-violet-400/8' : 'bg-violet-50'">
            <i class="ri-add-circle-line text-[16px] text-violet-400" />
          </div>
          <span class="text-[13px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('modals.addProvider.title') }}</span>
        </div>
      </template>
      <div class="space-y-3">
        <div>
          <label class="text-[11px] font-medium mb-1 block" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('modals.addProvider.name') }}</label>
          <input v-model="addProviderForm.name" type="text" :placeholder="copy('modals.addProvider.placeholder')" @keyup.enter="confirmAddProvider"
            class="w-full h-8 rounded-md px-3 text-[13.5px] outline-none transition-colors"
            :class="isDark ? 'bg-d0 border border-d4 text-wt-sub placeholder-wt-dim focus:border-brand-400/40' : 'bg-l2 border border-bdrL text-lt-sub placeholder-lt-aux focus:border-brand-400'" />
        </div>
      </div>
      <template #footer="{ close }">
        <button @click="close()" class="px-4 py-2 rounded-lg text-[12.5px] font-medium transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ copy('modals.addProvider.cancel') }}</button>
        <button @click="confirmAddProvider(); close()" :disabled="!addProviderForm.name.trim()"
          class="px-4 py-2 rounded-lg text-[12.5px] font-medium transition-colors"
          :class="!addProviderForm.name.trim()
            ? (isDark ? 'bg-d4 text-wt-dim' : 'bg-l4 text-lt-aux')
            : (isDark ? 'bg-violet-400 text-d0 hover:bg-violet-500' : 'bg-violet-500 text-white hover:bg-violet-600')">
          {{ copy('modals.addProvider.add') }}
        </button>
      </template>
    </MsModal>

    <!-- Delete provider modal -->
    <MsModal v-if="showDeleteProviderModal" v-model:show="showDeleteProviderModal" :width="400" :show-footer="true">
      <template #header>
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-red-400/8' : 'bg-red-50'">
            <i class="ri-delete-bin-line text-[16px] text-red-400" />
          </div>
          <span class="text-[13px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('modals.deleteProvider.title') }}</span>
        </div>
      </template>
      <p class="text-[13px] leading-relaxed" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
        {{ copy('modals.deleteProvider.message', { name: pendingDeleteProvider?.name }) }}
      </p>
      <template #footer="{ close }">
        <button @click="close()" class="px-4 py-2 rounded-lg text-[12px] font-medium transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ copy('modals.deleteProvider.cancel') }}</button>
        <button @click="confirmDeleteProvider(); close()"
          class="px-4 py-2 rounded-lg text-[12px] font-medium transition-colors text-white bg-red-500 hover:bg-red-600">
          {{ copy('modals.deleteProvider.confirm') }}
        </button>
      </template>
    </MsModal>
  </div>
</template>

<style scoped>
.model-provider-content { container: model-provider / inline-size; }

.fade-enter-active,
.fade-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
</style>
