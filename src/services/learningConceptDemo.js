// The explicit example mode keeps identities, sources and graph writes in memory.
export function createConceptDemo({ goals, clone, id, findGoal, findNode, checkEdge }) {
  const concepts = new Map()
  for (const goal of goals) for (const node of goal.nodes) {
    node.concept_id ||= id('concept')
    concepts.set(node.concept_id, { id: node.concept_id, title: node.title, summary: node.summary || '', domain: '', aliases: [], sources: [] })
  }
  const search = (goalId, query = '', limit = 20) => {
    findGoal(goalId)
    const needle = String(query).trim().normalize('NFKC').toLocaleLowerCase()
    return [...concepts.values()].filter(concept => [concept.title, concept.summary, concept.domain, ...concept.aliases]
      .some(value => String(value).normalize('NFKC').toLocaleLowerCase().includes(needle)))
      .slice(0, Math.max(1, Math.min(50, Number(limit) || 20))).map(concept => {
        const usages = goals.flatMap(goal => goal.nodes.filter(node => node.concept_id === concept.id).map(node => ({
          goal_id: goal.id, goal_name: goal.name, node_id: node.id, node_title: node.title, status: node.status,
        })))
        return clone({ ...concept, usages, currentNodeId: usages.find(item => item.goal_id === goalId)?.node_id || '' })
      })
  }
  const transaction = action => {
    const previousGoals = clone(goals), previousConcepts = clone([...concepts])
    try { return action() } catch (error) {
      goals.splice(0, goals.length, ...previousGoals)
      concepts.clear()
      for (const [key, concept] of previousConcepts) concepts.set(key, concept)
      throw error
    }
  }
  const addEdge = (goal, from, to) => {
    if (goal.edges.some(edge => edge.from_node_id === from && edge.to_node_id === to)) return
    checkEdge(goal, from, to)
    goal.edges.push({ goal_id: goal.id, from_node_id: from, to_node_id: to })
  }
  const resolve = (goalId, data, sourceType = 'manual') => {
    const goal = findGoal(goalId)
    if (data.source_node_id) findNode(goalId, data.source_node_id)
    if (data.conceptId && data.createNewConcept) throw Error('概念不能同时选择复用和新建')
    let concept = data.conceptId ? concepts.get(data.conceptId) : null
    if (data.conceptId && !concept) throw Error('所选概念不存在，请重新检索')
    if (!concept && !data.createNewConcept && search(goalId, data.title).length) throw Error('已找到相似概念，请选择复用或明确新建概念')
    const conceptCreated = !concept
    if (!concept) {
      concept = { id: id('concept'), title: data.title, summary: data.summary || '', domain: data.domain || '', aliases: data.aliases || [], sources: [] }
      concepts.set(concept.id, concept)
    }
    let node = goal.nodes.find(item => item.concept_id === concept.id)
    const nodeCreated = !node
    if (!node) {
      const nodeData = clone(data)
      for (const key of ['documentId', 'sourceAnchor', 'anchor', 'sourceRef', 'source_node_id', 'sourceNodeId', 'sourceType', 'conceptId', 'concept_id', 'createNewConcept', 'conceptResolved', 'parent_node_id', 'dependsOn', 'dependsOnNodeIds']) delete nodeData[key]
      node = { ...nodeData, id: id('node'), concept_id: concept.id, goal_id: goalId, lecture: data.lecture || '', status: data.status || 'not_started', is_branch: !!data.source_node_id }
      goal.nodes.push(node)
    }
    concept.sources.push({ id: id('source'), source_type: sourceType, goal_id: goalId, node_id: node.id,
      document_id: data.documentId || '',
      source_ref: { ...data.sourceRef, sourceNodeId: data.source_node_id || '' }, anchor: data.sourceAnchor || {} })
    if (data.parent_node_id) addEdge(goal, data.parent_node_id, node.id)
    return clone({ ...node, nodeAction: nodeCreated ? 'created' : 'reused', conceptAction: conceptCreated ? 'created' : 'reused' })
  }
  return {
    searchConcepts: search,
    sourcesFor: conceptId => clone(concepts.get(conceptId)?.sources || []),
    createNode: (goalId, data) => transaction(() => resolve(goalId, data, data.sourceType || 'manual')),
    savePathDraft: (goalId, draft) => transaction(() => {
      const goal = findGoal(goalId)
      const saved = draft.map(node => resolve(goalId, node, 'path'))
      draft.forEach((node, index) => {
        for (const parent of node.dependsOn || []) {
          if (!Number.isInteger(parent) || parent < 0 || parent >= index) throw Error('学习路径依赖关系无效')
          addEdge(goal, saved[parent].id, saved[index].id)
        }
        for (const parent of node.dependsOnNodeIds || []) addEdge(goal, parent, saved[index].id)
      })
      return saved
    }),
  }
}
