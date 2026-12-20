// Import and hydrate domain stores only when a page or an interaction needs them.
const resourceLoaders = {
  agents: async () => (await import('@/stores/agents')).useAgentsStore(),
  tasks: async () => (await import('@/stores/tasks')).useTasksStore(),
  conversations: async () => (await import('@/stores/conversations')).useConversationsStore(),
}

const pendingLoads = new Map()

export function ensureResourceLoaded(name) {
  if (!window.electronAPI?.db) return Promise.resolve()
  if (pendingLoads.has(name)) return pendingLoads.get(name)
  const getStore = resourceLoaders[name]
  if (!getStore) return Promise.reject(new Error(`Unknown route resource: ${name}`))

  const pending = (async () => {
    const store = await getStore()
    if (!store.loaded) await store.loadFromDb()
  })().finally(() => pendingLoads.delete(name))
  pendingLoads.set(name, pending)
  return pending
}

export function getRouteResourceNames(path) {
  if (path === '/') return ['tasks']
  if (path === '/workchat') return ['conversations', 'agents']
  if (/^\/(agents|skills|tools)(\/|$)/.test(path) || path === '/settings/usage') return ['agents']
  // Documents, knowledge bases, notes, outputs, tasks and trash load in their own pages.
  return []
}

export function ensureRouteResources(path) {
  return Promise.all(getRouteResourceNames(path).map(ensureResourceLoaded))
}
