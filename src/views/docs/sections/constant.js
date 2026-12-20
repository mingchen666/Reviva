import { computed } from 'vue'
import { t } from '@/i18n'
export const webProviderVisuals = {
  jina: {
    icon: 'jina',
    raster: true,
    descKey: 'knowledge.docs.sections.constant.lightweight-web-reader-for-articles-and-public-pages',
    dark: 'bg-cyan-400/12 text-cyan-300',
    light: 'bg-cyan-50 text-cyan-600',
    badge: 'text-cyan-500 bg-cyan-400/10'
  },
  firecrawl: {
    icon: 'firecrawl',
    raster: true,
    descKey: 'knowledge.docs.sections.constant.structured-web-scraping-with-markdown-and-html-support',
    dark: 'bg-orange-400/12 text-orange-300',
    light: 'bg-orange-50 text-orange-600',
    badge: 'text-orange-500 bg-orange-400/10'
  },
  tavily: {
    icon: 'tavily',
    descKey: 'knowledge.docs.sections.constant.fast-content-extraction-for-importing-web-pages-as-mar',
    dark: 'bg-emerald-400/12 text-emerald-300',
    light: 'bg-emerald-50 text-emerald-600',
    badge: 'text-emerald-500 bg-emerald-400/10'
  }
};

export const pdfEngineOptions = computed(() => [
  {
    value: 'auto',
    icon: 'ri-magic-line',
    title: t('knowledge.docs.sections.constant.automatic'),
    desc: t('knowledge.docs.sections.constant.read-text-locally-when-possible-use-ocr-for-scans-imag')
  },
  {
    value: 'local_fast',
    icon: 'ri-flashlight-line',
    title: t('knowledge.docs.sections.constant.fast-local'),
    desc: t('knowledge.docs.sections.constant.for-text-based-pdfs-fast-with-no-ocr-service-usage')
  },
  {
    value: 'document_intelligent',
    icon: 'ri-scan-2-line',
    title: t('knowledge.docs.sections.constant.intelligent-document-processing'),
    desc: t('knowledge.docs.sections.constant.for-scans-complex-tables-and-image-pages-uses-an-ocr-s')
  }
]);

export const uploadActionOptions = computed(() => [
  {
    value: 'ask',
    icon: 'ri-question-answer-line',
    title: t('knowledge.docs.sections.constant.ask-each-time'),
    desc: t('knowledge.docs.sections.constant.choose-how-to-process-each-pdf-after-upload')
  },
  {
    value: 'preflight',
    icon: 'ri-speed-line',
    title: t('knowledge.docs.sections.constant.quick-preflight-only'),
    desc: t('knowledge.docs.sections.constant.reads-page-count-text-coverage-and-whether-ocr-is-need')
  },
  {
    value: 'full',
    icon: 'ri-loop-right-line',
    title: t('knowledge.docs.sections.constant.process-in-the-background-using-the-default-strategy'),
    desc: t('knowledge.docs.sections.constant.automatically-preflight-or-process-using-the-default-s')
  },
  {
    value: 'none',
    icon: 'ri-pause-circle-line',
    title: t('knowledge.docs.sections.constant.do-not-process-automatically'),
    desc: t('knowledge.docs.sections.constant.save-the-file-only-process-it-manually-when-needed')
  }
]);

export const largePdfOptions = computed(() => [
  {
    value: 'adaptive',
    icon: 'ri-route-line',
    title: t('knowledge.docs.sections.constant.select-relevant-pages-based-on-the-question'),
    desc: t('knowledge.docs.sections.constant.during-conversations-read-pages-relevant-to-the-questi')
  },
  {
    value: 'full_document',
    icon: 'ri-database-2-line',
    title: t('knowledge.docs.sections.constant.prefer-the-full-text-cache'),
    desc: t('knowledge.docs.sections.constant.reuse-the-markdown-cache-when-a-full-text-result-alrea')
  }
]);

export const fallbackOptions = computed(() => [
  {
    value: 'ocr_provider',
    icon: 'ri-cloud-line',
    title: t('knowledge.docs.sections.constant.use-an-ocr-provider'),
    desc: t('knowledge.docs.sections.constant.recommended-for-most-users-no-python-setup-required')
  },
  {
    value: 'prompt',
    icon: 'ri-question-line',
    title: t('knowledge.docs.sections.constant.ask-before-switching'),
    desc: t('knowledge.docs.sections.constant.let-the-user-choose-whether-to-use-an-ocr-provider')
  },
  {
    value: 'error',
    icon: 'ri-error-warning-line',
    title: t('knowledge.docs.sections.constant.return-an-error'),
    desc: t('knowledge.docs.sections.constant.for-workflows-that-only-allow-local-parsing')
  }
]);

export const mediaActionOptions = computed(() => [
  {
    value: 'ask',
    icon: 'ri-question-answer-line',
    title: t('knowledge.docs.sections.constant.ask-before-processing'),
    desc: t('knowledge.docs.sections.constant.register-media-after-upload-then-ask-before-transcript')
  },
  {
    value: 'low_cost_auto',
    icon: 'ri-play-circle-line',
    title: t('knowledge.docs.sections.constant.start-processing-automatically'),
    desc: t('knowledge.docs.sections.constant.start-the-selected-processing-plan-after-upload-speech')
  },
  {
    value: 'manual',
    icon: 'ri-pause-circle-line',
    title: t('knowledge.docs.sections.constant.process-manually-later'),
    desc: t('knowledge.docs.sections.constant.register-media-after-upload-without-creating-a-process')
  }
]);

export const mediaPresetOptions = computed(() => [
  {
    value: 'subtitle_first',
    icon: 'ri-closed-captioning-line',
    title: t('knowledge.docs.sections.constant.subtitle-first-processing'),
    desc: t('knowledge.docs.sections.constant.prefer-external-platform-or-embedded-subtitles-transcr')
  },
  {
    value: 'standard',
    icon: 'ri-movie-2-line',
    title: t('knowledge.docs.sections.constant.standard-media-processing'),
    desc: t('knowledge.docs.sections.constant.for-course-videos-meeting-recordings-and-other-media')
  },
  {
    value: 'transcript_only',
    icon: 'ri-file-text-line',
    title: t('knowledge.docs.sections.constant.transcribe-only'),
    desc: t('knowledge.docs.sections.constant.generate-a-transcript-and-timestamps-only-to-reduce-st')
  },
  {
    value: 'keyframe_enhanced',
    icon: 'ri-gallery-view-2',
    title: t('knowledge.docs.sections.constant.enhanced-with-keyframes'),
    desc: t('knowledge.docs.sections.constant.add-a-limited-number-of-video-frames-to-the-transcript')
  },
  {
    value: 'local_private',
    icon: 'ri-shield-keyhole-line',
    title: t('knowledge.docs.sections.constant.private-local-processing'),
    desc: t('knowledge.docs.sections.constant.use-local-ffmpeg-and-asr-only-media-is-not-uploaded')
  }
]);

export const mediaLanguageOptions = computed(() => [
  {
    value: 'auto',
    icon: 'ri-translate-2',
    title: t('knowledge.docs.sections.constant.detect-automatically'),
    desc: t('knowledge.docs.sections.constant.prefer-the-system-language-and-the-default-subtitle-tr')
  },
  {
    value: 'zh',
    icon: 'ri-translate-2',
    title: t('knowledge.docs.sections.constant.chinese'),
    desc: t('knowledge.docs.sections.constant.prefer-chinese-human-created-subtitles-then-automatic')
  },
  { value: 'en', icon: 'ri-translate-2', title: t('knowledge.docs.sections.constant.english'), desc: t('knowledge.docs.sections.constant.prefer-english-subtitles-and-transcripts') },
  { value: 'ja', icon: 'ri-translate-2', title: t('knowledge.docs.sections.constant.japanese'), desc: t('knowledge.docs.sections.constant.prefer-japanese-subtitles-and-transcripts') }
]);

export function fileIcon(name, isDir) {
  if (isDir) return 'ri-folder-3-line'
  const ext = name.split('.').pop().toLowerCase()
  const map = {
    pdf: 'ri-file-pdf-2-line',
    md: 'ri-markdown-line',
    markdown: 'ri-markdown-line',
    docx: 'ri-file-word-2-line',
    doc: 'ri-file-word-2-line',
    txt: 'ri-file-text-line',
    xlsx: 'ri-file-excel-2-line',
    xls: 'ri-file-excel-2-line',
    pptx: 'ri-file-ppt-2-line',
    ppt: 'ri-file-ppt-2-line',
    png: 'ri-image-line',
    jpg: 'ri-image-line',
    jpeg: 'ri-image-line',
    gif: 'ri-image-line',
    svg: 'ri-image-line',
    webp: 'ri-image-line',
    zip: 'ri-file-zip-line',
    rar: 'ri-file-zip-line',
    '7z': 'ri-file-zip-line',
    mp4: 'ri-movie-line',
    mp3: 'ri-music-line',
    wav: 'ri-music-line',
    csv: 'ri-file-text-line',
    json: 'ri-code-line',
    html: 'ri-html5-fill',
    htm: 'ri-html5-fill',
    js: 'ri-code-line',
    py: 'ri-code-line',
    java: 'ri-code-line',
    cpp: 'ri-code-line',
    avi: 'ri-movie-line',
    mkv: 'ri-movie-line',
    mov: 'ri-movie-line',
    webm: 'ri-movie-line',
    flv: 'ri-movie-line',
    wmv: 'ri-movie-line',
    flac: 'ri-music-line',
    aac: 'ri-music-line',
    ogg: 'ri-music-line',
    wma: 'ri-music-line',
    m4a: 'ri-music-line',
  }
  return map[ext] || 'ri-file-line'
}

export function fileIconColor(name, isDir,isDark=false) {
  if (isDir) return isDark ? 'text-amber-400' : 'text-amber-500'
  const ext = name.split('.').pop().toLowerCase()
  const map = {
    pdf: 'text-red-400',
    md: 'text-emerald-400',
    docx: 'text-blue-400',
    xlsx: 'text-emerald-400',
    pptx: 'text-orange-400',
    png: 'text-pink-400',
    jpg: 'text-pink-400',
    zip: 'text-yellow-400',
    mp4: 'text-purple-400',
    html: 'text-orange-400',
    htm: 'text-orange-400',
    // 🎬 视频
    avi: 'text-purple-400',
    mkv: 'text-purple-400',
    mov: 'text-purple-400',
    webm: 'text-purple-400',
    flv: 'text-purple-400',
    wmv: 'text-purple-400',
    // 🎵 音频
    flac: 'text-cyan-400',
    aac: 'text-cyan-400',
    ogg: 'text-cyan-400',
    wma: 'text-cyan-400',
    m4a: 'text-cyan-400',
  }
  return map[ext] || (isDark ? 'text-wt-aux' : 'text-lt-aux')
}
