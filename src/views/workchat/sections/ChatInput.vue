<script setup>
import { ref, watch, computed, nextTick, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import ChatTokenEditor from './chat/ChatTokenEditor.vue'
import ChatVoiceInput from './chat/ChatVoiceInput.vue'
import ChatVoiceModelMenu from './chat/ChatVoiceModelMenu.vue'
import ChatContextPills from './chat/ChatContextPills.vue'
import ChatPopoverLayer from './chat/ChatPopoverLayer.vue'
import { useMessage } from '@/components/MsMessage/useMessage'
import TextEditContextMenu from '@/components/TextEditContextMenu.vue'
import { useAgentsStore } from '@/stores/agents'
import { useSettingsStore } from '@/stores/settings'
import { useQuickInputsStore } from '@/stores/quickInputs'
import { useMediaStore } from '@/stores/media'
import { useVoiceInput } from '@/composables/useVoiceInput'
import { useRouter } from 'vue-router'
import { displayTextFromDocument, isStructuredInputDocument, normalizeInputDocument, resolvedTextFromDocument } from '@/utils/chatInputDocument'
import { speechInputModeLabel } from '@/utils/speechInputMode'
import {
  canCreateAttachmentFromFile,
  collectFilesFromDataTransfer,
  createAttachmentContextItems,
} from './chat/attachmentContext'

const props = defineProps({
  isDark: Boolean,
  conversationKey: { type: String, default: '' },
  isStreaming: Boolean,
  isCompressing: Boolean,
  hasMessages: Boolean,
  selectedAgent: Object,
  ctxItems: Array,
  contextLength: { type: Number, default: 30 },
  allAgents: Array,
  availableWikis: { type: Array, default: () => [] },
  selectedWikiIds: { type: Array, default: () => [] },
  totalInputTokens: { type: Number, default: 0 },
  totalOutputTokens: { type: Number, default: 0 },
  lastLatencyMs: { type: Number, default: 0 },
  lastCost: { type: Number, default: 0 },
  commandInsertRequest: Object,
})

const emit = defineEmits([
  'send',
  'cancel',
  'select-agent',
  'remove-agent',
  'add-ctx',
  'remove-ctx',
  'toggle-wiki',
  'clear-wiki',
  'update-context-length',
  'compress-context',
  'clear-ctx',
  'clear-messages',
])

const inputDocument = ref([])
const activePopover = ref(null) // 'agent' | 'attach' | 'wiki' | 'ctx' | null
const popoverPos = ref({ left: 0, bottom: 0, arrowLeft: 18 })
const attachBtnRef = ref(null)
const agentBtnRef = ref(null)
const wikiBtnRef = ref(null)
const ctxBtnRef = ref(null)
const tokenEditorRef = ref(null)
const textEditMenuRef = ref(null)
const MAX_INPUT_LENGTH = 2000
const { t, locale } = useI18n()
const msg = useMessage()
const agentsStore = useAgentsStore()
const settingsStore = useSettingsStore()
const quickInputsStore = useQuickInputsStore()
const mediaStore = useMediaStore()
const router = useRouter()
const voiceBtnRef = ref(null)
const voiceModelToggleRef = ref(null)
const showVoiceModelDropdown = ref(false)
const voiceDraftExpanded = ref(false)
const voiceDraftId = `voice-draft-${Math.random().toString(36).slice(2, 10)}`
const voiceInsertionContext = ref({ replacedLength: 0, before: '', after: '' })
let voiceInsertionRange = null
let voiceActionVersion = 0
const thinkingBtnRef = ref(null)
const showThinkingDropdown = ref(false)
const thinkingDropdownPos = ref({ left: 0, bottom: 0, arrowLeft: 18 })
const thinkingIntensity = computed(() => settingsStore.chatThinkingIntensity || 'auto')
const thinkingIntensityOptions = computed(() => [
  { key: 'auto', label: t('workchat.input.thinking.auto'), icon: 'ri-magic-line', desc: t('workchat.input.thinking.followDefault'), level: 0, group: 'mode' },
  { key: 'off', label: t('workchat.input.thinking.off'), icon: 'ri-shut-down-line', desc: t('workchat.input.thinking.none'), level: -1, group: 'mode' },
  { key: 'low', label: 'Low', icon: 'ri-flashlight-line', desc: t('workchat.input.thinking.fast'), level: 1, group: 'intensity' },
  { key: 'medium', label: 'Medium', icon: 'ri-brain-line', desc: t('workchat.input.thinking.balanced'), level: 2, group: 'intensity' },
  { key: 'high', label: 'High', icon: 'ri-mind-map', desc: t('workchat.input.thinking.deep'), level: 3, group: 'intensity' },
  { key: 'xhigh', label: 'XHigh', icon: 'ri-rocket-2-line', desc: t('workchat.input.thinking.veryDeep'), level: 4, group: 'intensity' },
  { key: 'max', label: 'Max', icon: 'ri-fire-line', desc: t('workchat.input.thinking.max'), level: 5, group: 'intensity' },
])
const {
  status: voiceStatus,
  errorMsg: voiceErrorMsg,
  noticeMsg: voiceNoticeMsg,
  audioLevel: voiceAudioLevel,
  partialText: voicePartialText,
  selectedModelRef: voiceSelectedModelRef,
  availableModels: voiceAvailableModels,
  selectedModel: voiceSelectedModel,
  isRealtimeModel: voiceIsRealtime,
  isStreamingModel: voiceIsStreaming,
  start: voiceStart,
  stop: voiceStop,
  cancel: voiceCancel,
  selectModel: voiceSelectModel,
  retry: voiceRetry,
  takePartial: voiceTakePartial,
  canRetry: voiceCanRetry,
  isBusy: voiceBusy,
  formatDuration: voiceFormatDuration,
} = useVoiceInput()

const totalTokens = computed(() => props.totalInputTokens + props.totalOutputTokens)
const inputText = computed(() => displayTextFromDocument(inputDocument.value))
const resolvedInputText = computed(() => resolvedTextFromDocument(inputDocument.value))
const charCount = computed(() => inputText.value.length)
const selectedWikiCount = computed(() => props.selectedWikiIds?.length || 0)
const selectedWikiNames = computed(() => {
  const names = (props.availableWikis || [])
    .filter(wiki => props.selectedWikiIds?.includes(wiki.id))
    .map(wiki => wiki.name || wiki.id)
  return names
})
const wikiButtonLabel = computed(() => {
  if (!selectedWikiCount.value) return 'Wiki'
  if (selectedWikiCount.value === 1) return selectedWikiNames.value[0] || 'Wiki'
  return `Wiki ${selectedWikiCount.value}`
})
const thinkingLabel = computed(() => {
  const opt = thinkingIntensityOptions.value.find(o => o.key === thinkingIntensity.value)
  return opt ? opt.label : t('workchat.input.thinking.auto')
})

const canSend = computed(() => inputText.value.trim() && !props.isStreaming && !voiceBusy.value && charCount.value <= MAX_INPUT_LENGTH)

// Toolbar visibility from settings (Agent selector and Clear button are always visible)
const showAttach = computed(() => settingsStore.chatToolbarAttach !== false)
const showWiki = computed(() => settingsStore.chatToolbarWiki !== false)
const showContext = computed(() => settingsStore.chatToolbarContext !== false)
const showVoice = computed(() => settingsStore.chatToolbarVoice !== false)
const showTokenCounter = computed(() => settingsStore.chatToolbarTokenCounter !== false)
const showLatency = computed(() => settingsStore.chatToolbarLatency !== false)

const agentSkills = computed(() => {
  if (!props.selectedAgent?.skills?.length) return []
  return props.selectedAgent.skills
    .map(sid => agentsStore.allAvailableSkills.find(s => s.id === sid))
    .filter(Boolean)
})

const slashCommandItems = computed(() => agentSkills.value.map(skill => {
  const description = skillDescription(skill)
  const keywords = [skill.id, skill.name, skill.category, description].filter(Boolean)
  return {
    type: 'skill',
    typeLabel: 'Skill',
    id: skill.id,
    label: `/${skill.id}`,
    name: skill.name || skill.id,
    description,
    insertText: `/${skill.id}`,
    icon: skill.icon || 'ri-magic-line',
    color: skill.color,
    keywords,
    searchText: keywords.join(' ').toLowerCase(),
    priority: 100,
  }
}))

const sendButtonClass = computed(() => {
  if (canSend.value) {
    return props.isDark
      ? 'bg-brand-500 text-white border border-brand-400/30 shadow-sm shadow-brand-500/20 hover:bg-brand-400 active:bg-brand-600'
      : 'bg-brand-600 text-white border border-brand-600 shadow-sm shadow-brand-500/20 hover:bg-brand-700 active:bg-brand-800'
  }
  return props.isDark
    ? 'bg-d3/80 text-wt-dim border border-d4/80 shadow-inner shadow-black/10 cursor-not-allowed'
    : 'bg-l3/80 text-lt-aux border border-bdrF shadow-inner shadow-white/70 cursor-not-allowed'
})

const stopButtonClass = computed(() =>
  props.isDark
    ? 'bg-red-500/90 text-white border border-red-400/30 shadow-sm shadow-red-500/20 hover:bg-red-500 active:bg-red-600'
    : 'bg-red-500 text-white border border-red-500 shadow-sm shadow-red-500/20 hover:bg-red-600 active:bg-red-700',
)
function formatTokenCount(n) {
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M'
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K'
  return String(n)
}

function skillDescription(skill) {
  return skill?.desc || skill?.description || skill?.category || ''
}



// ─── Voice input ───
const voiceTitle = computed(() => {
  if (voiceStatus.value === 'preparing') return t('workchat.input.voicePreparing')
  if (voiceStatus.value === 'recording') return t('workchat.input.voiceFinish')
  if (voiceStatus.value === 'transcribing') return t('workchat.input.voiceRecognizing')
  const model = voiceSelectedModel.value
  return model
    ? t('workchat.input.voiceTitle', { mode: speechInputModeLabel(model.providerId, model.modelId, model.streaming), model: model.modelName || model.modelId })
    : t('workchat.input.voiceNeedModel')
})
const voiceButtonClass = computed(() => voiceBusy.value || showVoiceModelDropdown.value
  ? (props.isDark ? 'text-brand-400 bg-brand-400/10' : 'text-brand-500 bg-brand-50')
  : (props.isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'))
const voiceProjectedLength = computed(() => {
  const text = voicePartialText.value || ''
  const { replacedLength, before, after } = voiceInsertionContext.value
  const prefix = /[a-z0-9]$/i.test(before) && /^[a-z0-9]/i.test(text) ? 1 : 0
  const suffix = /[a-z0-9]$/i.test(text) && /^[a-z0-9]/i.test(after) ? 1 : 0
  return charCount.value - replacedLength + text.length + prefix + suffix
})
watch(voiceStatus, (status, previous) => {
  if (status === 'idle' || previous === 'idle') voiceDraftExpanded.value = false
})

function captureVoiceSelection() {
  if (voiceBusy.value) return
  voiceInsertionRange = tokenEditorRef.value?.captureSelection?.() || null
  const editor = tokenEditorRef.value?.getElement?.()
  if (!editor) return
  if (voiceInsertionRange && (!editor.contains(voiceInsertionRange.startContainer) || !editor.contains(voiceInsertionRange.endContainer))) voiceInsertionRange = null
  const range = voiceInsertionRange?.cloneRange() || document.createRange()
  if (!voiceInsertionRange) { range.selectNodeContents(editor); range.collapse(false) }
  const before = document.createRange()
  before.selectNodeContents(editor)
  before.setEnd(range.startContainer, range.startOffset)
  const after = document.createRange()
  after.selectNodeContents(editor)
  after.setStart(range.endContainer, range.endOffset)
  voiceInsertionContext.value = { replacedLength: range.toString().length, before: before.toString().slice(-1), after: after.toString().slice(0, 1) }
}

async function insertVoiceText(text, version = voiceActionVersion) {
  if (!text) return
  await nextTick()
  if (version !== voiceActionVersion) return
  tokenEditorRef.value?.insertTextAtSelection?.(text, voiceInsertionRange)
  voiceInsertionRange = null
  if (voiceNoticeMsg.value) msg.warning(voiceNoticeMsg.value)
  if (charCount.value > MAX_INPUT_LENGTH) msg.warning(t('workchat.input.voiceTextLimit'))
}

async function handleVoiceClick() {
  if (voiceStatus.value === 'recording') { await finishVoiceInput(); return }
  if (voiceBusy.value) return
  ++voiceActionVersion
  if (!voiceInsertionRange) captureVoiceSelection()
  showVoiceModelDropdown.value = false
  activePopover.value = null
  showThinkingDropdown.value = false
  tokenEditorRef.value?.closeMenu?.()
  await voiceStart()
}

async function finishVoiceInput() { const version = voiceActionVersion; await insertVoiceText(await voiceStop(), version) }
async function retryVoiceInput() { const version = voiceActionVersion; await insertVoiceText(await voiceRetry(), version) }
async function keepVoiceText() { await insertVoiceText(voiceTakePartial()) }
function cancelVoiceInput() {
  ++voiceActionVersion
  voiceCancel()
  voiceInsertionRange = null
  nextTick(() => tokenEditorRef.value?.focus?.())
}
function onVoiceKeydown(event) {
  if (event.key === 'Escape' && !event.isComposing && voiceStatus.value !== 'idle') {
    event.preventDefault()
    cancelVoiceInput()
  }
}
document.addEventListener('keydown', onVoiceKeydown)
onBeforeUnmount(() => document.removeEventListener('keydown', onVoiceKeydown))
watch([() => props.conversationKey, () => settingsStore.workDirRoot, () => props.selectedAgent?.id], () => {
  ++voiceActionVersion
  voiceCancel()
  voiceInsertionRange = null
  showVoiceModelDropdown.value = false
}, { flush: 'sync' })

function toggleVoiceModelDropdown() {
  if (voiceBusy.value) return
  if (showVoiceModelDropdown.value) { showVoiceModelDropdown.value = false; return }
  activePopover.value = null
  showThinkingDropdown.value = false
  showVoiceModelDropdown.value = true
}

function toggleThinkingDropdown() {
  if (showThinkingDropdown.value) {
    showThinkingDropdown.value = false
    return
  }
  activePopover.value = null
  showVoiceModelDropdown.value = false
  showThinkingDropdown.value = true
  thinkingDropdownPos.value = calcPopoverPos(thinkingBtnRef.value)
}

function selectThinkingIntensity(key) {
 settingsStore.savePreference('chatThinkingIntensity', key)
 showThinkingDropdown.value = false
}

function selectVoiceModel(ref) {
  voiceSelectModel(ref)
  closeVoiceModelDropdown()
}

function closeVoiceModelDropdown() {
  showVoiceModelDropdown.value = false
  nextTick(() => voiceModelToggleRef.value?.focus())
}

function goToSpeechSettings() {
  showVoiceModelDropdown.value = false
  router.push('/settings/speech-models')
}

function calcPopoverPos(btnRef) {
  if (!btnRef) return { left: 0, bottom: 0, arrowLeft: 18 }
  const rect = btnRef.getBoundingClientRect()
  // Use viewport coordinates for fixed positioning
  return {
    left: rect.left,
    bottom: window.innerHeight - rect.top + 4,
    arrowLeft: Math.max(14, Math.min(rect.width / 2, 266)),
  }
}

function togglePopover(name) {
  if (activePopover.value === name) {
    activePopover.value = null
    return
  }
  activePopover.value = name
  showVoiceModelDropdown.value = false
  showThinkingDropdown.value = false
  const btnRef = name === 'attach'
    ? attachBtnRef.value
    : name === 'agent'
      ? agentBtnRef.value
      : name === 'wiki'
        ? wikiBtnRef.value
        : ctxBtnRef.value
  popoverPos.value = calcPopoverPos(btnRef)
}

function closePopover() {
  activePopover.value = null
}

function openTextEditMenu(payload) {
  if (voiceBusy.value) return
  const event = payload?.event || payload
  const element = payload?.element || tokenEditorRef.value?.getElement?.()
  textEditMenuRef.value?.open(event, element)
}

function handleAddCtx(item) {
  emit('add-ctx', item)
  activePopover.value = null
}

function handleSend() {
  const content = (inputText.value || '').trim()
  const resolvedContent = (resolvedInputText.value || '').trim()
  if (!content || props.isStreaming || voiceBusy.value || charCount.value > MAX_INPUT_LENGTH) return
  // Require an agent selection before sending — guide the user instead of silently sending without one
  if (!props.selectedAgent) {
    msg.warning(t('workchat.input.selectAgentFirst'), { title: t('workchat.input.noAgent'), duration: 3500 })
    togglePopover('agent')
    return
  }
  voiceCancel()
  const documentSnapshot = normalizeInputDocument(inputDocument.value)
  const hasTokens = isStructuredInputDocument(documentSnapshot)
 inputDocument.value = []
 emit('send', { content, inputDocument: hasTokens ? documentSnapshot : [], resolvedContent: hasTokens ? resolvedContent : content, thinkingIntensity: thinkingIntensity.value })
}

watch(() => props.selectedAgent?.id, () => tokenEditorRef.value?.closeMenu?.())

watch(() => props.commandInsertRequest?.id, () => {
  const request = props.commandInsertRequest
  if (!request?.text) return
  voiceCancel()
  if (request.type === 'skill') tokenEditorRef.value?.insertSkill?.({ id: request.skillId, label: request.text, insertText: request.text })
  else tokenEditorRef.value?.insertText?.(request.text)
})

watch(() => settingsStore.workDirRoot, () => quickInputsStore.load().catch(() => {}))

onMounted(() => {
  quickInputsStore.ensureLoaded().catch(() => {})
  mediaStore.loadSpeechSettings().catch(() => {})
})

// Clipboard files/images become local attachment context items; plain text paste keeps default behavior.
async function handlePaste(e) {
  const files = collectFilesFromDataTransfer(e.clipboardData)
  if (!files.length || !files.some(canCreateAttachmentFromFile)) return

  e.preventDefault()
  const items = await createAttachmentContextItems(files)
  for (const item of items) emit('add-ctx', item)
}

// Click outside to close popover
function onDocClick(e) {
  if (!activePopover.value && !showVoiceModelDropdown.value && !showThinkingDropdown.value) return
  const popoverEl = document.getElementById('chat-popover-content')
  const voiceModelEl = document.getElementById('voice-model-dropdown')
  const thinkingEl = document.getElementById('thinking-dropdown')
  const attachBtn = attachBtnRef.value
  const agentBtn = agentBtnRef.value
  const wikiBtn = wikiBtnRef.value
  const ctxBtn = ctxBtnRef.value
  if (popoverEl && popoverEl.contains(e.target)) return
  if (voiceModelEl && voiceModelEl.contains(e.target)) return
  if (thinkingEl && thinkingEl.contains(e.target)) return
  if (attachBtn && attachBtn.contains(e.target)) return
  if (agentBtn && agentBtn.contains(e.target)) return
  if (wikiBtn && wikiBtn.contains(e.target)) return
  if (ctxBtn && ctxBtn.contains(e.target)) return
  const voiceBtn = voiceBtnRef.value
  if (voiceBtn && voiceBtn.contains(e.target)) return
  const thinkingBtn = thinkingBtnRef.value
  if (thinkingBtn && thinkingBtn.contains(e.target)) return
  activePopover.value = null
  showVoiceModelDropdown.value = false
  showThinkingDropdown.value = false
}
document.addEventListener('click', onDocClick, true)
onBeforeUnmount(() => document.removeEventListener('click', onDocClick, true))
</script>

<template>
  <div class="shrink-0 pb-4 pt-2 w-full px-3 sm:px-6" style="max-width: 960px; margin-left: auto; margin-right: auto;">
    <ChatContextPills
      :is-dark="isDark"
      :ctx-items="ctxItems"
      @remove-ctx="emit('remove-ctx', $event)"
      @clear-ctx="emit('clear-ctx')" />

    <!-- ═══ Input box ═══ -->
    <div
      class="chat-input-box relative rounded-xl transition-all"
      :class="[
        { 'chat-input-box--en': locale === 'en' },
        { 'chat-input-box-voice': voiceStatus !== 'idle' },
        isDark
          ? 'bg-d1 border border-d4 focus-within:border-brand-400/30 focus-within:shadow-lg focus-within:shadow-brand-400/8'
          : 'bg-l1 border border-bdrF focus-within:border-brand-400/40 focus-within:shadow-lg focus-within:shadow-brand-400/12'
      ]">
      <!-- Token editor keeps the visible @/ labels separate from resolved message text. -->
      <div v-show="voiceStatus === 'idle' || !!inputText" class="chat-input-draft relative px-3 sm:px-4 pt-2 pb-1" @contextmenu.prevent.stop="openTextEditMenu">
        <button v-if="voiceStatus !== 'idle'" type="button" class="voice-draft-toggle" :aria-expanded="voiceDraftExpanded" :aria-controls="voiceDraftId" @click="voiceDraftExpanded = !voiceDraftExpanded">
          <span>{{ $t('workchat.input.draftKept') }}<span class="voice-draft-count">{{ charCount }} {{ $t('workchat.input.characters') }}</span></span>
          <span>{{ $t(voiceDraftExpanded ? 'workchat.input.collapseDraft' : 'workchat.input.viewDraft') }}<i :class="voiceDraftExpanded ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'" aria-hidden="true" /></span>
        </button>
        <ChatTokenEditor
          ref="tokenEditorRef"
          :id="voiceDraftId"
          v-show="voiceStatus === 'idle' || voiceDraftExpanded"
          v-model="inputDocument"
          class="chat-input-token-editor"
          :is-dark="isDark"
          :read-only="voiceStatus !== 'idle'"
          :slash-items="slashCommandItems"
          :quick-items="quickInputsStore.enabledItems"
          :quick-enabled="settingsStore.quickInputEnabled"
          :placeholder="selectedAgent ? $t('workchat.input.askSelectedAgent', { name: selectedAgent.name }) : $t('workchat.input.placeholder')"
          :menu-direction="'up'"
          @submit="handleSend"
          @paste="handlePaste"
          @contextmenu="openTextEditMenu" />

        <div v-if="voiceStatus === 'idle'" class="chat-input-count" :class="{ 'chat-input-count-over': charCount > MAX_INPUT_LENGTH }">
          <span v-if="charCount > MAX_INPUT_LENGTH">{{ $t('workchat.input.overLimit', { count: charCount - MAX_INPUT_LENGTH }) }}</span>
          <span class="chat-input-count-value">{{ charCount }} / {{ MAX_INPUT_LENGTH }} {{ $t('workchat.input.characters') }}</span>
        </div>

      </div>

      <ChatVoiceInput
        v-if="voiceStatus !== 'idle'"
        :status="voiceStatus"
        :error="voiceErrorMsg"
        :text="voicePartialText"
        :duration="voiceFormatDuration()"
        :level="voiceAudioLevel"
        :realtime="voiceIsRealtime"
        :streaming="voiceIsStreaming"
        :model-name="voiceSelectedModel?.modelName || voiceSelectedModel?.modelId"
        :can-retry="voiceCanRetry"
        :can-record="!!voiceSelectedModel"
        :projected-length="voiceProjectedLength"
        :max-length="MAX_INPUT_LENGTH"
        @cancel="cancelVoiceInput"
        @finish="finishVoiceInput"
        @retry="retryVoiceInput"
        @restart="handleVoiceClick"
        @keep="keepVoiceText"
        @settings="goToSpeechSettings" />

      <!-- Toolbar 工具按钮栏-->
      <div v-show="voiceStatus === 'idle'" class="chat-toolbar flex items-center gap-1 sm:gap-1 px-2 sm:px-3 pb-2 min-w-0">
        <div :inert="voiceBusy" class="chat-toolbar-left flex items-center gap-1 sm:gap-1 min-w-0 flex-1 overflow-hidden">
          <!-- Attach button -->
          <button
            ref="attachBtnRef"
            v-if="showAttach"
            @click="togglePopover('attach')"
            :title="$t('workchat.input.attachment')"
            class="toolbar-btn toolbar-btn-secondary h-8 px-2 sm:px-2.5 rounded-lg flex items-center gap-1 text-[0.8125rem] transition-colors shrink-0"
            :class="
              activePopover === 'attach'
                ? isDark
                  ? 'text-brand-400 bg-brand-400/10'
                  : 'text-brand-500 bg-brand-50'
                : isDark
                  ? 'text-wt-sub hover:text-wt-main hover:bg-white/5'
                  : 'text-lt-sub hover:text-lt-main hover:bg-l4'
            ">
            <i class="ri-attachment-line text-[12px]" />
            <span class="toolbar-label toolbar-label-optional">{{ $t('workchat.input.attachment') }}</span>
          </button>

          <!-- Agent button -->
          <button
            ref="agentBtnRef"
            @click="togglePopover('agent')"
            :title="selectedAgent ? selectedAgent.name : 'Agent'"
            class="toolbar-btn toolbar-btn-agent h-8 px-2 sm:px-2.5 rounded-lg flex items-center gap-1 text-[0.8125rem] transition-colors min-w-0"
            :class="
              selectedAgent || activePopover === 'agent'
                ? isDark
                  ? 'text-agent-400 bg-agent-400/10'
                  : 'text-agent-500 bg-agent-50'
                : isDark
                  ? 'text-wt-sub hover:text-wt-main hover:bg-white/5'
                  : 'text-lt-sub hover:text-lt-main hover:bg-l4'
            ">
            <i :class="selectedAgent ? 'ri-sparkling-2-line' : 'ri-at-line'" class="text-[12px]" />
            <span class="toolbar-label toolbar-label-primary toolbar-label-agent truncate">{{ selectedAgent ? selectedAgent.name : 'Agent' }}</span>
          </button>
          <!-- Thinking 强度 -->
          <div ref="thinkingBtnRef" class="flex items-center gap-0.5 shrink-0">
            <button
              @click="toggleThinkingDropdown"
              :title="$t('workchat.input.thinking.tooltip', { level: thinkingLabel })"
              class="toolbar-btn toolbar-btn-secondary h-8 px-2 sm:px-2.5 rounded-lg flex items-center gap-1 text-[0.8125rem] transition-colors"
              :class="
                showThinkingDropdown || thinkingIntensity !== 'auto'
                  ? isDark
                    ? 'text-brand-400 bg-brand-400/10'
                    : 'text-brand-500 bg-brand-50'
                  : isDark
                    ? 'text-wt-sub hover:text-wt-main hover:bg-white/5'
                    : 'text-lt-sub hover:text-lt-main hover:bg-l4'
              ">
              <i class="ri-brain-line text-[12px]" />
              <span class="toolbar-label toolbar-label-optional">{{ thinkingLabel }}</span>
            </button>
          </div>
          <!-- Wiki context button -->
          <button
            ref="wikiBtnRef"
            v-if="showWiki"
            @click="togglePopover('wiki')"
            :title="selectedWikiNames.length ? selectedWikiNames.join('、') : $t('workchat.input.wiki')"
            class="toolbar-btn toolbar-btn-wiki h-8 px-2 sm:px-2.5 rounded-lg flex items-center gap-1 text-[0.8125rem] transition-colors min-w-0"
            :class="
              selectedWikiCount || activePopover === 'wiki'
                ? isDark
                  ? 'text-indigo-300 bg-indigo-400/10'
                  : 'text-indigo-600 bg-indigo-50'
                : isDark
                  ? 'text-wt-sub hover:text-wt-main hover:bg-white/5'
                  : 'text-lt-sub hover:text-lt-main hover:bg-l4'
            ">
            <i class="ri-book-2-line text-[12px]" />
            <span class="toolbar-label toolbar-label-primary toolbar-label-wiki truncate">{{ wikiButtonLabel }}</span>
          </button>

          <!-- Context settings button -->
          <button
            ref="ctxBtnRef"
            v-if="showContext"
            @click="togglePopover('ctx')"
            :title="$t(isCompressing ? 'workchat.input.compressing' : 'workchat.input.context')"
            class="toolbar-btn toolbar-btn-secondary h-8 px-2 sm:px-2.5 rounded-lg flex items-center gap-1 text-[0.8125rem] transition-colors shrink-0"
            :class="
              activePopover === 'ctx' || isCompressing
                ? isDark
                  ? 'text-wt-sub bg-white/6'
                  : 'text-lt-sub bg-l3'
                : isDark
                  ? 'text-wt-sub hover:text-wt-main hover:bg-white/5'
                  : 'text-lt-sub hover:text-lt-main hover:bg-l4'
            ">
            <i v-if="isCompressing" class="ri-loader-4-line text-[12px]" style="animation: spin 1s linear infinite" />
            <i v-else class="ri-text-wrap text-[12px]" />
           <span class="toolbar-label toolbar-label-optional">{{ $t(isCompressing ? 'workchat.input.compressing' : 'workchat.input.context') }}</span>
         </button>



          <!-- Voice input -->
          <div v-if="showVoice && voiceStatus === 'idle'" ref="voiceBtnRef" class="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              @pointerdown.prevent="captureVoiceSelection"
              @click="handleVoiceClick"
              :title="voiceTitle"
              :aria-label="voiceTitle"
              :aria-pressed="voiceStatus === 'recording'"
              :disabled="voiceStatus === 'preparing' || voiceStatus === 'transcribing'"
              class="voice-mic-btn toolbar-btn toolbar-btn-secondary h-8 px-2 sm:px-2.5 rounded-lg flex items-center gap-1 text-[0.8125rem] transition-colors"
              :class="voiceButtonClass">
              <i :class="voiceStatus === 'recording' ? 'ri-stop-circle-line' : 'ri-mic-line'" class="text-[12px]" aria-hidden="true" />
              <span class="toolbar-label toolbar-label-optional">{{ voiceStatus === 'recording' ? $t('workchat.extras.input.voiceFinish') : $t('workchat.input.voice') }}</span>
            </button>
            <button
              v-if="!voiceBusy"
              ref="voiceModelToggleRef"
              type="button"
              @click.stop="toggleVoiceModelDropdown"
              :aria-label="$t('workchat.input.voiceModel')"
              aria-haspopup="listbox"
              :aria-expanded="showVoiceModelDropdown"
              aria-controls="voice-model-dropdown"
              class="h-8 w-5 rounded-lg flex items-center justify-center transition-colors"
              :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'">
              <i :class="showVoiceModelDropdown ? 'ri-arrow-down-s-line' : 'ri-arrow-up-s-line'" class="text-[12px]" />
            </button>
          </div>

          <!-- Clear messages button -->
          <button
            v-if="hasMessages && !isStreaming && !voiceBusy"
            @click="emit('clear-messages')"
            :title="$t('workchat.input.clearHistory')"
            class="toolbar-btn toolbar-btn-secondary text-red h-8 px-2 sm:px-2.5 rounded-lg flex items-center gap-1 text-[0.8125rem] transition-colors shrink-0"
            :class="
              isDark
                ? 'text-wt-aux hover:text-red-400 hover:bg-red-400/8'
                : 'text-lt-aux hover:text-red-500 hover:bg-red-50'
            ">
            <i class="ri-delete-bin-7-line text-[12px]" />
            <span class="toolbar-label toolbar-label-optional">{{ $t('workchat.input.clear') }}</span>
          </button>

          <!-- Token counter -->
          <div
            v-if="showTokenCounter && totalTokens > 0"
            class="chat-token-counter flex items-center gap-1.2 text-[12.5px] tabular-nums shrink-0"
            :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
            <i class="ri-coin-line text-[12.5px]" />
            <span :class="isDark ? 'text-brand-400' : 'text-brand-500'">{{ formatTokenCount(totalInputTokens) }}↓</span>
            <span :class="isDark ? 'text-output-400' : 'text-output-500'">
              {{ formatTokenCount(totalOutputTokens) }}↑
            </span>
            <span v-if="showLatency && lastLatencyMs" class="chat-token-extra flex items-center gap-0.5">
              <i class="ri-timer-line text-[12.5px]" />
              {{ lastLatencyMs < 1000 ? lastLatencyMs + 'ms' : (lastLatencyMs / 1000).toFixed(1) + 's' }}
            </span>
            <span v-if="lastCost > 0" class="chat-token-extra flex items-center gap-0.5">
              <i class="ri-money-dollar-circle-line text-[12.5px]" />
              {{ lastCost < 0.01 ? '$' + lastCost.toFixed(4) : '$' + lastCost.toFixed(2) }}
            </span>
          </div>
        </div>

        <!-- Send / Stop -->
        <button
          v-if="isStreaming"
          @click="emit('cancel')"
          class="chat-send-btn h-8 px-3.5 rounded-md flex items-center gap-1 text-sm font-medium transition-colors shrink-0"
          :class="stopButtonClass">
          <i class="ri-stop-circle-line text-[14px]" />
          <span class="send-label">{{ $t('workchat.input.stop') }}</span>
        </button>
        <button
          v-else
          @click="handleSend"
          :disabled="!canSend"
          class="chat-send-btn h-8 px-3.5 rounded-md flex items-center gap-1 text-sm font-500 transition-colors shrink-0"
          :class="sendButtonClass">
          <i class="ri-send-plane-line text-[14px]" />
          <span class="send-label">{{ $t('workchat.input.send') }}</span>
        </button>
      </div>
    </div>
  </div>

  <TextEditContextMenu ref="textEditMenuRef" :is-dark="isDark" />

  <ChatPopoverLayer
    :is-dark="isDark"
    :active-popover="activePopover"
    :popover-pos="popoverPos"
    :ctx-items="ctxItems"
    :all-agents="allAgents"
    :selected-agent="selectedAgent"
    :available-wikis="availableWikis"
    :selected-wiki-ids="selectedWikiIds"
    :context-length="contextLength"
    :is-compressing="isCompressing"
    :is-streaming="isStreaming"
    @add-ctx="handleAddCtx"
    @select-agent="emit('select-agent', $event)"
    @close="closePopover"
    @toggle-wiki="emit('toggle-wiki', $event)"
    @clear-wiki="emit('clear-wiki')"
    @update-context-length="emit('update-context-length', $event)"
    @compress-context="emit('compress-context')" />
  <!-- Voice model dropdown -->
  <ChatVoiceModelMenu v-if="showVoiceModelDropdown && !voiceBusy" :anchor="voiceBtnRef" :models="voiceAvailableModels" :selected-ref="voiceSelectedModelRef" @select="selectVoiceModel" @close="closeVoiceModelDropdown" @dismiss="showVoiceModelDropdown = false" @settings="goToSpeechSettings" />
  <!-- Thinking intensity dropdown -->
  <Teleport to="body">
    <div
      v-if="showThinkingDropdown"
      id="thinking-dropdown"
      class="fixed z-[9999] rounded-xl shadow-2xl"
      :class="isDark ? 'shadow-black/50' : 'shadow-black/20'"
      :style="{ left: thinkingDropdownPos.left + 'px', bottom: thinkingDropdownPos.bottom + 'px', width: '240px' }">
      <span
        class="pointer-events-none absolute -bottom-[5px] h-2.5 w-2.5 rotate-45"
        :class="isDark ? 'bg-d2 border-r border-b border-d4' : 'bg-l2 border-r border-b border-bdrF'"
        :style="{ left: thinkingDropdownPos.arrowLeft + 'px' }" />
      <div
        class="rounded-lg overflow-hidden"
        :class="isDark ? 'bg-d2 border border-d4' : 'bg-l2 border border-bdrF'">
        <div
          class="px-3 py-2.5 flex items-center justify-between"
          :class="isDark ? 'border-b border-d4' : 'border-b border-bdrL'">
          <div class="flex items-center gap-1">
            <i class="ri-brain-line text-[14px]" :class="isDark ? 'text-brand-400' : 'text-brand-500'" />
            <span class="text-[12px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ $t('workchat.input.thinking.title') }}</span>
          </div>
          <button
            @click="showThinkingDropdown = false"
            class="h-5 w-5 rounded flex items-center justify-center transition-colors"
            :class="isDark ? 'text-wt-dim hover:text-wt-sub hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'">
            <i class="ri-close-line text-[16px]" />
          </button>
       </div>
       <div class="p-1.5 max-h-[340px] overflow-y-auto">
         <button
           v-for="opt in thinkingIntensityOptions"
           :key="opt.key"
           @click="selectThinkingIntensity(opt.key)"
           class="w-full px-2.5 py-2 rounded-lg flex items-center gap-2.5 transition-all text-left"
           :class="
             thinkingIntensity === opt.key
               ? isDark ? 'bg-brand-400/10' : 'bg-brand-50'
               : isDark ? 'hover:bg-white/5' : 'hover:bg-l4'
           ">
           <i
             :class="[opt.icon, 'text-[15px] shrink-0',
               thinkingIntensity === opt.key
                 ? isDark ? 'text-brand-400' : 'text-brand-500'
                 : isDark ? 'text-wt-dim' : 'text-lt-aux'
             ]" />
           <div class="flex-1 min-w-0">
             <span class="text-[12px] font-medium"
               :class="thinkingIntensity === opt.key ? (isDark ? 'text-brand-400' : 'text-brand-500') : (isDark ? 'text-wt-sub' : 'text-lt-sub')">{{ opt.label }}</span>
             <span class="text-[10px] block mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ opt.desc }}</span>
           </div>
           <i v-if="thinkingIntensity === opt.key" class="ri-check-line text-[14px] shrink-0" :class="isDark ? 'text-brand-400' : 'text-brand-500'" />
           <i v-else-if="opt.group === 'intensity'" class="ri-arrow-right-s-line text-[12px] shrink-0 opacity-30" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
         </button>
       </div>
     </div>
   </div>
 </Teleport>
</template>

<style scoped>
.chat-input-box {
  container-type: inline-size;
}
.chat-input-box-voice { display: flex; flex-direction: column; max-height: calc(100dvh - 100px); z-index: 40; background: var(--ui-bg-2); border-color: var(--ui-border-panel); }
.chat-input-box-voice:focus-within { border-color: var(--ui-border-panel); box-shadow: var(--ui-shadow-panel); }
.chat-input-box-voice .chat-input-draft { display: flex; flex-direction: column; flex: 0 2 auto; min-height: 40px; margin: 0 16px; padding: 0; overflow: hidden; border-bottom: 1px solid var(--ui-border-card); }
.voice-draft-toggle { display: flex; align-items: center; justify-content: space-between; flex: none; gap: 12px; width: 100%; min-height: 40px; padding: 8px 0; background: transparent; color: var(--ui-text-sub); font: inherit; font-size: 12px; text-align: left; }
.voice-draft-toggle > span { display: inline-flex; align-items: center; gap: 8px; }
.voice-draft-toggle > span:first-child { min-width: 0; flex-wrap: wrap; gap: 0 8px; }
.voice-draft-toggle > span:last-child { flex: none; color: var(--ui-accent-text); }
.voice-draft-count { font-variant-numeric: tabular-nums; }
.voice-draft-toggle:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: -2px; }
.chat-input-box-voice .chat-input-token-editor { display: flex; flex-direction: column; min-height: 0; }
.chat-input-box-voice .chat-input-token-editor :deep(.chat-token-editor-surface) { min-height: 0; max-height: min(96px, 16dvh); padding-bottom: 8px; color: var(--ui-text-sub); font-size: 12px; line-height: 1.7; }
.chat-input-count { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 12px; min-height: 24px; padding-top: 4px; color: var(--ui-text-sub); font-size: 12px; line-height: 1.6; }
.chat-input-count-value { margin-left: auto; font-variant-numeric: tabular-nums; white-space: nowrap; }
.chat-input-count-over { color: var(--ui-text-main); font-weight: 500; }

.chat-input-token-editor :deep(.chat-token-editor-surface) {
  min-height: 64px;
  max-height: min(200px, 32dvh);
  overflow-y: auto;
  padding-bottom: 0;
  overscroll-behavior: contain;
}

.chat-toolbar-left {
  flex-basis: 0;
}

.chat-toolbar {
  gap: 6px;
}

.chat-toolbar-left {
  gap: 6px;
}

.chat-send-btn {
  flex: 0 0 auto;
}

/* 工具栏按钮图标对齐修正 */
.toolbar-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.toolbar-label {
  min-width: 0;
  white-space: nowrap;
}

.chat-input-box--en .toolbar-btn-agent,
.chat-input-box--en .toolbar-btn-wiki { min-width: 0; }
.chat-input-box--en .toolbar-label-optional { max-width: 96px; overflow: hidden; text-overflow: ellipsis; }

.toolbar-label-primary {
  display: inline-block;
}

.toolbar-btn-secondary {
  flex: 0 0 auto;
}

.toolbar-btn-agent,
.toolbar-btn-wiki {
  flex-shrink: 1;
  min-width: 0;
  overflow: hidden;
}

.toolbar-btn-agent {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 216px;
}

.toolbar-btn-wiki {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 196px;
}

.toolbar-label-agent {
  max-width: 180px;
}

.toolbar-label-wiki {
  max-width: 160px;
}

.chat-token-counter {
  min-width: 0;
}

.toolbar-btn i {
  flex-shrink: 0;
  transform: translateY(0.5px);
}

/* 个别图标视觉重心偏上，额外下移 */
.toolbar-btn .ri-attachment-line,
.toolbar-btn .ri-at-line,
.toolbar-btn .ri-text-wrap,
.toolbar-btn .ri-delete-bin-7-line {
  transform: translateY(1px);
}

@container (max-width: 760px) {
  .toolbar-btn {
    padding-left: 6px;
    padding-right: 6px;
  }

  .toolbar-btn-agent {
    flex-basis: auto;
    max-width: 176px;
  }

  .toolbar-btn-wiki {
    flex-basis: auto;
    max-width: 160px;
  }

  .chat-token-extra {
    display: none !important;
  }
}

@container (max-width: 600px) {
  .chat-token-counter {
    display: none !important;
  }

  .toolbar-btn-agent {
    flex-basis: auto;
    max-width: 160px;
  }

  .toolbar-btn-wiki {
    flex-basis: auto;
    max-width: 148px;
  }
}

@container (max-width: 560px) {
  .chat-toolbar,
  .chat-toolbar-left {
    gap: 4px;
  }

  .toolbar-btn {
    padding-left: 6px;
    padding-right: 6px;
  }

  .toolbar-btn-agent {
    flex-basis: auto;
    min-width: 0;
    max-width: 136px;
  }

  .toolbar-btn-wiki {
    flex-basis: auto;
    min-width: 0;
    max-width: 128px;
  }

  .toolbar-label-agent {
    max-width: 100px;
  }

  .toolbar-label-wiki {
    max-width: 92px;
  }
}

@container (max-width: 480px) {
  .toolbar-label-optional {
    display: none !important;
  }

  .toolbar-btn-secondary {
    width: 28px;
    min-width: 28px;
    padding-left: 0 !important;
    padding-right: 0 !important;
    justify-content: center;
  }

  .toolbar-btn-agent {
    flex-basis: auto;
    min-width: 0;
    max-width: 120px;
  }

  .toolbar-btn-wiki {
    flex-basis: auto;
    min-width: 0;
    max-width: 108px;
  }

  .toolbar-label-agent {
    max-width: 84px;
  }

  .toolbar-label-wiki {
    max-width: 72px;
  }
}

@container (max-width: 400px) {
  .toolbar-btn-agent {
    flex-basis: auto;
    min-width: 0;
    max-width: 96px;
  }

  .toolbar-btn-wiki {
    flex-basis: auto;
    min-width: 0;
    max-width: 88px;
  }

  .toolbar-label-agent {
    max-width: 62px;
  }

  .toolbar-label-wiki {
    max-width: 54px;
  }
}

@container (max-width: 340px) {
  .toolbar-label-wiki {
    display: none !important;
  }

  .toolbar-btn-wiki {
    flex: 0 0 28px;
    width: 28px;
    min-width: 28px;
    max-width: 28px;
    padding-left: 0 !important;
    padding-right: 0 !important;
    justify-content: center;
  }
}

@container (max-width: 360px) {
  .chat-send-btn {
    width: 32px;
    padding-left: 0 !important;
    padding-right: 0 !important;
    justify-content: center;
  }

  .send-label {
    display: none !important;
  }
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.voice-mic-btn:disabled { cursor: wait; opacity: 0.65; }
.voice-mic-btn:focus-visible, button[aria-controls="voice-model-dropdown"]:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }
</style>
