import { createMiddleware } from 'langchain'
import { ToolMessage } from '@langchain/core/messages'
import { StateBackend } from 'deepagents'
import { resolveModelContextWindow } from '../../generation/ContextPackBuilder.js'
import { learningMcpBinding, mcpResultFailed } from './tutorMcpTools.js'

const TOOL_NAMES = new Set([
  'read_learning_source',
  'read_current_learning_context',
  'read_current_node_notes',
  'save_current_node_note',
  'save_current_lecture',
  'create_learning_branch',
  'search_learning_concepts',
  'understand_learning_image',
])
export const TUTOR_OUTPUT_TAG = 'learning-space-tutor-output'

export function isBoundLearningMcpTool(item) {
  return !!learningMcpBinding(item)
}

export function configureTutorModelContext(model, db, request) {
  // Reuse the app's persisted model catalog so custom providers' ctx metadata
  // reaches DeepAgents. With no catalog value, retain the SDK model profile.
  const contextWindow = resolveModelContextWindow({ db, providerId: request.providerId, model: request.model, fallback: 0 })
  if (contextWindow > 0) {
    // OpenAI/Anthropic expose getter-only profiles backed by shared SDK tables.
    // Shadow the getter on this run's instance, preserving all other metadata
    // without assigning to the getter or mutating the shared profile object.
    Object.defineProperty(model, 'profile', {
      value: { ...model.profile, maxInputTokens: contextWindow },
      configurable: true,
    })
  }
  return model
}

// DeepAgents adds built-in tools even when tools/subagents are empty. Restrict
// both model binding and dispatch; a hallucinated built-in call must never run.
export function tutorAgentOptions({ model, tools, systemPrompt, name, assertActive = () => {} }) {
  const scopedTools = Array.isArray(tools)
    ? tools.filter(item => item && typeof item.invoke === 'function' && (TOOL_NAMES.has(item.name) || isBoundLearningMcpTool(item))) : []
  const allowedNames = new Set(scopedTools.map(item => item.name))
  const boundary = createMiddleware({
    name: 'learningSpaceToolBoundary',
    wrapModelCall: async (request, handler) => {
      assertActive()
      const result = await handler({
        ...request,
        // Summarization runs before this middleware. Tag only the public model
        // call so its internal summary never becomes visible tutor prose.
        model: request.model.withConfig({ tags: [TUTOR_OUTPUT_TAG] }),
        tools: (request.tools || []).filter(item => allowedNames.has(item.name)),
      })
      assertActive()
      return result
    },
    wrapToolCall: async (request, handler) => {
      assertActive()
      const toolName = request.toolCall?.name || request.tool?.name
      if (!allowedNames.has(toolName)) return new ToolMessage({
        content: '学习空间禁止此工具。只能调用主进程绑定的当前目标/节点学习工具。',
        tool_call_id: request.toolCall?.id || '', name: toolName, status: 'error',
      })
      const result = await handler(request)
      assertActive()
      if (learningMcpBinding(scopedTools.find(item => item.name === toolName)) && mcpResultFailed(result.content)) result.status = 'error'
      return result
    },
  })
  return {
    model, tools: scopedTools, systemPrompt: systemPrompt || '', name,
    // Per-run state only. Never attach the general AgentService filesystem,
    // shared checkpointer/store, chosen Agent skills, or custom subagents.
    backend: runtime => new StateBackend(runtime),
    permissions: [{ operations: ['read', 'write'], paths: ['/**'], mode: 'deny' }],
    subagents: [], skills: [], memory: [],
    middleware: [boundary],
  }
}
