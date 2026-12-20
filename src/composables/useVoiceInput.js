import { onBeforeUnmount } from 'vue'
import { useMediaStore } from '@/stores/media'
import { createAudioRecorder } from '@/utils/audioRecorder'
import { createRealtimeSession } from '@/utils/realtimeASRService'
import { createVoiceInputController } from './voiceInputController.js'

export function useVoiceInput() {
  let storage
  try { storage = window.localStorage } catch { /* unavailable storage */ }
  const voice = createVoiceInputController({
    mediaStore: useMediaStore(),
    createRecorder: createAudioRecorder,
    createRealtime: createRealtimeSession,
    getApi: () => window.electronAPI,
    storage,
  })
  onBeforeUnmount(voice.cancel)
  return voice
}
