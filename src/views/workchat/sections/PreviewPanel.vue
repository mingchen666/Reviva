<script setup>
import md from '@/utils/markdown'
import { toFileUrl } from '@/utils/fileUrl'
import { computed } from 'vue'

const props = defineProps({
  previewFile: Object,
  isDark: Boolean,
  width: Number,
})

const emit = defineEmits(['close', 'resize'])

const fileUrl = computed(() => toFileUrl(props.previewFile?.path))

function openExternally() {
  if (props.previewFile?.path && window.electronAPI?.openPath) {
    window.electronAPI.openPath(props.previewFile.path)
  }
}

function showInFolder() {
  if (props.previewFile?.path && window.electronAPI?.showItemInFolder) {
    window.electronAPI.showItemInFolder(props.previewFile.path)
  }
}

function copyPath() {
  if (props.previewFile?.path) {
    navigator.clipboard.writeText(props.previewFile.path)
  }
}

const renderedContent = computed(() => {
  if (!props.previewFile?.content) return ''
  const ext = (props.previewFile.name || '').split('.').pop().toLowerCase()
  if (['md', 'markdown', 'txt'].includes(ext)) return md.render(props.previewFile.content)
  return ''
})

const isImage = computed(() => {
  const ext = (props.previewFile?.name || '').split('.').pop().toLowerCase()
  return ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext)
})

const isAudio = computed(() => {
  const ext = (props.previewFile?.name || '').split('.').pop().toLowerCase()
  return ['mp3', 'wav', 'ogg', 'flac', 'aac'].includes(ext)
})

const isVideo = computed(() => {
  const ext = (props.previewFile?.name || '').split('.').pop().toLowerCase()
  return ['mp4', 'webm', 'avi', 'mov'].includes(ext)
})
</script>

<template>
  <div class="flex flex-col shrink-0"
    :class="isDark ? 'bg-d1' : 'bg-l1'"
    :style="{ width: width + 'px', borderLeft: `1px solid ${isDark ? '#2e2e3a' : '#dddcd9'}` }">
    <!-- Header -->
    <div class="h-9 flex items-center justify-between px-3 shrink-0"
      :class="isDark ? 'border-b border-d4' : 'border-b border-bdrL'">
      <div class="flex items-center gap-2">
        <i class="ri-eye-line text-[12px]" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'" />
        <span class="text-[12px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ $t('workchat.preview.title') }}</span>
        <span v-if="previewFile" class="text-[11px] truncate max-w-[140px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ previewFile.name }}</span>
      </div>
      <div class="flex items-center gap-1">
        <button v-if="previewFile?.path" @click="openExternally"
          class="h-6 w-6 rounded flex items-center justify-center transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'" :title="$t('workchat.file.open')">
          <i class="ri-external-link-line text-[12px]" />
        </button>
        <button v-if="previewFile?.path" @click="copyPath"
          class="h-6 w-6 rounded flex items-center justify-center transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'" :title="$t('workchat.file.copyPath')">
          <i class="ri-clipboard-line text-[12px]" />
        </button>
        <button v-if="previewFile?.path" @click="showInFolder"
          class="h-6 w-6 rounded flex items-center justify-center transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'" :title="$t('workchat.file.showInFolder')">
          <i class="ri-folder-open-line text-[12px]" />
        </button>
        <button @click="emit('close')"
          class="h-6 w-6 rounded flex items-center justify-center transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'">
          <i class="ri-close-line text-[12px]" />
        </button>
      </div>
    </div>

    <!-- Content -->
    <div v-if="previewFile" class="flex-1 overflow-y-auto p-4">
      <!-- Image -->
      <div v-if="isImage" class="flex items-center justify-center">
        <img :src="fileUrl" class="max-w-full max-h-[500px] rounded-lg" />
      </div>
      <!-- Audio -->
      <div v-if="isAudio" class="flex flex-col items-center gap-3 py-4">
        <i class="ri-music-line text-[24px] text-brand-400" />
        <audio controls :src="fileUrl" class="w-full" />
      </div>
      <!-- Video -->
      <div v-if="isVideo">
        <video controls :src="fileUrl" class="w-full rounded-lg" style="max-height:400px" />
      </div>
      <!-- Markdown/Text -->
      <div v-if="renderedContent" class="markdown-content markdown-content--compact rounded-lg p-4"
        :class="isDark ? 'markdown-content--dark bg-d3' : 'markdown-content--light bg-l3'" v-html="renderedContent" />
      <!-- Code fallback -->
      <div v-if="!isImage && !isAudio && !isVideo && !renderedContent && previewFile.content"
        class="rounded-lg p-4" :class="isDark ? 'bg-d3' : 'bg-l3'">
        <pre class="text-[12px] font-mono whitespace-pre-wrap" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ previewFile.content }}</pre>
      </div>
      <!-- No content -->
      <div v-if="!previewFile.content && !isImage && !isAudio && !isVideo"
        class="flex items-center justify-center py-8"
        :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
        <div class="text-center">
          <i class="ri-file-line text-[28px] mb-2" />
          <p class="text-[12px]">{{ $t('workchat.preview.unavailable') }}</p>
          <p class="text-[11px]">{{ $t('workchat.preview.supported') }}</p>
        </div>
      </div>
    </div>

    <!-- Empty state -->
    <div v-if="!previewFile" class="flex-1 flex items-center justify-center" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
      <div class="text-center"><i class="ri-file-line text-[28px] mb-2" /><p class="text-[12px]">{{ $t('workchat.preview.selectFile') }}</p></div>
    </div>
  </div>
</template>
