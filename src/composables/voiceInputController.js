import { computed, ref } from 'vue'
import { getSpeechInputMode } from '../utils/speechInputMode.js'

function requestId() { return globalThis.crypto.randomUUID() }

export function createVoiceInputController({ mediaStore, createRecorder, createRealtime, getApi, storage }) {
  let savedRef = ''
  try { savedRef = storage?.getItem('voiceInput.selectedModelRef') || '' } catch { /* storage may be unavailable */ }
  const preferredRef = ref(savedRef)
  const status = ref('idle')
  const errorMsg = ref('')
  const noticeMsg = ref('')
  const duration = ref(0)
  const audioLevel = ref(0)
  const partialText = ref('')
  const sessionModel = ref(null)
  let current = null

  const availableModels = computed(() => mediaStore.configuredModels.filter(model => {
    if (getSpeechInputMode(model.providerId, model.modelId) === 'unavailable') return false
    const provider = mediaStore.speechSettings.providers[model.providerId]
    return provider?.enabled && (model.providerId === 'aliyun_bailian_asr'
      ? Boolean(provider.apiKey?.trim() && provider.workspaceId?.trim())
      : Boolean(provider.baseUrl?.trim()))
  }))
  const preferredModel = computed(() => availableModels.value.find(model => model.ref === preferredRef.value)
    || availableModels.value.find(model => model.ref === mediaStore.defaultModel?.ref)
    || availableModels.value[0] || null)
  const selectedModel = computed(() => sessionModel.value || preferredModel.value)
  const selectedModelRef = computed(() => selectedModel.value?.ref || '')
  const isRealtimeModel = computed(() => getSpeechInputMode(selectedModel.value?.providerId, selectedModel.value?.modelId) === 'realtime')
  const isStreamingModel = computed(() => !isRealtimeModel.value && selectedModel.value?.streaming === true)
  const isBusy = computed(() => ['preparing', 'recording', 'transcribing'].includes(status.value))
  const canRetry = computed(() => status.value === 'error' && Boolean(current?.audio?.blob?.size))

  function live(run) { return current === run && !run.cancelled }
  function clearTimer(run) { if (run?.timer) clearInterval(run.timer); if (run) run.timer = null }
  function release(run, abort = false) {
    if (!run) return
    clearTimer(run)
    run.recorder?.cancel()
    if (abort) {
      run.session?.cancel().catch(() => {})
      if (run.requestId) Promise.resolve(getApi()?.media?.cancelTranscription?.(run.requestId)).catch(() => {})
    }
    run.session?.cleanup()
    run.session = null
    run.unsubscribe?.()
    run.unsubscribe = null
  }

  function fail(run, error) {
    if (!live(run) || run.failed) return
    run.failed = true
    release(run, true)
    audioLevel.value = 0
    errorMsg.value = error?.name === 'NotAllowedError'
      ? '麦克风权限被拒绝，请在系统设置中允许后重新录音'
      : error?.name === 'NotFoundError' ? '未找到麦克风，请连接设备后重新录音'
        : error?.message || '语音识别失败，请重新录音'
    status.value = 'error'
  }

  function cancel() {
    const run = current
    current = null
    if (run) run.cancelled = true
    release(run, true)
    status.value = 'idle'
    errorMsg.value = ''
    noticeMsg.value = ''
    partialText.value = ''
    audioLevel.value = 0
    duration.value = 0
    sessionModel.value = null
  }

  async function start() {
    if (isBusy.value) return false
    cancel()
    const run = { id: requestId(), cancelled: false, failed: false }
    run.recorder = createRecorder(error => fail(run, error))
    current = run
    status.value = 'preparing'
    try {
      if (!mediaStore.speechSettingsLoaded) await mediaStore.loadSpeechSettings()
      if (!live(run)) return false
      const model = preferredModel.value
      if (!model) throw new Error('未配置可用的语音输入模型，请前往语音模型设置')
      run.model = { ...model }
      run.realtime = getSpeechInputMode(model.providerId, model.modelId) === 'realtime'
      run.streaming = !run.realtime && model.streaming === true
      sessionModel.value = run.model
      const provider = mediaStore.speechSettings.providers[model.providerId]
      const modelConfig = provider.models?.find(item => item.id === model.modelId)
      await run.recorder.prepare()
      if (!live(run)) return false
      if (run.realtime) {
        run.session = createRealtime({
          sessionId: run.id, workspaceId: provider.workspaceId, apiKey: provider.apiKey,
          region: provider.region || 'cn-beijing', model: model.modelId, format: 'pcm', sampleRate: 16000,
          language: modelConfig?.language || 'auto', customParams: JSON.parse(JSON.stringify(modelConfig?.customParams || {})),
        }, {
          onPartial: (_delta, full) => { if (live(run) && !run.failed) partialText.value = full },
          onComplete: full => {
            if (!live(run) || run.failed) return
            partialText.value = full
            if (status.value === 'recording') fail(run, new Error('实时会话已结束，可保留已识别文字或重新录音'))
          },
          onError: error => fail(run, error),
        })
        await run.session.start()
        if (!live(run) || run.failed) return false
        await run.recorder.startStreamingRecording(
          bytes => { if (live(run) && !run.failed) run.session?.sendAudio(bytes) },
          level => { if (live(run) && !run.failed) audioLevel.value = level },
        )
      } else {
        await run.recorder.startRecording(level => { if (live(run)) audioLevel.value = level })
      }
      if (!live(run) || run.failed) return false
      run.startedAt = Date.now()
      status.value = 'recording'
      run.timer = setInterval(() => { if (live(run)) duration.value = Math.floor((Date.now() - run.startedAt) / 1000) }, 250)
      return true
    } catch (error) {
      if (live(run)) fail(run, error)
      else run.recorder.cancel()
      return false
    }
  }

  function succeed(run, text, warnings = []) {
    if (!live(run) || run.failed) return ''
    const result = String(text || '').trim()
    if (!result) throw new Error('没有识别到语音，请检查麦克风后重新录音')
    release(run)
    current = null
    partialText.value = ''
    errorMsg.value = ''
    noticeMsg.value = [...new Set((Array.isArray(warnings) ? warnings : []).filter(value => typeof value === 'string' && value.trim()))].join(' ')
    audioLevel.value = 0
    sessionModel.value = null
    status.value = 'idle'
    return result
  }

  async function transcribe(run) {
    const attempt = requestId()
    run.requestId = attempt
    run.failed = false
    errorMsg.value = ''
    status.value = 'transcribing'
    try {
      const api = getApi()?.media
      if (!api?.transcribeAudio) throw new Error('语音识别需要桌面端环境')
      if (run.streaming && api.onTranscriptionPartial) {
        run.unsubscribe = api.onTranscriptionPartial(event => {
          if (live(run) && !run.failed && event?.requestId === attempt && run.requestId === attempt) partialText.value = event.text || ''
        })
      }
      const bytes = await run.audio.blob.arrayBuffer()
      if (!live(run) || run.requestId !== attempt) return ''
      const result = await api.transcribeAudio(bytes, {
        requestId: attempt, ref: run.model.ref, audioFormat: run.audio.audioFormat, durationMs: run.durationMs,
        streaming: run.streaming,
      })
      if (!live(run) || run.requestId !== attempt) return ''
      if (!result?.success) throw new Error(result?.message || result?.error || '语音识别失败')
      return succeed(run, result.text, result.warnings)
    } catch (error) {
      if (live(run) && run.requestId === attempt) fail(run, error)
      return ''
    }
  }

  async function stop() {
    const run = current
    if (!run || status.value !== 'recording') return ''
    clearTimer(run)
    run.durationMs = Math.max(1, Date.now() - run.startedAt)
    status.value = 'transcribing'
    audioLevel.value = 0
    try {
      if (run.realtime) {
        await run.recorder.stopStreamingRecording()
        if (!live(run) || run.failed) return ''
        const text = await run.session.stop()
        return succeed(run, text)
      }
      run.audio = await run.recorder.stopRecording()
      if (!live(run)) return ''
      if (!run.audio?.blob?.size) throw new Error('录音为空，请检查麦克风后重新录音')
      return transcribe(run)
    } catch (error) {
      fail(run, error)
      return ''
    }
  }

  async function retry() { return canRetry.value && current ? transcribe(current) : '' }
  function takePartial() { const text = partialText.value.trim(); cancel(); return text }
  function selectModel(value) {
    if (isBusy.value) return
    cancel()
    preferredRef.value = value
    try { storage?.setItem('voiceInput.selectedModelRef', value) } catch { /* unavailable storage */ }
  }
  function formatDuration() { return `${Math.floor(duration.value / 60)}:${String(duration.value % 60).padStart(2, '0')}` }

  return {
    status, errorMsg, noticeMsg, duration, audioLevel, partialText, selectedModelRef, availableModels,
    hasModels: computed(() => availableModels.value.length > 0), selectedModel, isRealtimeModel,
    isStreamingModel, isBusy, canRetry,
    start, stop, cancel, retry, takePartial, selectModel, resetError: cancel, formatDuration,
  }
}
