<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import MediaStatusBadge from '@/components/media/MediaStatusBadge.vue'

const props = defineProps({
  file: Object,
  isDark: Boolean,
})

const emit = defineEmits(['preview', 'media-detail'])
const { t } = useI18n()

const ext = computed(() => (props.file.name || '').split('.').pop().toLowerCase())

function openExternally() {
  if (props.file.path && window.electronAPI?.openPath) {
    window.electronAPI.openPath(props.file.path)
  }
}

function showInFolder() {
  if (props.file.path && window.electronAPI?.showItemInFolder) {
    window.electronAPI.showItemInFolder(props.file.path)
  }
}

function copyPath() {
  if (props.file.path) {
    navigator.clipboard.writeText(props.file.path)
  }
}

const KB_TYPES = ['cloud_kb', 'cloud_doc', 'kb', 'kb_source', 'mcp_source']
const isKnowledgeItem = computed(() => KB_TYPES.includes(props.file?.type))

const fileCategory = computed(() => {
  if (isKnowledgeItem.value) return 'kb'
  const e = ext.value
  if (['pdf'].includes(e)) return 'pdf'
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'].includes(e)) return 'image'
  if (['mp3', 'm4a', 'wav', 'ogg', 'opus', 'flac', 'aac'].includes(e)) return 'audio'
  if (['mp4', 'webm', 'avi', 'mov', 'mkv', 'm4v'].includes(e)) return 'video'
  if (['js', 'ts', 'py', 'java', 'go', 'rs', 'c', 'cpp', 'h', 'css', 'html', 'vue', 'jsx', 'tsx'].includes(e)) return 'code'
  if (['md', 'markdown', 'txt', 'json', 'yaml', 'yml', 'toml', 'xml', 'csv'].includes(e)) return 'text'
  return 'other'
})

const fileIcon = computed(() => ({
  kb: 'ri-database-2-line',
  pdf: 'ri-file-pdf-2-line',
  image: 'ri-image-line',
  audio: 'ri-music-line',
  video: 'ri-video-line',
  code: 'ri-code-s-slash-line',
  text: 'ri-file-text-line',
  other: 'ri-file-line',
}[fileCategory.value]))

const iconColor = computed(() => ({
  kb: isD => isD ? 'text-brand-300' : 'text-brand-600',
  pdf: isD => isD ? 'text-red-400' : 'text-red-500',
  image: isD => isD ? 'text-emerald-400' : 'text-emerald-500',
  audio: isD => isD ? 'text-sky-400' : 'text-sky-500',
  video: isD => isD ? 'text-violet-400' : 'text-violet-500',
  code: isD => isD ? 'text-brand-400' : 'text-brand-500',
  text: isD => isD ? 'text-amber-400' : 'text-amber-500',
  other: isD => isD ? 'text-wt-dim' : 'text-lt-aux',
}[fileCategory.value](props.isDark)))

const iconBg = computed(() => ({
  kb: isD => isD ? 'bg-brand-400/10' : 'bg-brand-50',
  pdf: isD => isD ? 'bg-red-400/10' : 'bg-red-50',
  image: isD => isD ? 'bg-emerald-400/10' : 'bg-emerald-50',
  audio: isD => isD ? 'bg-sky-400/10' : 'bg-sky-50',
  video: isD => isD ? 'bg-violet-400/10' : 'bg-violet-50',
  code: isD => isD ? 'bg-brand-400/10' : 'bg-brand-50',
  text: isD => isD ? 'bg-amber-400/10' : 'bg-amber-50',
  other: isD => isD ? 'bg-d4' : 'bg-l4',
}[fileCategory.value](props.isDark)))

const stripeColor = computed(() => ({
  kb: isD => isD ? 'bg-brand-400' : 'bg-brand-500',
  pdf: isD => isD ? 'bg-red-400' : 'bg-red-500',
  image: isD => isD ? 'bg-emerald-400' : 'bg-emerald-500',
  audio: isD => isD ? 'bg-sky-400' : 'bg-sky-500',
  video: isD => isD ? 'bg-violet-400' : 'bg-violet-500',
  code: isD => isD ? 'bg-brand-400' : 'bg-brand-500',
  text: isD => isD ? 'bg-amber-400' : 'bg-amber-500',
  other: isD => isD ? 'bg-wt-dim' : 'bg-lt-aux',
}[fileCategory.value](props.isDark)))

const typeLabel = computed(() => ({
  kb: t('workchat.file.knowledgeSource'),
  pdf: 'PDF', image: t('workchat.file.image'), audio: t('workchat.file.audio'), video: t('workchat.file.video'),
  code: t('workchat.file.code'), text: t('workchat.file.document'), other: t('workchat.file.generic'),
}[fileCategory.value]))

function formatSize(bytes) {
  if (!bytes) return ''
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}
</script>

<template>
  <div class="group relative flex items-stretch gap-2 p-3 rounded-xl cursor-pointer transition-colors"
    :class="isDark ? 'bg-d0 border border-d4 hover:border-brand-400/30' : 'bg-l2 border border-bdrF hover:border-brand-400'"
    @click="emit('preview')">
    <!-- Color stripe -->
    <div class="w-[3px] rounded-full shrink-0" :class="stripeColor" />
    <!-- Icon -->
    <div class="w-[32px] h-[32px] rounded-lg flex items-center justify-center shrink-0 self-center"
      :class="iconBg">
      <i :class="[fileIcon, 'text-[16px]', iconColor]" />
    </div>
    <!-- Info -->
    <div class="flex-1 min-w-0 self-center">
      <div class="text-[13px] font-medium truncate" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ file.name }}</div>
      <div class="flex items-center gap-2 mt-0.5">
        <span class="text-[10px] px-1 py-0.5 rounded" :class="isDark ? 'bg-d4 text-wt-dim' : 'bg-l4 text-lt-aux'">{{ typeLabel }}</span>
        <span v-if="file.size" class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ formatSize(file.size) }}</span>
        <MediaStatusBadge v-if="file.mediaId && (fileCategory === 'audio' || fileCategory === 'video')" :media-id="file.mediaId" compact />
      </div>
    </div>
    <!-- Hover actions -->
    <div class="self-center opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
      <button v-if="fileCategory === 'audio' || fileCategory === 'video'" @click.stop="emit('media-detail')" class="h-5 w-5 rounded flex items-center justify-center transition-colors"
        :class="isDark ? 'text-violet-300 hover:bg-violet-400/10' : 'text-violet-600 hover:bg-violet-50'" :title="$t('workchat.file.mediaDetails')">
        <i class="ri-file-list-3-line text-[12px]" />
      </button>
      <button v-if="file.path" @click.stop="openExternally" class="h-5 w-5 rounded flex items-center justify-center transition-colors"
        :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'" :title="$t('workchat.file.open')">
        <i class="ri-external-link-line text-[12px]" />
      </button>
      <button v-if="file.path" @click.stop="copyPath" class="h-5 w-5 rounded flex items-center justify-center transition-colors"
        :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'" :title="$t('workchat.file.copyPath')">
        <i class="ri-clipboard-line text-[12px]" />
      </button>
      <button v-if="file.path" @click.stop="showInFolder" class="h-5 w-5 rounded flex items-center justify-center transition-colors"
        :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/5' : 'text-lt-sub hover:text-lt-main hover:bg-l4'" :title="$t('workchat.file.showInFolder')">
        <i class="ri-folder-open-line text-[12px]" />
      </button>
    </div>
  </div>
</template>
