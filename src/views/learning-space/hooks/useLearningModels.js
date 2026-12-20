import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { parseModelRef } from '@/utils/modelRef'
import { useMessage } from '@/components/MsMessage/useMessage'

export function useLearningModels({ store, goal, settingsStore }) {
  const message = useMessage()
  const agents = ref([])
  let disposed = false

  function resolveProvider(agentId = '') {
    const agent = agents.value.find(item => item.id === agentId)
    const modelRef = agent?.model || settingsStore.defaultModels?.chat || ''
    const parsed = parseModelRef(modelRef)
    const provider = settingsStore.providers?.find(item => item.id === parsed.providerId)
      || settingsStore.providers?.find(item => item.enabled && item.models?.some(model => model.id === parsed.modelId))
    const model = provider?.models?.find(item => item.id === parsed.modelId && item.enabled)
      || provider?.models?.find(item => item.enabled && item.tier !== 'embedding')
    return provider && model && provider.enabled ? { provider, model } : null
  }

  const hasPathModel = computed(() => store.isDemo || !!resolveProvider(goal.value?.default_agent_id)?.provider.baseUrl)
  function modelRequest(agentId) {
    if (store.isDemo) return {}
    const configured = resolveProvider(agentId)
    if (!configured?.provider.baseUrl) {
      message.warning('请先在设置中配置可用的聊天模型。你的输入会保留。')
      return null
    }
    const defaultVision = (() => {
      const modelRef = settingsStore.defaultModels?.vision || ''
      if (!modelRef) return null
      const parsedVision = parseModelRef(modelRef)
      const provider = settingsStore.providers?.find(item => item.id === parsedVision.providerId)
        || settingsStore.providers?.find(item => item.enabled && item.models?.some(model => model.id === parsedVision.modelId))
      const model = provider?.models?.find(item => item.id === parsedVision.modelId && item.enabled && item.capabilities?.vision)
      if (!provider?.enabled || !provider.baseUrl || !model) return null
      return {
        modelHasVision: true,
        providerId: provider.id,
        apiFormat: provider.apiFormat || 'openai',
        apiKey: provider.apiKey || '',
        baseUrl: provider.baseUrl,
        model: parsedVision.modelId || model.id,
      }
    })()
    return {
      providerId: configured.provider.id,
      apiFormat: configured.provider.apiFormat || 'openai',
      apiKey: configured.provider.apiKey || '',
      baseUrl: configured.provider.baseUrl,
      model: parseModelRef(configured.model.id).modelId || configured.model.id,
      modelHasVision: !!configured.model.capabilities?.vision,
      visionModel: defaultVision,
    }
  }

  async function loadAgents() {
    const session = store.sessionId
    try {
      const result = await store.api.listAgents()
      if (!disposed && session === store.sessionId) agents.value = result
    } catch {
      if (!disposed && session === store.sessionId) message.error('导师列表加载失败，请重新打开学习空间。')
    }
  }

  onMounted(loadAgents)
  onBeforeUnmount(() => { disposed = true })

  return {
    agents, hasPathModel, modelRequest,
  }
}
