import { TokenRecorder } from '../agents/TokenRecorder.js'
import { calcCost } from '../agents/runtime/modelCosts.js'
import { UsageRepository } from '../db/repositories/UsageRepository.js'

const numeric = value => (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value))
const tokens = value => numeric(value) ? Math.max(0, Math.trunc(Number(value))) : 0

// token_usage and its charts sum five disjoint categories. LangChain includes
// cached input and reasoning output in its input/output totals; raw Anthropic
// usage reports cache input separately instead.
export function learningModelUsage(result) {
  for (const generation of result?.generations?.flat?.() || []) {
    const usage = learningModelUsage(generation?.message)
    if (usage) return usage
  }
  const candidates = [
    [result?.usage_metadata, true],
    [result?.response_metadata?.tokenUsage, false],
    [result?.response_metadata?.usage, false],
    [result?.llmOutput?.tokenUsage, false],
    [result?.llmOutput?.usage, false],
    [result?.usage, false],
    [result?.response?.data?.usage, false],
  ]
  for (const [usage, standardized] of candidates) {
    if (!usage || typeof usage !== 'object') continue
    const input = usage.input_tokens ?? usage.inputTokens ?? usage.prompt_tokens ?? usage.promptTokens
    const output = usage.output_tokens ?? usage.outputTokens ?? usage.completion_tokens ?? usage.completionTokens
    const cacheRead = usage.input_token_details?.cache_read ?? usage.prompt_tokens_details?.cached_tokens
      ?? usage.input_tokens_details?.cached_tokens ?? usage.cache_read_input_tokens ?? usage.cache_read_tokens ?? usage.cacheReadTokens
    const cacheWrite = usage.input_token_details?.cache_creation ?? usage.cache_creation_input_tokens ?? usage.cache_write_tokens ?? usage.cacheWriteTokens
    const thinking = usage.output_token_details?.reasoning ?? usage.completion_tokens_details?.reasoning_tokens
      ?? usage.output_tokens_details?.reasoning_tokens ?? usage.thinking_tokens ?? usage.thinkingTokens
    if (![input, output, cacheRead, cacheWrite, thinking].some(numeric)) continue
    const cacheReadTokens = tokens(cacheRead), cacheWriteTokens = tokens(cacheWrite), thinkingTokens = tokens(thinking)
    const separateCache = !standardized && ('cache_read_input_tokens' in usage || 'cache_creation_input_tokens' in usage)
    return {
      inputTokens: Math.max(0, tokens(input) - (separateCache ? 0 : cacheReadTokens + cacheWriteTokens)),
      outputTokens: Math.max(0, tokens(output) - thinkingTokens),
      cacheReadTokens, cacheWriteTokens, thinkingTokens,
    }
  }
  return null
}

// Local to preparation/path calls: instrumenting the shared model factory
// would double-count tutor and other callers that already record their usage.
export function trackLearningModel(model, { db, providerId, modelId, agentId, conversationId, runId }) {
  const database = db?.db
  const sink = typeof db?.createTokenUsage === 'function'
    ? typeof database?.prepare === 'function' ? new UsageRepository({ db: database }) : {
      createTokenUsage(data) {
        if (db.db !== database) throw new Error('用量所属工作区已切换，不能写入新工作区。')
        return db.createTokenUsage(data)
      },
    } : null
  const recorder = sink ? new TokenRecorder(sink) : null
  let iteration = 0
  return {
    async invoke(messages, options = {}) {
      const started = Date.now(), round = ++iteration
      let recorded = false
      const record = result => {
        if (recorded) return
        const usage = learningModelUsage(result)
        if (!usage) return // Unknown usage is not a measured zero.
        recorded = true
        recorder?.record({ providerId, modelId, agentId, conversationId, runId, iteration: round, usage,
          latencyMs: Math.max(0, Date.now() - started),
          cost: calcCost(modelId, { ...usage, outputTokens: usage.outputTokens + usage.thinkingTokens }),
        })
      }
      const handler = { name: 'learning-space-token-usage', handleLLMEnd: record, handleLLMError: record }
      try {
        const result = await model.invoke(messages, { ...options, callbacks: [...(Array.isArray(options.callbacks) ? options.callbacks : []), handler] })
        record(result) // Fallback for compatible/custom models without callbacks.
        return result
      } catch (error) {
        record(error)
        throw error
      }
    },
  }
}
