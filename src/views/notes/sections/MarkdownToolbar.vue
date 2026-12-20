<script setup>
import { t } from '@/i18n'
const props = defineProps({
  isDark: { type: Boolean, default: true },
  compact: { type: Boolean, default: false },
  canUndo: { type: Boolean, default: false },
  canRedo: { type: Boolean, default: false },
})

const emit = defineEmits(['insert', 'undo', 'redo'])

const groups = computed(() => [
  [
    { type: 'h1', icon: 'ri-h-1', tip: t('knowledge.notes.sections.markdown-toolbar.heading') },
    { type: 'h2', icon: 'ri-h-2', tip: t('knowledge.notes.sections.markdown-toolbar.subheading') },
    { type: 'h3', icon: 'ri-h-3', tip: t('knowledge.notes.sections.markdown-toolbar.heading-3') },
    { type: 'h4', icon: 'ri-h-4', tip: t('knowledge.notes.sections.markdown-toolbar.heading-4') },
    { type: 'h5', icon: 'ri-h-5', tip: t('knowledge.notes.sections.markdown-toolbar.heading-5') },
    { type: 'h6', icon: 'ri-h-6', tip: t('knowledge.notes.sections.markdown-toolbar.heading-6') },
  ],
  [
    { type: 'bold', icon: 'ri-bold', tip: t('knowledge.notes.sections.markdown-toolbar.bold') },
    { type: 'italic', icon: 'ri-italic', tip: t('knowledge.notes.sections.markdown-toolbar.italic') },
    { type: 'strike', icon: 'ri-strikethrough', tip: t('knowledge.notes.sections.markdown-toolbar.strikethrough') },
  ],
  [
    { type: 'list', icon: 'ri-list-unordered', tip: t('knowledge.notes.sections.markdown-toolbar.bulleted-list') },
    { type: 'ordered-list', icon: 'ri-list-ordered', tip: t('knowledge.notes.sections.markdown-toolbar.numbered-list') },
    { type: 'task-list', icon: 'ri-list-check-3', tip: t('knowledge.notes.sections.markdown-toolbar.task-list') },
    { type: 'quote', icon: 'ri-double-quotes-l', tip: t('knowledge.notes.sections.markdown-toolbar.citations') },
  ],
  [
    { type: 'code', icon: 'ri-code-line', tip: t('knowledge.notes.sections.markdown-toolbar.inline-code') },
    { type: 'codeblock', icon: 'ri-code-s-slash-line', tip: t('knowledge.notes.sections.markdown-toolbar.code-block') },
    { type: 'link', icon: 'ri-link', tip: t('knowledge.notes.sections.markdown-toolbar.link') },
    { type: 'image', icon: 'ri-image-line', tip: t('knowledge.notes.sections.markdown-toolbar.image') },
    { type: 'table', icon: 'ri-table-2', tip: t('knowledge.notes.sections.markdown-toolbar.table') },
    { type: 'hr', icon: 'ri-separator', tip: t('knowledge.notes.sections.markdown-toolbar.horizontal-rule') },
    { type: 'formula', icon: 'ri-functions', tip: t('knowledge.notes.sections.markdown-toolbar.formula') },
  ],
])
</script>

<template>
  <div class="h-9 toolbar-strip flex items-center shrink-0 gap-0.5 px-2"
    :class="[isDark ? 'bg-d4 border-b border-bdr' : 'bg-l4 border-b border-bdrF']">
    <!-- Label slot (split mode) -->
    <slot name="label" />

    <!-- Undo / Redo group -->
    <div class="flex items-center">
      <button @click="emit('undo')" :disabled="!canUndo" :title="$t('knowledge.notes.sections.markdown-toolbar.reset')"
        class="tb-btn group"
        :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/8 disabled:text-wt-dim disabled:hover:bg-transparent' : 'text-lt-sub hover:text-lt-main hover:bg-black/6 disabled:text-lt-aux/40 disabled:hover:bg-transparent'">
        <i class="ri-arrow-go-back-line text-[14px]" />
        <span class="tb-tip" :class="isDark ? 'bg-d3 text-wt-main' : 'bg-l3 text-lt-main shadow-sm'">{{ $t('knowledge.notes.sections.markdown-toolbar.undo-z') }}</span>
      </button>
      <button @click="emit('redo')" :disabled="!canRedo" :title="$t('knowledge.notes.sections.markdown-toolbar.redo')"
        class="tb-btn group"
        :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/8 disabled:text-wt-dim disabled:hover:bg-transparent' : 'text-lt-sub hover:text-lt-main hover:bg-black/6 disabled:text-lt-aux/40 disabled:hover:bg-transparent'">
        <i class="ri-arrow-go-forward-line text-[14px]" />
        <span class="tb-tip" :class="isDark ? 'bg-d3 text-wt-main' : 'bg-l3 text-lt-main shadow-sm'">{{ $t('knowledge.notes.sections.markdown-toolbar.redo-z') }}</span>
      </button>
    </div>
    <div class="tb-sep" :class="isDark ? 'bg-wt-dim' : 'bg-lt-aux'" />

    <!-- Markdown groups -->
    <div class="flex items-center">
      <template v-for="(group, gi) in groups" :key="gi">
        <button v-for="item in group" :key="item.type" @click="emit('insert', item.type)" :title="item.tip" class="tb-btn group"
          :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/8' : 'text-lt-sub hover:text-lt-main hover:bg-black/6'">
          <i :class="[item.icon, 'text-[15px]']" />
          <span class="tb-tip" :class="isDark ? 'bg-d3 text-wt-main' : 'bg-l3 text-lt-main shadow-sm'">{{ item.tip }}</span>
        </button>
        <div v-if="gi < groups.length - 1" class="tb-sep" :class="isDark ? 'bg-wt-dim' : 'bg-lt-aux'" />
      </template>
    </div>

    <div class="flex-1 min-w-2" />
  </div>
</template>

<style scoped>
.toolbar-strip {
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: none;
}
.toolbar-strip::-webkit-scrollbar { display: none }
.tb-btn {
  width: 28px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
  cursor: pointer;
  transition: all 0.15s;
  position: relative;
}
.tb-btn:disabled { cursor: not-allowed }
.tb-sep {
  width: 1px;
  height: 14px;
  margin: 0 4px;
  opacity: 0.25;
}
.tb-tip {
  position: absolute;
  top: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  padding: 3px 7px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 500;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s;
  white-space: nowrap;
  z-index: 50;
}
.tb-btn:hover .tb-tip { opacity: 1 }
</style>
