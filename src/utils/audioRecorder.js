/** 每次语音输入独享的录音资源；取消后到达的权限结果会立即释放。 */
const PCM_WORKLET_CODE = `
class PCMProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const samples = inputs[0]?.[0]
    if (samples?.length) {
      const pcm = new Int16Array(samples.length)
      for (let i = 0; i < samples.length; i++) {
        const value = Math.max(-1, Math.min(1, samples[i]))
        pcm[i] = value < 0 ? value * 0x8000 : value * 0x7fff
      }
      this.port.postMessage(pcm.buffer, [pcm.buffer])
    }
    return true
  }
}
registerProcessor('pcm-processor', PCMProcessor)
`

function cancelledError() { return new DOMException('录音已取消', 'AbortError') }

export function createAudioRecorder(onError = () => {}) {
  let cancelled = false
  let released = false
  let stream = null
  let context = null
  let source = null
  let analyser = null
  let worklet = null
  let sink = null
  let frame = null
  let recorder = null
  let chunks = []
  let pcmChunks = []
  let pcmBytes = 0
  let onChunk = null
  let stopResolve = null
  let permissionPromise = null

  function assertActive() { if (cancelled) throw cancelledError() }

  async function prepare() {
    assertActive()
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('当前环境无法访问麦克风')
    if (!permissionPromise) {
      permissionPromise = navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      }).then(acquired => {
        if (cancelled) {
          acquired.getTracks().forEach(track => track.stop())
          throw cancelledError()
        }
        stream = acquired
        for (const track of acquired.getTracks()) {
          track.addEventListener?.('ended', () => {
            if (!cancelled && !released) onError(new Error('麦克风已断开，请检查设备后重新录音'))
          }, { once: true })
        }
        return acquired
      })
    }
    await permissionPromise
    assertActive()
  }

  function meter(onLevel) {
    if (!onLevel) return
    analyser = context.createAnalyser()
    analyser.fftSize = 256
    source.connect(analyser)
    const data = new Uint8Array(analyser.fftSize)
    const tick = () => {
      if (cancelled || !analyser) return
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (const sample of data) sum += ((sample - 128) / 128) ** 2
      onLevel(Math.min(1, Math.sqrt(sum / data.length) * 4))
      frame = requestAnimationFrame(tick)
    }
    tick()
  }

  async function startRecording(onLevel) {
    await prepare()
    assertActive()
    const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
      .find(type => MediaRecorder.isTypeSupported(type))
    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {})
    recorder.onerror = () => { if (!cancelled) onError(new Error('录音设备发生错误，请重新录音')) }
    recorder.ondataavailable = event => { if (!cancelled && event.data?.size) chunks.push(event.data) }
    recorder.start(100)
    if (typeof AudioContext !== 'undefined') {
      const ownContext = new AudioContext()
      context = ownContext
      source = ownContext.createMediaStreamSource(stream)
      meter(onLevel)
      await ownContext.resume()
      assertActive()
    }
  }

  function stopRecording() {
    if (cancelled || !recorder || recorder.state === 'inactive') return Promise.resolve(null)
    return new Promise(resolve => {
      stopResolve = resolve
      const mimeType = recorder.mimeType || 'audio/webm'
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType })
        const audioFormat = mimeType.includes('ogg') ? 'ogg' : mimeType.includes('mp4') ? 'mp4' : 'webm'
        stopResolve = null
        release()
        resolve({ blob, audioFormat })
      }
      recorder.stop()
    })
  }

  async function startStreamingRecording(callback, onLevel) {
    await prepare()
    assertActive()
    // Web Audio 重采样，避免把设备的 44.1/48kHz PCM 当成服务端要求的 16kHz。
    const ownContext = new AudioContext({ sampleRate: 16000 })
    context = ownContext
    if (ownContext.sampleRate !== 16000) throw new Error('当前设备无法创建 16kHz 录音，请切换设备或使用录完识别')
    source = ownContext.createMediaStreamSource(stream)
    onChunk = callback
    const url = URL.createObjectURL(new Blob([PCM_WORKLET_CODE], { type: 'application/javascript' }))
    try { await ownContext.audioWorklet.addModule(url) } finally { URL.revokeObjectURL(url) }
    assertActive()
    worklet = new AudioWorkletNode(ownContext, 'pcm-processor', { channelCount: 1, channelCountMode: 'explicit' })
    worklet.onprocessorerror = () => { if (!cancelled) onError(new Error('音频处理发生错误，请重新录音')) }
    worklet.port.onmessage = event => {
      if (cancelled) return
      pcmChunks.push(event.data)
      pcmBytes += event.data.byteLength
      if (pcmBytes >= 3200) flush()
    }
    source.connect(worklet)
    sink = ownContext.createGain()
    sink.gain.value = 0
    worklet.connect(sink)
    sink.connect(ownContext.destination)
    meter(onLevel)
    await ownContext.resume()
    assertActive()
    return { sampleRate: 16000 }
  }

  function flush() {
    if (!pcmBytes || !onChunk) return
    const merged = new Uint8Array(pcmBytes)
    let offset = 0
    for (const buffer of pcmChunks) { merged.set(new Uint8Array(buffer), offset); offset += buffer.byteLength }
    pcmChunks = []
    pcmBytes = 0
    onChunk(merged.buffer)
  }

  async function stopStreamingRecording() {
    const ownContext = context
    if (ownContext?.state === 'running') await ownContext.suspend()
    await new Promise(resolve => setTimeout(resolve, 0))
    if (!cancelled) flush()
    release()
  }

  function release() {
    released = true
    if (frame !== null) cancelAnimationFrame(frame)
    frame = null
    if (worklet) { worklet.port.onmessage = null; worklet.onprocessorerror = null }
    for (const node of [source, analyser, worklet, sink]) { try { node?.disconnect() } catch { /* already detached */ } }
    stream?.getTracks().forEach(track => track.stop())
    context?.close().catch(() => {})
    source = analyser = worklet = sink = context = stream = null
    onChunk = null
  }

  function cancel() {
    cancelled = true
    if (recorder) {
      recorder.ondataavailable = recorder.onstop = recorder.onerror = null
      if (recorder.state !== 'inactive') { try { recorder.stop() } catch { /* already stopped */ } }
    }
    stopResolve?.(null)
    stopResolve = null
    chunks = []
    pcmChunks = []
    pcmBytes = 0
    release()
  }

  return { prepare, startRecording, stopRecording, startStreamingRecording, stopStreamingRecording, cancel }
}
