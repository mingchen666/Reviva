<script setup>
import { computed } from 'vue'
import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
import MsModal from '@/components/MsModal/MsModal.vue'
import { RELEASE_CONFIG } from '@/config/release'

const props = defineProps({
  show: Boolean,
  isDark: Boolean,
  updateInfo: Object,
  checking: Boolean,
  downloading: Boolean,
  downloadProgress: { type: Number, default: 0 },
  downloaded: Boolean,
  error: String,
})

const emit = defineEmits(['update:show', 'check', 'download', 'install'])

const fallbackUrl = computed(() => props.updateInfo?.fallbackUrl || RELEASE_CONFIG.downloadUrl || '')
const fallbackLabel = computed(() => RELEASE_CONFIG.fallbackLabel || '夸克网盘下载')
const safeProgress = computed(() => Math.max(0, Math.min(100, Number(props.downloadProgress) || 0)))
const markdown = new MarkdownIt({ html: false, linkify: true, breaks: true })
const defaultLinkRenderer = markdown.renderer.rules.link_open
const allowedReleaseNoteTags = [
  'a', 'blockquote', 'br', 'code', 'del', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'hr', 'img', 'li', 'ol', 'p', 'pre', 'strong', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul',
]
const allowedReleaseNoteAttributes = ['alt', 'href', 'rel', 'src', 'target', 'title']

markdown.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
  tokens[index].attrSet('target', '_blank')
  tokens[index].attrSet('rel', 'noopener noreferrer')
  if (defaultLinkRenderer) return defaultLinkRenderer(tokens, index, options, env, renderer)
  return renderer.renderToken(tokens, index, options)
}

function setShow(value) {
  emit('update:show', value)
}

function stringifyReleaseNotes(value) {
  if (!value) return ''
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return item
        return [item.version ? `## v${item.version}` : '', item.note || item.notes || item.releaseNotes || '']
          .filter(Boolean)
          .join('\n\n')
      })
      .filter(Boolean)
      .join('\n')
  }
  return String(value)
}

const releaseNotesHtml = computed(() => {
  const raw = stringifyReleaseNotes(props.updateInfo?.releaseNotes)
  if (!raw) return ''
  const hasHtml = /<\/?[a-z][\s\S]*>/i.test(raw)
  const rendered = hasHtml ? raw : markdown.render(raw)
  return DOMPurify.sanitize(rendered, {
    ALLOWED_TAGS: allowedReleaseNoteTags,
    ALLOWED_ATTR: allowedReleaseNoteAttributes,
  })
})

const hasFallback = computed(() => /^https?:\/\//i.test(fallbackUrl.value))

function openFallback() {
  if (!hasFallback.value) return
  window.electronAPI?.openExternal?.(fallbackUrl.value)
}

function openReleaseNoteLink(event) {
  const anchor = event.target?.closest?.('a')
  const href = anchor?.href
  if (!href || !/^https?:\/\//i.test(href) || !window.electronAPI?.openExternal) return
  event.preventDefault()
  window.electronAPI.openExternal(href).catch(() => {})
}
</script>

<template>
  <MsModal :show="show" :width="520" :show-footer="true" :closable="true" @update:show="setShow">
    <template #header>
      <div class="flex items-center gap-2.5">
        <div
          class="w-9 h-9 rounded-xl flex items-center justify-center"
          :class="isDark ? 'bg-brand-400/12' : 'bg-brand-50'">
          <i class="ri-upload-2-line text-[18px]" :class="isDark ? 'text-brand-400' : 'text-brand-500'" />
        </div>
        <div>
          <div class="text-[15px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">
            {{ error && !updateInfo ? '更新检查失败' : '发现新版本' }}
          </div>
          <div class="text-[11px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
            {{ updateInfo?.version ? `v${updateInfo.version} 可用` : '可使用备用下载' }}
          </div>
        </div>
      </div>
    </template>

    <div class="space-y-3">
      <p v-if="updateInfo" class="text-[13px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
        新版本
        <span class="font-semibold" :class="isDark ? 'text-brand-400' : 'text-brand-500'">
          v{{ updateInfo.version }}
        </span>
        已发布，建议更新以获得最新功能和修复。
      </p>
      <p v-else class="text-[13px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
        自动更新连接失败。如果当前网络无法访问默认更新通道，可以稍后重试，或使用备用下载。
      </p>
      <p v-if="updateInfo?.sourceName" class="text-[11px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
        来源：{{ updateInfo.sourceName }}
      </p>

      <div
        v-if="hasFallback"
        class="rounded-lg px-3 py-2 text-[12px] leading-relaxed flex items-start gap-2"
        :class="isDark ? 'bg-brand-400/8 border border-brand-400/20 text-wt-aux' : 'bg-brand-50 border border-brand-100 text-lt-aux'">
        <i class="ri-cloud-line text-[13px] mt-0.5" :class="isDark ? 'text-brand-400' : 'text-brand-500'" />
        <div class="min-w-0">
          <div class="font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
            推荐使用 {{ fallbackLabel }}
          </div>
          <button
            class="mt-1 text-left underline underline-offset-2 break-all"
            :class="isDark ? 'text-brand-300 hover:text-brand-200' : 'text-brand-600 hover:text-brand-700'"
            @click="openFallback">
            {{ fallbackUrl }}
          </button>
        </div>
      </div>

      <div
        v-if="releaseNotesHtml"
        class="update-release-notes rounded-lg px-3 py-2.5 text-[12px] max-h-[180px] overflow-y-auto thin-scroll"
        :class="isDark ? 'bg-d0 border border-d4 text-wt-aux' : 'bg-l2 border border-bdrF text-lt-aux'">
        <div v-html="releaseNotesHtml" @click="openReleaseNoteLink" />
      </div>

      <div
        v-if="error"
        class="rounded-lg px-3 py-2 text-[12px] leading-relaxed"
        :class="isDark ? 'bg-amber-400/8 border border-amber-400/20 text-amber-300' : 'bg-amber-50 border border-amber-100 text-amber-700'">
        更新连接失败或下载异常，可稍后重试，或使用备用下载链接。
      </div>

      <div v-if="downloading" class="space-y-2">
        <div class="flex items-center justify-between text-[12px]" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
          <span>正在下载更新...</span>
          <span>{{ safeProgress }}%</span>
        </div>
        <div class="h-2 rounded-full overflow-hidden" :class="isDark ? 'bg-d4' : 'bg-l4'">
          <div
            class="h-full rounded-full bg-brand-400 transition-all duration-300"
            :style="{ width: safeProgress + '%' }" />
        </div>
        <p class="text-[11px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
          退出应用不会自动安装未完成的更新；下次可重新检查或继续下载。
        </p>
      </div>
    </div>

    <template #footer>
      <template v-if="!downloading && !downloaded">
        <button
          @click="setShow(false)"
          class="h-8 px-4 rounded-lg text-[12px] font-medium transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">
          稍后再说
        </button>
        <button
          v-if="error"
          @click="emit('check')"
          class="h-8 px-4 rounded-lg text-[12px] font-medium transition-colors flex items-center gap-1.5"
          :class="isDark ? 'bg-d3 text-wt-sub hover:bg-d4' : 'bg-l3 text-lt-sub hover:bg-l4'">
          <i class="ri-refresh-line text-[11px]" />
          重试
        </button>
        <button
          v-if="hasFallback"
          @click="openFallback"
          class="h-8 px-4 rounded-lg text-[12px] font-medium transition-colors flex items-center gap-1.5"
          :class="isDark ? 'bg-brand-400 text-d0 hover:bg-brand-500' : 'bg-brand-500 text-white hover:bg-brand-600'">
          <i class="ri-cloud-line text-[11px]" />
          {{ fallbackLabel }}（推荐）
        </button>
        <button
          v-if="updateInfo && updateInfo.canAutoDownload !== false"
          @click="emit('download')"
          class="h-8 px-4 rounded-lg text-[12px] font-medium transition-colors flex items-center gap-1.5"
          :disabled="checking"
          :class="
            isDark ? 'bg-brand-400 text-d0 hover:bg-brand-500 disabled:opacity-60' : 'bg-brand-500 text-white hover:bg-brand-600 disabled:opacity-60'
          ">
          <i class="ri-download-line text-[11px]" />
          {{ checking ? '检查中' : '默认通道下载' }}
        </button>
      </template>
      <template v-if="downloaded">
        <button
          @click="emit('install')"
          class="h-8 px-4 rounded-lg text-[12px] font-medium transition-colors flex items-center gap-1.5"
          :class="
            isDark
              ? 'bg-emerald-400 text-d0 hover:bg-emerald-500'
              : 'bg-emerald-500 text-white hover:bg-emerald-600'
          ">
          <i class="ri-restart-line text-[11px]" />
          重启并安装
        </button>
      </template>
    </template>
  </MsModal>
</template>

<style scoped>
.update-release-notes :deep(h1),
.update-release-notes :deep(h2),
.update-release-notes :deep(h3),
.update-release-notes :deep(h4),
.update-release-notes :deep(h5),
.update-release-notes :deep(h6) {
  margin: 0 0 0.45rem;
  color: inherit;
  font-size: 12px;
  font-weight: 650;
  line-height: 1.55;
}

.update-release-notes :deep(p),
.update-release-notes :deep(ul),
.update-release-notes :deep(ol),
.update-release-notes :deep(blockquote),
.update-release-notes :deep(pre) {
  margin: 0.35rem 0;
  line-height: 1.6;
}

.update-release-notes :deep(ul),
.update-release-notes :deep(ol) {
  padding-left: 1.2rem;
}

.update-release-notes :deep(ul) { list-style: disc; }
.update-release-notes :deep(ol) { list-style: decimal; }
.update-release-notes :deep(li + li) { margin-top: 0.2rem; }
.update-release-notes :deep(a) { color: #4b7fe2; text-decoration: underline; text-underline-offset: 2px; }
.update-release-notes :deep(code) { border-radius: 4px; padding: 0.05rem 0.25rem; background: rgba(128, 140, 160, 0.14); }
.update-release-notes :deep(pre) { overflow-x: auto; border-radius: 6px; padding: 0.5rem 0.6rem; background: rgba(128, 140, 160, 0.12); }
.update-release-notes :deep(img) { display: block; max-width: 100%; max-height: 220px; margin: 0.5rem auto; border-radius: 6px; object-fit: contain; }
.update-release-notes :deep(table) { width: 100%; border-collapse: collapse; }
.update-release-notes :deep(th),
.update-release-notes :deep(td) { border: 1px solid rgba(128, 140, 160, 0.24); padding: 0.25rem 0.4rem; text-align: left; }
</style>
