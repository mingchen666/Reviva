<script setup>
import md from '@/utils/markdown'
import { normalizeFilePath, toFileUrl } from '@/utils/fileUrl'
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { buildHtmlPreviewContent } from './htmlPreview'
import MediaStatusBadge from '@/components/media/MediaStatusBadge.vue'

const HtmlPreviewModal = defineAsyncComponent(() => import('./HtmlPreviewModal.vue'))

const props = defineProps({ previewFile: Object, isDark: Boolean })

const emit = defineEmits(['preview-file', 'close', 'open-media'])

const normalizedPath = computed(() => normalizeFilePath(props.previewFile?.path))
const fileName = computed(() => {
  const rawName = props.previewFile?.name || normalizedPath.value.split(/[\\/]/).pop() || ''
  return normalizeFilePath(rawName)
})
const ext = computed(() => (fileName.value || normalizedPath.value).split('.').pop().toLowerCase())
const fileUrl = computed(() => toFileUrl(normalizedPath.value))

const renderedContent = computed(() => {
  const raw = props.previewFile?.content
  if (typeof raw !== 'string' || !raw) return ''
  if (['md', 'markdown'].includes(ext.value)) return md.render(raw)
  return ''
})

const isImage = computed(() => ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico'].includes(ext.value))
const isAudio = computed(() => ['mp3', 'm4a', 'wav', 'ogg', 'opus', 'flac', 'aac'].includes(ext.value))
const isVideo = computed(() => ['mp4', 'webm', 'avi', 'mov', 'mkv', 'm4v'].includes(ext.value))
const isMedia = computed(() => isAudio.value || isVideo.value)
const isHtml = computed(() => ['html', 'htm'].includes(ext.value))
const hasContent = computed(() => typeof props.previewFile?.content === 'string')
const hasError = computed(() => !!props.previewFile?.error)
const isLoading = computed(() => normalizedPath.value && !hasContent.value && !hasError.value && !isImage.value && !isAudio.value && !isVideo.value)
const isText = computed(() => hasContent.value && !isImage.value && !isAudio.value && !isVideo.value && !isHtml.value)
const hasFile = computed(() => !!normalizedPath.value)
const showHtmlPreviewModal = ref(false)
const htmlPreviewModalMounted = ref(false)

const htmlPreviewContent = computed(() => {
  const raw = props.previewFile?.content
  return isHtml.value ? buildHtmlPreviewContent(raw, normalizedPath.value) : ''
})

watch(normalizedPath, () => {
  showHtmlPreviewModal.value = false
})

function openExternally() {
  if (normalizedPath.value && window.electronAPI?.openPath) window.electronAPI.openPath(normalizedPath.value)
}

function showInFolder() {
  if (normalizedPath.value && window.electronAPI?.showItemInFolder) window.electronAPI.showItemInFolder(normalizedPath.value)
}

function copyPath() {
  if (normalizedPath.value) {
    navigator.clipboard.writeText(normalizedPath.value)
  }
}

function openHtmlPreview() {
  if (!isHtml.value || !hasContent.value) return
  htmlPreviewModalMounted.value = true
  showHtmlPreviewModal.value = true
}

function handleInlineHtmlFrameLoad(event) {
  try {
    const frame = event?.target
    const height = frame?.contentDocument?.body?.scrollHeight
    if (height) frame.style.height = `${height + 20}px`
  } catch {
    // Cross-origin iframe access can fail if the HTML changes document origin.
  }
}

function closePreview() {
  emit('close')
}
</script>

<template>
  <div class="flex-1 flex flex-col overflow-hidden">
    <!-- Header bar -->
    <div v-if="hasFile" class="flex items-center gap-1 px-3 py-1.5 shrink-0"
      :class="isDark ? 'border-b border-d4' : 'border-b border-bdrL'">
      <i class="ri-file-3-line text-[12px] shrink-0" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
      <span class="text-[13px] truncate min-w-0" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ fileName }}</span>
      <MediaStatusBadge v-if="isMedia && previewFile?.mediaId" :media-id="previewFile.mediaId" compact />
      <div class="ml-auto flex items-center gap-0.5 shrink-0">
        <button v-if="isMedia" @click="emit('open-media', previewFile)"
          class="h-7 px-2 rounded-md flex items-center gap-1 text-[11px] font-medium transition-colors"
          :class="isDark ? 'bg-violet-400/10 text-violet-300 hover:bg-violet-400/16' : 'bg-violet-50 text-violet-600 hover:bg-violet-100'" :title="$t('workchat.preview.openMedia')">
          <i class="ri-file-list-3-line text-[11px]" /><span>{{ $t('workchat.preview.mediaDetails') }}</span>
        </button>
        <button v-if="isHtml && hasContent" @click="openHtmlPreview"
          class="h-7 px-2.5 rounded-md flex items-center gap-1 text-[12px] font-medium transition-colors"
          :class="isDark ? 'bg-brand-400/12 text-brand-300 hover:bg-brand-400/20 hover:text-brand-200' : 'bg-brand-50 text-brand-600 hover:bg-brand-100'"
          :title="$t('workchat.preview.openPreview')">
          <i class="ri-window-line text-[12px]" />
          <span>{{ $t('workchat.preview.openPreview') }}</span>
        </button>
        <button @click="openExternally" class="h-5 w-5 rounded flex items-center justify-center transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'" :title="$t('workchat.preview.openSystem')">
          <i class="ri-external-link-line text-[11px]" />
        </button>
        <button @click="copyPath" class="h-5 w-5 rounded flex items-center justify-center transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'" :title="$t('workchat.file.copyPath')">
          <i class="ri-clipboard-line text-[11px]" />
        </button>
        <button @click="showInFolder" class="h-5 w-5 rounded flex items-center justify-center transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'" :title="$t('workchat.file.showInFolder')">
          <i class="ri-folder-open-line text-[11px]" />
        </button>
        <div class="w-px h-3 mx-0.5" :class="isDark ? 'bg-d4' : 'bg-bdrL'" />
        <button @click="closePreview" class="h-5 w-5 rounded flex items-center justify-center transition-colors"
          :class="isDark ? 'text-wt-aux hover:text-red-400 hover:bg-red-400/8' : 'text-lt-aux hover:text-red-500 hover:bg-red-50'" :title="$t('workchat.preview.close')">
          <i class="ri-close-line text-[11px]" />
        </button>
      </div>
    </div>

    <!-- Content area -->
    <div class="flex-1 overflow-y-auto thin-scroll">

      <!-- Loading state -->
      <div v-if="isLoading" class="flex items-center justify-center py-16">
        <div class="text-center">
          <i class="ri-loader-4-line text-[20px] animate-spin" :class="isDark ? 'text-brand-400' : 'text-brand-500'" />
          <p class="text-[12px] mt-2" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ $t('workchat.extras.preview.readLoading') }}</p>
        </div>
      </div>

      <!-- Error state -->
      <div v-else-if="hasError" class="p-4">
        <div class="rounded-lg p-5 text-center" :class="isDark ? 'bg-red-500/8 border border-red-500/20' : 'bg-red-50 border border-red-200'">
          <i class="ri-error-warning-line text-[24px]" :class="isDark ? 'text-red-400' : 'text-red-500'" />
          <p class="text-[13px] font-medium mt-2" :class="isDark ? 'text-red-400' : 'text-red-500'">{{ $t('workchat.preview.readFailed') }}</p>
          <p class="text-[12px] mt-1 break-all" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ previewFile.error }}</p>
          <button @click="openExternally" class="mt-3 h-8 px-3 rounded-lg text-[12px] font-medium transition-colors"
            :class="isDark ? 'bg-brand-400/12 text-brand-400 hover:bg-brand-400/20' : 'bg-brand-50 text-brand-500 hover:bg-brand-100'">
            <i class="ri-external-link-line text-[11px] mr-1" />{{ $t('workchat.preview.openSystem') }} </button>
        </div>
      </div>

      <!-- Image -->
      <div v-else-if="hasFile && isImage" class="flex items-center justify-center p-4">
        <img :src="fileUrl" class="max-w-full max-h-[500px] rounded-lg" />
      </div>

      <!-- Audio -->
      <div v-else-if="hasFile && isAudio" class="flex flex-col items-center gap-3 py-6 px-4">
        <i class="ri-music-line text-[28px]" :class="isDark ? 'text-brand-400' : 'text-brand-500'" />
        <audio controls :src="fileUrl" class="w-full" />
      </div>

      <!-- Video -->
      <div v-else-if="hasFile && isVideo" class="p-4">
        <video controls :src="fileUrl" class="w-full rounded-lg" style="max-height:400px" />
      </div>

      <!-- Markdown rendered -->
      <div v-else-if="renderedContent" class="p-4">
        <div class="markdown-content markdown-content--compact rounded-lg p-4"
          :class="isDark ? 'markdown-content--dark bg-d3' : 'markdown-content--light bg-l3'" v-html="renderedContent" />
      </div>

      <!-- HTML preview -->
      <div v-else-if="hasFile && isHtml && hasContent" class="p-4">
        <div class="rounded-lg overflow-hidden border" :class="isDark ? 'bg-white border-d4' : 'bg-white border-bdrL'">
          <iframe :srcdoc="htmlPreviewContent" sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            class="w-full border-0" style="min-height:300px;max-height:600px" @load="handleInlineHtmlFrameLoad" />
        </div>
      </div>

      <!-- Plain text / code -->
      <div v-else-if="isText" class="p-4">
        <div class="rounded-lg p-4" :class="isDark ? 'bg-d3' : 'bg-l3'">
          <pre class="text-[13px] font-mono whitespace-pre-wrap break-all leading-relaxed"
            :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ previewFile.content }}</pre>
        </div>
      </div>

      <!-- Unsupported file type (no content, non-media, non-html) -->
      <div v-else-if="hasFile && !hasContent && !isImage && !isAudio && !isVideo && !isHtml"
        class="flex items-center justify-center py-16">
        <div class="text-center">
          <i class="ri-file-unknow-line text-[28px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <p class="text-[13px] mt-2" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ $t('workchat.preview.unsupported') }}</p>
          <button @click="openExternally" class="mt-3 h-8 px-3 rounded-lg text-[12px] font-medium transition-colors"
            :class="isDark ? 'bg-brand-400/12 text-brand-400 hover:bg-brand-400/20' : 'bg-brand-50 text-brand-500 hover:bg-brand-100'">
            <i class="ri-external-link-line text-[11px] mr-1" />{{ $t('workchat.preview.openSystem') }} </button>
        </div>
      </div>

      <!-- Empty state (no file selected) -->
      <div v-else class="flex items-center justify-center py-16">
        <div class="text-center">
          <i class="ri-eye-line text-[28px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
          <p class="text-[12px] mt-2" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ $t('workchat.preview.selectPath') }}</p>
          <p class="text-[11px] mt-1" :class="isDark ? 'text-wt-dim/60' : 'text-lt-aux/60'">{{ $t('workchat.preview.supportedTypes') }}</p>
        </div>
      </div>
    </div>

    <HtmlPreviewModal
      v-if="htmlPreviewModalMounted"
      v-model="showHtmlPreviewModal"
      :content="previewFile?.content || ''"
      :file-path="normalizedPath"
      :title="fileName"
      :is-dark="isDark"
      @open-file="openExternally"
      @show-in-folder="showInFolder" />
  </div>
</template>
