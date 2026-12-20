<script setup>
import { t } from '@/i18n'
import MsModal from '@/components/MsModal/MsModal.vue'

defineProps({
  show: Boolean,
  isDark: Boolean,
  item: { type: Object, default: null },
})

const emit = defineEmits(['update:show', 'confirm'])

function confirm(item, close) {
  emit('confirm', item)
  close()
}
</script>

<template>
  <MsModal v-if="item" :show="show" :width="360" :show-footer="true" @update:show="emit('update:show', $event)">
    <template #header>
      <div class="flex items-center gap-2.5">
        <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-red-400/8' : 'bg-red-50'">
          <i class="ri-delete-bin-line text-[16px] text-red-400" />
        </div>
        <span class="text-[13px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ $t('knowledge.docs.sections.docs-delete-confirm-modal.confirm-deletion') }}</span>
      </div>
    </template>

    <p class="text-[12px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
      {{ $t('knowledge.docs.sections.docs-delete-confirm-modal.delete') }}{{ item.name }}」{{ item.isDirectory ? t('knowledge.docs.sections.docs-delete-confirm-modal.and-all-its-contents') : '' }}{{ $t('knowledge.docs.sections.docs-delete-confirm-modal.the-file-will-be-moved-to-the-recycle-bin-where-it-can') }}
    </p>

    <template #footer="{ close }">
      <button @click="close()" class="px-4 py-2 rounded-lg text-[11px] font-medium transition-colors" :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ $t('knowledge.docs.sections.docs-delete-confirm-modal.cancel') }}</button>
      <button @click="confirm(item, close)" class="px-4 py-2 rounded-lg text-[11px] font-medium bg-red-500 text-white hover:bg-red-600">{{ $t('knowledge.docs.sections.docs-delete-confirm-modal.move-to-recycle-bin') }}</button>
    </template>
  </MsModal>
</template>
