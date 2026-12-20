<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { formatAttachmentSize } from '../utils/tutorAttachments.js'
import LearningTooltip from './LearningTooltip.vue'

const props = defineProps({
  image: { type: Object, default: null },
  fallbackFocus: { type: Function, default: null },
})
const emit = defineEmits(['close', 'retry'])
const closeEl = ref(null)
const dialog = ref(null)
const stage = ref(null)
const picture = ref(null)
const failed = ref(false)
const fittedWidth = ref(0)
const zoom = ref(1)
const zoomLabel = computed(() => `${Math.round(zoom.value * 100)}%`)
const caption = computed(() => [props.image?.name || '图片附件', props.image?.sizeBytes ? formatAttachmentSize(props.image.sizeBytes) : ''].filter(Boolean).join(' · '))
let returnFocus = null

function fitImage() {
  const image = picture.value
  const viewport = stage.value
  if (!image?.naturalWidth || !viewport) return
  fittedWidth.value = Math.min(image.naturalWidth, viewport.clientWidth, viewport.clientHeight * image.naturalWidth / image.naturalHeight)
}

async function changeZoom(value) {
  const viewport = stage.value
  const next = Math.min(4, Math.max(0.5, value))
  if (!viewport || !fittedWidth.value || next === zoom.value) return
  const centerX = (viewport.scrollLeft + viewport.clientWidth / 2) / viewport.scrollWidth
  const centerY = (viewport.scrollTop + viewport.clientHeight / 2) / viewport.scrollHeight
  zoom.value = next
  await nextTick()
  viewport.scrollLeft = centerX * viewport.scrollWidth - viewport.clientWidth / 2
  viewport.scrollTop = centerY * viewport.scrollHeight - viewport.clientHeight / 2
}

function onKeydown(event) {
  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); emit('close') }
  else if (event.key === 'Tab') {
    const buttons = [...dialog.value.querySelectorAll('button:not(:disabled)')]
    if (!buttons.length) return
    const index = buttons.indexOf(document.activeElement)
    event.preventDefault()
    const start = index < 0 && event.shiftKey ? 0 : index
    buttons[(start + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus()
  } else if (stage.value && ['+', '=', '-', '0'].includes(event.key)) {
    event.preventDefault()
    event.stopPropagation()
    changeZoom(event.key === '0' ? 1 : zoom.value + (event.key === '-' ? -0.25 : 0.25))
  } else if (stage.value && event.key.startsWith('Arrow')) {
    event.preventDefault()
    event.stopPropagation()
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -64 : 64
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') stage.value.scrollLeft += step
    else stage.value.scrollTop += step
  }
}

function onWheel(event) {
  if (!event.ctrlKey && !event.metaKey) return
  event.preventDefault()
  changeZoom(zoom.value + (event.deltaY < 0 ? 0.25 : -0.25))
}

function release() {
  document.removeEventListener('keydown', onKeydown, true)
  window.removeEventListener('resize', fitImage)
}
watch(() => props.image?.dataUrl, () => {
  zoom.value = 1
  fittedWidth.value = 0
  failed.value = false
})
watch(() => !!props.image, async (open, wasOpen) => {
  if (open && !wasOpen) {
    returnFocus = document.activeElement
    document.addEventListener('keydown', onKeydown, true)
    window.addEventListener('resize', fitImage)
    await nextTick()
    closeEl.value?.focus()
  } else if (!open && wasOpen) {
    release()
    const target = returnFocus
    returnFocus = null
    if (target?.isConnected && target.getClientRects().length) target.focus({ preventScroll: true })
    else props.fallbackFocus?.()
  }
})
onBeforeUnmount(release)
</script>

<template>
  <Teleport to="body">
    <div v-if="image" ref="dialog" class="tutor-image-zoom" role="dialog" aria-modal="true" :aria-label="`图片预览：${image.name || '图片附件'}`" @click.self="emit('close')" @wheel="onWheel">
      <LearningTooltip ref="closeEl" label="关闭（Esc）" type="button" class="tutor-image-close" aria-label="关闭图片预览" @click="emit('close')"><i class="ri-close-line" /></LearningTooltip>
      <figure @click.self="emit('close')">
        <div v-if="failed" role="alert" class="tutor-image-zoom-state">无法显示这张图片</div>
        <div v-else-if="image.dataUrl" ref="stage" class="tutor-image-stage thin-scroll" @click.self="emit('close')">
          <img ref="picture" :src="image.dataUrl" :alt="image.name || '图片'" :style="{ width: `${fittedWidth * zoom}px` }"
            draggable="false" @load="fitImage" @error="failed = true" />
        </div>
        <div v-else-if="image.error" role="alert" class="tutor-image-zoom-state">
          <i class="ri-image-line" /><span>{{ image.error }}</span>
          <button type="button" @click="emit('retry')">重新读取</button>
        </div>
        <div v-else role="status" class="tutor-image-zoom-state"><i class="ri-loader-4-line animate-spin" /><span>正在读取图片…</span></div>
        <figcaption>{{ caption }}</figcaption>
      </figure>
      <div v-if="image.dataUrl && !failed" class="tutor-image-zoom-tools" role="group" aria-label="图片缩放工具">
        <LearningTooltip label="缩小" type="button" class="tutor-image-zoom-control" aria-label="缩小" :disabled="zoom <= 0.5" @click="changeZoom(zoom - 0.25)"><i class="ri-zoom-out-line" /></LearningTooltip>
        <span aria-live="polite">{{ zoomLabel }}</span>
        <LearningTooltip label="放大" type="button" class="tutor-image-zoom-control" aria-label="放大" :disabled="zoom >= 4" @click="changeZoom(zoom + 0.25)"><i class="ri-zoom-in-line" /></LearningTooltip>
        <LearningTooltip label="还原到 100%" type="button" class="tutor-image-zoom-control" aria-label="还原缩放" @click="changeZoom(1)"><i class="ri-restart-line" /></LearningTooltip>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.tutor-image-zoom { --tools-offset: 18px; position: fixed; z-index: 1500; inset: 0; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); padding: 0 clamp(12px, 3vw, 32px) calc(58px + var(--tools-offset)); background: rgb(8 12 20 / 88%); -webkit-app-region: no-drag; }
.tutor-image-zoom figure { display: grid; grid-area: 1 / 1; grid-template: 68px minmax(0, 1fr) / minmax(0, 1fr); margin: 0; }
.tutor-image-stage { display: flex; overflow: auto; overscroll-behavior: contain; }
.tutor-image-stage img { flex: none; max-width: none; height: auto; align-self: flex-start; margin: auto; border-radius: 6px; }
.tutor-image-zoom figcaption { grid-row: 1; align-self: center; margin-inline: 60px; overflow: hidden; color: rgb(255 255 255 / 90%); font-size: 13px; text-align: center; text-overflow: ellipsis; white-space: nowrap; }
.tutor-image-zoom-state { display: flex; min-width: 240px; min-height: 120px; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: white; font-size: 13px; }
.tutor-image-zoom-state i { font-size: 24px; }
.tutor-image-zoom-state button { height: 30px; border: 1px solid rgb(255 255 255 / 35%); border-radius: 7px; padding: 0 12px; color: white; font-size: 12px; }
.tutor-image-zoom :deep(.tutor-image-close) { position: fixed; top: 16px; right: 20px; display: grid; width: 36px; height: 36px; place-items: center; border-radius: 50%; color: white; background: rgb(255 255 255 / 14%); font-size: 18px; }
.tutor-image-zoom :deep(.tutor-image-close:hover) { background: rgb(255 255 255 / 24%); }
.tutor-image-zoom-tools { position: fixed; inset-inline-start: 50%; bottom: var(--tools-offset); display: flex; min-height: 42px; align-items: center; gap: 8px; padding: 4px 7px; border: 1px solid rgb(255 255 255 / 18%); border-radius: 12px; background: rgb(15 15 20 / 86%); color: white; transform: translateX(-50%); }
.tutor-image-zoom-tools > span { min-width: 44px; color: rgb(255 255 255 / 85%); font-size: 12px; text-align: center; font-variant-numeric: tabular-nums; }
.tutor-image-zoom-tools :deep(button) { display: grid; width: 34px; height: 34px; place-items: center; border-radius: 8px; color: white; font-size: 17px; }
.tutor-image-zoom-tools :deep(button:hover:not(:disabled)) { background: rgb(255 255 255 / 15%); }
.tutor-image-zoom-tools :deep(button:disabled) { opacity: 0.45; }
.tutor-image-zoom :deep(button:focus-visible) { outline: 2px solid white; outline-offset: 2px; }
@media (max-width: 1024px) { .tutor-image-zoom { --tools-offset: 48px; } }
</style>
