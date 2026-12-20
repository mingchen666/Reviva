<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { chapterRangeLabel, chapterRanges, maxChapterRanges, maxDirectoryPages } from '../../../utils/learningChapterScope.js'

const props = defineProps({
  source: { type: Object, required: true },
  load: { type: Function, required: true },
  allowedScope: { type: Object, default: null },
  disabled: Boolean,
})
const emit = defineEmits(['apply', 'close'])
const id = useId()
const panel = ref(null)
const heading = ref(null)
const info = ref(null)
const mode = ref('all')
const checked = ref([])
const manualStart = ref(1)
const manualEnd = ref(1)
const directoryOpen = ref(false)
const directoryStart = ref(1)
const directoryEnd = ref(1)
const directory = ref(null)
const directoryPages = ref(null)
const savedChapters = ref([])
const savedDirectory = ref(null)
const pageOffset = ref(0)
const ocrStatus = ref('')
const pending = ref('')
const error = ref('')
let disposed = false

const isPdf = computed(() => (info.value?.format || props.source.chapterFormat) === 'pdf')
const unit = computed(() => isPdf.value ? '页' : '处正文位置')
const locatedChapters = computed(() => {
  if (!info.value) return []
  if (!directory.value?.entries.length) return info.value.chapters
  const offset = Number(pageOffset.value)
  if (pageOffset.value === '' || !Number.isSafeInteger(offset)) return []
  const entries = directory.value.entries.map(entry => ({ title: entry.title, start: entry.printedPage + offset }))
  if (entries.some(entry => entry.start < 1 || entry.start > info.value.total)) return []
  return chapterRanges(entries, info.value.total)
})
const chapters = computed(() => locatedChapters.value.length ? locatedChapters.value : directory.value ? [] : savedChapters.value)
const withinAllowedRange = candidate => !props.allowedScope || props.allowedScope.ranges.some(range =>
  candidate.start >= range.start && candidate.end <= range.end)
const availableChapters = computed(() => {
  const available = chapters.value.filter(withinAllowedRange)
  return available.length || props.allowedScope?.mode !== 'chapters' ? available : props.allowedScope.ranges
})
const modes = computed(() => [
  props.allowedScope ? { value: 'goal', label: '沿用目标范围' } : { value: 'all', label: '整本' },
  ...(availableChapters.value.length ? [{ value: 'chapters', label: '勾选章节' }] : []),
  { value: 'range', label: isPdf.value ? '按页码' : '按正文位置' },
])
const validRange = (start, end, limit) => Number.isSafeInteger(start) && Number.isSafeInteger(end)
  && start >= 1 && end >= start && end <= info.value.total && end - start < limit
const canReadDirectory = computed(() => info.value && validRange(directoryStart.value, directoryEnd.value, maxDirectoryPages))
const manualRanges = computed(() => {
  if (!info.value || !validRange(manualStart.value, manualEnd.value, Infinity)) return []
  const range = { start: manualStart.value, end: manualEnd.value }
  const bounds = props.allowedScope?.ranges || [range]
  const parts = bounds.map(bound => ({ start: Math.max(bound.start, range.start), end: Math.min(bound.end, range.end) }))
    .filter(part => part.end >= part.start)
  // Keep the target's chapter boundaries when the selected pages span adjacent chapters.
  if (parts.reduce((length, part) => length + part.end - part.start + 1, 0) !== range.end - range.start + 1) return []
  return parts.map(part => ({ ...part, title: chapterRangeLabel(info.value.format, part) }))
})
const selectedScope = computed(() => {
  if (!info.value) return null
  const { stamp, format, total } = info.value
  if (mode.value === 'goal') return props.allowedScope
  let ranges
  if (mode.value === 'all') {
    ranges = [...locatedChapters.value]
    if (!ranges.length || ranges[0].start > 1) {
      if (ranges.length === maxChapterRanges) ranges[0] = { ...ranges[0], title: '第一章前的内容 / ' + ranges[0].title, start: 1 }
      else ranges.unshift({ title: ranges.length ? '第一章前的内容' : '整本', start: 1, end: ranges.length ? ranges[0].start - 1 : total })
    }
  } else if (mode.value === 'chapters') {
    ranges = availableChapters.value.filter(chapter => checked.value.includes(chapter.start))
  } else {
    ranges = manualRanges.value
  }
  if (!ranges.length || ranges.length > maxChapterRanges) return null
  return {
    mode: mode.value, format, stamp, ranges,
    ...(format === 'pdf' && mode.value !== 'range' && directoryPages.value && (directory.value?.entries.length && locatedChapters.value.length || !directory.value && savedDirectory.value)
      ? { directory: { ...directoryPages.value, offset: Number(pageOffset.value) } }
      : {}),
  }
})
const sizeLabel = computed(() => {
  if (!selectedScope.value) {
    if (mode.value === 'chapters') return '选择要学习的章节'
    return props.allowedScope ? '请填写目标范围内连续的起止位置' : '请填写有效的起止位置'
  }
  const positions = selectedScope.value.ranges.reduce((count, range) => count + range.end - range.start + 1, 0)
  if (mode.value === 'chapters') return '已选 ' + selectedScope.value.ranges.length + ' 章 · ' + positions + ' ' + unit.value
  return positions + ' ' + unit.value
})

async function request(activity, params, receive) {
  if (disposed || pending.value || props.disabled) return
  pending.value = activity
  error.value = ''
  try {
    const result = await props.load(props.source, params)
    if (disposed) return
    if (info.value && result.stamp !== info.value.stamp) throw new Error('资料内容已变更，请重新打开学习范围。')
    receive(result)
  } catch (problem) {
    if (!disposed) error.value = problem.message || '读取失败，请重试。'
  } finally {
    if (!disposed) pending.value = ''
  }
}

async function open() {
  await request('正在读取目录…', {}, result => {
    const allowed = props.allowedScope
    if (allowed && (allowed.stamp !== result.stamp || allowed.format !== result.format)) {
      throw new Error('文档已变更，请在目标设置中重新应用学习范围。')
    }
    info.value = result
    const previous = props.source.learningScope || allowed
    manualStart.value = allowed?.ranges[0]?.start ?? 1
    manualEnd.value = allowed?.ranges[0]?.end ?? result.total
    if (previous?.stamp === result.stamp) {
      const followsGoal = allowed && previous.mode === allowed.mode && previous.ranges.length === allowed.ranges.length
        && previous.ranges.every((range, index) => range.start === allowed.ranges[index].start && range.end === allowed.ranges[index].end)
      mode.value = followsGoal ? 'goal' : previous.mode
      if (previous.mode === 'chapters') {
        checked.value = previous.ranges.map(range => range.start)
        if (!result.chapters.length) savedChapters.value = previous.ranges
      } else if (previous.mode === 'range') {
        manualStart.value = previous.ranges[0].start
        manualEnd.value = previous.ranges.at(-1).end
      } else if (!result.chapters.length) {
        savedChapters.value = previous.ranges.filter(range => range.start > 1 || !['整本', '第一章前的内容'].includes(range.title))
      }
    } else {
      mode.value = allowed ? 'goal' : result.chapters.length ? 'chapters' : 'all'
    }
  })
  if (disposed) return
  const saved = props.source.learningScope
  if (info.value?.stamp === saved?.stamp && saved?.directory) {
    const { start, end, offset } = saved.directory
    savedDirectory.value = saved.directory
    directoryPages.value = { start, end }
    directoryStart.value = start
    directoryEnd.value = end
    pageOffset.value = offset
    await request('正在恢复目录…', { directory: { start, end } }, result => {
      directory.value = result.directory
    })
  }
  await nextTick()
  panel.value?.scrollIntoView({ block: 'start' })
}

function selectMode(value) {
  mode.value = value
  ocrStatus.value = ''
}

function readDirectory(ocr) {
  if (!canReadDirectory.value) return
  ocrStatus.value = ''
  return request(ocr ? '正在识别目录页…' : '正在读取目录页…', {
    directory: { start: directoryStart.value, end: directoryEnd.value }, ocr,
  }, result => {
    directory.value = result.directory
    savedChapters.value = []
    savedDirectory.value = null
    directoryPages.value = { start: directoryStart.value, end: directoryEnd.value }
    pageOffset.value = 0
    checked.value = []
    mode.value = availableChapters.value.length ? 'chapters' : props.allowedScope ? 'goal' : 'all'
  })
}

function changeOffset(event) {
  pageOffset.value = event.target.value
  checked.value = []
  mode.value = availableChapters.value.length ? 'chapters' : props.allowedScope ? 'goal' : 'all'
  ocrStatus.value = ''
}

function recognizeScope() {
  if (!selectedScope.value) return
  ocrStatus.value = ''
  return request('正在检查和识别所选页…', { ocrScope: selectedScope.value }, ({ ocr }) => {
    ocrStatus.value = ocr.missingPages.length
      ? '仍有 ' + ocr.missingPages.length + ' 页缺少可读文字，含第 ' + ocr.missingPages.slice(0, 4).join('、') + ' 页。'
      : '已检查 ' + ocr.pages + ' 个取样页，均可读取。'
  })
}

function previewWord() {
  return request('正在读取正文…', { previewStart: manualStart.value }, result => {
    info.value = { ...info.value, preview: result.preview }
  })
}

onMounted(() => {
  heading.value?.focus()
  open()
})
onBeforeUnmount(() => { disposed = true })
</script>

<template>
  <section ref="panel" class="learning-chapter-scope" :aria-labelledby="id + '-heading'" @keydown.esc.stop.prevent="emit('close')">
    <header class="chapter-scope-header">
      <div class="chapter-scope-icon"><i class="ri-book-open-line" aria-hidden="true" /></div>
      <div class="min-w-0">
        <h4 :id="id + '-heading'" ref="heading" tabindex="-1">选择学习范围</h4>
        <p class="chapter-scope-file">{{ source.name || source.label }}</p>
      </div>
      <button type="button" class="chapter-scope-close" aria-label="关闭学习范围" @click="emit('close')">
        <i class="ri-close-line" aria-hidden="true" />
      </button>
    </header>

    <div v-if="pending && !info" class="chapter-scope-loading" role="status" aria-atomic="true">
      <i class="ri-loader-4-line learning-task-spinner" aria-hidden="true" />
      <div><strong>{{ pending }}</strong><p>正在读取当前文档的目录与范围信息。</p></div>
    </div>
    <fieldset v-if="info" :disabled="!!pending || disabled">
      <p v-if="allowedScope" class="chapter-scope-limit">可在目标已设的范围内继续缩小。要扩大范围，请先修改目标设置。</p>
      <fieldset class="chapter-scope-modes">
        <legend class="sr-only">学习范围</legend>
        <label v-for="option in modes" :key="option.value">
          <input class="sr-only" type="radio" :name="id + '-mode'" :value="option.value" :checked="mode === option.value" @change="selectMode(option.value)">
          <span>{{ option.label }}</span>
        </label>
      </fieldset>
      <p v-if="mode === 'goal'" class="chapter-scope-note">{{ allowedScope.ranges.slice(0, 3).map(range => chapterRangeLabel(info.format, range)).join('、') }}{{ allowedScope.ranges.length > 3 ? ` 等 ${allowedScope.ranges.length} 段` : '' }}</p>

      <div v-if="availableChapters.length && mode === 'chapters'" class="chapter-scope-list" aria-label="目录章节">
        <label v-for="chapter in availableChapters" :key="chapter.start" class="chapter-scope-row">
          <input v-model="checked" :value="chapter.start" class="sr-only" type="checkbox" @change="ocrStatus = ''">
          <span class="chapter-scope-check"><i class="ri-check-line" aria-hidden="true" /></span>
          <span class="chapter-scope-name">{{ chapter.title }}</span>
          <span class="chapter-scope-position">{{ chapterRangeLabel(info.format, chapter) }}</span>
        </label>
      </div>
      <div v-else-if="mode === 'range'">
        <div class="chapter-scope-inputs">
          <label>{{ isPdf ? '起始页' : '起始位置' }}<input v-model.number="manualStart" type="number" min="1" :max="info.total" @input="ocrStatus = ''; info.preview = null"></label>
          <label>{{ isPdf ? '结束页' : '结束位置' }}<input v-model.number="manualEnd" type="number" min="1" :max="info.total" @input="ocrStatus = ''"></label>
          <button v-if="!isPdf && !allowedScope" type="button" class="chapter-scope-secondary" :disabled="!Number.isInteger(manualStart) || manualStart < 1 || manualStart > info.total" @click="previewWord">预览正文位置</button>
        </div>
        <ol v-if="info.preview?.length" class="chapter-scope-preview" aria-label="正文位置预览">
          <li v-for="item in info.preview" :key="item.position"><span>{{ item.position }}</span>{{ item.text || '空白' }}</li>
        </ol>
      </div>

      <div v-if="!info.chapters.length" class="chapter-scope-directory">
        <p class="chapter-scope-note">{{ isPdf ? '这份 PDF 没有可用书签。可以读目录页，或直接填写页码。' : '未找到 Word 标题大纲。可以用正文位置指定范围。' }}</p>
        <template v-if="isPdf">
          <button type="button" class="chapter-scope-link" :aria-expanded="directoryOpen" @click="directoryOpen = !directoryOpen">
            <i class="ri-list-unordered" aria-hidden="true" />从目录页识别
          </button>
          <div v-if="directoryOpen" class="chapter-scope-directory-fields">
            <div class="chapter-scope-inputs">
              <label>目录起始页<input v-model.number="directoryStart" type="number" min="1" :max="info.total"></label>
              <label>目录结束页<input v-model.number="directoryEnd" type="number" min="1" :max="info.total"></label>
              <button type="button" class="chapter-scope-secondary" :disabled="!canReadDirectory" @click="readDirectory(false)">读取目录</button>
            </div>
            <p class="chapter-scope-note">按 PDF 阅读器的页码填写。最多 {{ maxDirectoryPages }} 页。</p>
            <div v-if="directory?.missingPages.length" class="chapter-scope-scan">
              <span>第 {{ directory.missingPages.join('、') }} 页缺少文字。</span>
              <button type="button" class="chapter-scope-secondary" :disabled="!canReadDirectory" @click="readDirectory(true)">OCR 目录页</button>
            </div>
            <p v-if="directory?.missingPages.length" class="chapter-scope-note">只将缺少可读文字的目录页交给已配置的 OCR 服务。</p>
            <template v-if="directory?.entries.length">
              <div class="chapter-scope-inputs">
                <label>PDF 与印刷页码相差<input :value="pageOffset" type="number" @input="changeOffset"></label>
              </div>
              <p class="chapter-scope-note">若书内第 1 页对应 PDF 第 9 页，填 8。请核对页码，并读取完整目录。</p>
              <p v-if="!chapters.length" class="chapter-scope-note" role="status">调整后的页码超出 PDF 范围。</p>
            </template>
            <p v-else-if="directory && !directory.missingPages.length" class="chapter-scope-note" role="status">没有识别到可定位的章节。可以换一页试试，或按页码选择。</p>
          </div>
        </template>
      </div>

      <details v-if="isPdf && selectedScope" class="chapter-scope-ocr">
        <summary>扫描件识别（OCR）</summary>
        <p class="chapter-scope-note">点击后检查各个范围的开头与中部页，仅将缺少文字的页交给已配置的 OCR 服务。已有结果直接复用，不代表全文识别。</p>
        <button type="button" class="chapter-scope-secondary" @click="recognizeScope">识别范围取样页</button>
      </details>
    </fieldset>
    <p v-if="info && (pending || ocrStatus)" class="chapter-scope-status" role="status">
      <i v-if="pending" class="ri-loader-4-line learning-task-spinner" aria-hidden="true" /><span>{{ pending || ocrStatus }}</span>
    </p>
    <div v-if="error" class="chapter-scope-error" role="alert">
      <i class="ri-error-warning-line" aria-hidden="true" /><span>{{ error }}</span>
      <button v-if="!info" type="button" class="chapter-scope-link" @click="open">重试读取目录</button>
    </div>
    <p v-if="info" class="chapter-scope-note">导师在所选范围内取材。生成路径只使用有限片段，未取到的范围会在草稿中提示。</p>
    <footer v-if="info" class="chapter-scope-footer">
      <span class="chapter-scope-note" aria-live="polite">{{ sizeLabel }}</span>
      <button v-if="source.learningScope && !allowedScope" type="button" class="chapter-scope-link" :disabled="!!pending || disabled" @click="emit('apply', null)">改为普通资料</button>
      <button type="button" class="chapter-scope-apply" :disabled="!selectedScope || !!pending || disabled" @click="emit('apply', selectedScope)">应用范围</button>
    </footer>
  </section>
</template>

<style scoped>
.learning-chapter-scope {
  --chapter-selected-text: color-mix(in srgb, var(--ui-accent-soft-text) 76%, var(--ui-text-main));
  margin-top: 12px;
  scroll-margin-top: 8px;
  padding: 14px 16px;
  border: 1px solid var(--ui-border-card);
  border-radius: var(--ui-radius-control, 10px);
  background: var(--ui-bg-1);
  color: var(--ui-text-main);
  font-size: 13px;
  line-height: 1.5;
}
.chapter-scope-header { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: start; gap: 10px; margin-bottom: 12px; }
.chapter-scope-icon, .chapter-scope-close { display: grid; width: 34px; height: 34px; place-items: center; border-radius: var(--ui-radius-control, 8px); font-size: 17px; }
.chapter-scope-icon { color: var(--ui-accent-soft-text); background: var(--ui-accent-soft); }
.chapter-scope-close { color: var(--ui-text-sub); }
.chapter-scope-close:hover { background: var(--ui-fill-hover); color: var(--ui-text-main); }
.chapter-scope-header h4 { margin: 0; font-size: 14px; font-weight: 650; outline: none; }
.chapter-scope-file { margin: 1px 0 0; color: var(--ui-text-sub); overflow-wrap: anywhere; }
.chapter-scope-loading { display: flex; align-items: flex-start; gap: 12px; min-height: 112px; padding-block: 24px; }
.chapter-scope-loading > i { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; flex: 0 0 20px; color: var(--ui-accent-text); font-size: 20px; line-height: 1; }
.chapter-scope-loading strong { font-size: 13px; font-weight: 600; line-height: 20px; }
.chapter-scope-loading p { margin: 6px 0 0; color: var(--ui-text-sub); font-size: 12px; line-height: 1.6; }
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
.chapter-scope-limit { margin: 0 0 10px; color: var(--ui-text-sub); font-size: 12px; }
.chapter-scope-modes { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 10px; }
.chapter-scope-modes label { position: relative; }
.chapter-scope-modes span { display: block; padding: 5px 10px; border: 1px solid var(--ui-control-border); border-radius: var(--ui-radius-control, 8px); cursor: pointer; }
.chapter-scope-modes input:checked + span { background: var(--ui-accent-soft); color: var(--chapter-selected-text); border-color: var(--ui-accent-text); }
.chapter-scope-modes input:not(:checked) + span:hover { background: var(--ui-fill-hover); }
.chapter-scope-modes input:focus-visible + span, .chapter-scope-inputs input:focus-visible { outline: 2px solid var(--ui-focus-ring); outline-offset: 2px; }
.chapter-scope-list { max-height: min(192px, 25vh); overflow-y: auto; border: 1px solid var(--ui-border-card); border-radius: var(--ui-radius-control, 8px); }
.chapter-scope-row { position: relative; display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 9px; min-height: 39px; padding: 6px 10px; cursor: pointer; }
.chapter-scope-row + .chapter-scope-row { border-top: 1px solid var(--ui-border-card); }
.chapter-scope-row:hover { background: var(--ui-fill-hover); }
.chapter-scope-row:has(input:checked) { background: var(--ui-accent-soft); color: var(--chapter-selected-text); }
.chapter-scope-row:has(input:checked):hover { background: var(--ui-accent-soft-strong); }
.chapter-scope-row:has(input:focus-visible) { outline: 2px solid var(--ui-focus-ring); outline-offset: -2px; }
.chapter-scope-name { overflow-wrap: anywhere; }
.chapter-scope-position { color: var(--ui-text-sub); font-size: 11px; font-variant-numeric: tabular-nums; }
.chapter-scope-check { display: grid; place-items: center; width: 16px; height: 16px; border: 1px solid var(--ui-accent-text); border-radius: 4px; }
.chapter-scope-check i { visibility: hidden; font-size: 12px; line-height: 1; }
input:checked + .chapter-scope-check { background: var(--ui-accent); color: var(--ui-on-accent); border-color: var(--ui-accent); }
input:checked + .chapter-scope-check i { visibility: visible; }
.chapter-scope-directory, .chapter-scope-directory-fields, .chapter-scope-ocr { margin-top: 9px; }
.chapter-scope-inputs, .chapter-scope-scan { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; }
.chapter-scope-inputs label { display: grid; gap: 4px; color: var(--ui-text-sub); font-size: 12px; }
.chapter-scope-inputs input { width: 100%; min-width: 68px; min-height: 30px; padding: 3px 7px; border: 1px solid var(--ui-control-border); border-radius: var(--ui-radius-control, 8px); background: var(--ui-control-bg); color: var(--ui-text-main); }
.chapter-scope-inputs label:has(input) { max-width: 140px; }
.chapter-scope-preview { margin: 8px 0 0; padding: 0; list-style: none; color: var(--ui-text-sub); }
.chapter-scope-preview li { display: flex; gap: 12px; border-bottom: 1px solid var(--ui-border-card); padding: 4px 0; overflow-wrap: anywhere; }
.chapter-scope-preview li span { min-width: 2ch; font-variant-numeric: tabular-nums; }
.chapter-scope-scan { align-items: center; margin: 6px 0; }
.chapter-scope-ocr summary { width: fit-content; color: var(--ui-text-sub); cursor: pointer; }
.chapter-scope-note { margin: 4px 0; color: var(--ui-text-sub); font-size: 12px; }
.chapter-scope-status, .chapter-scope-error { display: flex; align-items: flex-start; flex-wrap: wrap; gap: 6px; margin: 8px 0 0; line-height: 20px; }
.chapter-scope-status { color: var(--ui-text-sub); }
.chapter-scope-status > span { flex: 1; min-width: 0; }
.chapter-scope-status > i { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 20px; flex: 0 0 16px; font-size: 16px; line-height: 1; }
.chapter-scope-error { color: color-mix(in srgb, var(--error) 58%, var(--ui-text-main)); }
.chapter-scope-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--ui-border-card); }
.chapter-scope-footer .chapter-scope-note { margin-right: auto; }
.chapter-scope-link { display: inline-flex; align-items: center; gap: 5px; min-height: 29px; padding: 2px 4px; color: var(--chapter-selected-text); }
.chapter-scope-link:hover:not(:disabled) { text-decoration: underline; text-underline-offset: 3px; }
.chapter-scope-apply, .chapter-scope-secondary { min-height: 31px; padding: 4px 10px; border: 1px solid var(--ui-control-border); border-radius: var(--ui-radius-control, 8px); }
.chapter-scope-secondary:hover:not(:disabled) { background: var(--ui-fill-hover); }
.chapter-scope-apply { border-color: transparent; background: var(--ui-accent); color: var(--ui-on-accent); font-weight: 600; }
.chapter-scope-apply:hover:not(:disabled) { background: var(--ui-accent-hover); }
.chapter-scope-apply:active:not(:disabled) { background: var(--ui-accent-pressed); }
button:disabled, fieldset:disabled .chapter-scope-list, fieldset:disabled .chapter-scope-modes { opacity: .55; cursor: default; }
</style>
