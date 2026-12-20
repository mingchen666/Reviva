<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import MsModal from '@/components/MsModal/MsModal.vue'

const { t } = useI18n()

const props = defineProps({
  isDark: Boolean,
  confirmAction: Object,
})

const emit = defineEmits(['execute', 'cancel'])

const modalConfig = computed(() => {
  if (!props.confirmAction) return null
  const action = props.confirmAction
  const type = action.type

  if (type === 'restore') return {
    icon: 'ri-arrow-go-back-line',
    iconBg: props.isDark ? 'bg-brand-400/8' : 'bg-brand-50',
    iconColor: 'text-brand-400',
    title: t('recycleBin.confirm.restoreTitle'),
    body: action.name ? t('recycleBin.confirm.restoreNamed', { name: action.name }) : t('recycleBin.confirm.restoreItem'),
    confirmLabel: t('recycleBin.confirm.confirmRestore'),
    confirmClass: props.isDark ? 'bg-brand-400 text-d0 hover:bg-brand-500' : 'bg-brand-500 text-white hover:bg-brand-600',
  }

  if (type === 'restoreBatch') return {
    icon: 'ri-arrow-go-back-line',
    iconBg: props.isDark ? 'bg-brand-400/8' : 'bg-brand-50',
    iconColor: 'text-brand-400',
    title: t('recycleBin.confirm.restoreBatchTitle'),
    body: t('recycleBin.confirm.restoreBatch', { count: action.target?.length || 0 }),
    confirmLabel: t('recycleBin.confirm.confirmRestore'),
    confirmClass: props.isDark ? 'bg-brand-400 text-d0 hover:bg-brand-500' : 'bg-brand-500 text-white hover:bg-brand-600',
  }

  if (type === 'delete') return {
    icon: 'ri-delete-bin-line',
    iconBg: props.isDark ? 'bg-red-400/8' : 'bg-red-50',
    iconColor: 'text-red-400',
    title: t('recycleBin.confirm.deleteTitle'),
    body: action.name ? t('recycleBin.confirm.deleteNamed', { name: action.name }) : t('recycleBin.confirm.deleteItem'),
    confirmLabel: t('recycleBin.confirm.confirmDelete'),
    confirmClass: 'bg-red-500 text-white hover:bg-red-600',
  }

  if (type === 'deleteBatch') return {
    icon: 'ri-delete-bin-line',
    iconBg: props.isDark ? 'bg-red-400/8' : 'bg-red-50',
    iconColor: 'text-red-400',
    title: t('recycleBin.confirm.deleteBatchTitle'),
    body: t('recycleBin.confirm.deleteBatch', { count: action.target?.length || 0 }),
    confirmLabel: t('recycleBin.confirm.confirmDelete'),
    confirmClass: 'bg-red-500 text-white hover:bg-red-600',
  }

  if (type === 'empty') return {
    icon: 'ri-delete-bin-line',
    iconBg: props.isDark ? 'bg-red-400/8' : 'bg-red-50',
    iconColor: 'text-red-400',
    title: t('recycleBin.confirm.emptyTitle'),
    body: t('recycleBin.confirm.empty'),
    confirmLabel: t('recycleBin.empty'),
    confirmClass: 'bg-red-500 text-white hover:bg-red-600',
  }

  return null
})

const showModal = computed({
  get: () => props.confirmAction !== null,
  set: (val) => { if (!val) emit('cancel') },
})
</script>

<template>
  <!-- Only mount MsModal when it's actually needed — avoids Teleport cleanup issues on route change -->
  <MsModal v-if="confirmAction !== null" v-model:show="showModal" :width="360" :show-footer="true">
    <template #header>
      <div class="flex items-center gap-2.5">
        <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="modalConfig?.iconBg">
          <i :class="[modalConfig?.icon, modalConfig?.iconColor]" class="text-[16px]" />
        </div>
        <span class="text-[13px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ modalConfig?.title }}</span>
      </div>
    </template>

    <div>
      <p class="text-[12px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ modalConfig?.body }}</p>
    </div>

    <template #footer="{ close }">
      <button @click="close()" class="px-4 py-2 rounded-lg text-[11px] font-medium transition-colors"
        :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ t('recycleBin.confirm.cancel') }}</button>
      <button @click="emit('execute'); close()" class="px-4 py-2 rounded-lg text-[11px] font-medium transition-colors"
        :class="modalConfig?.confirmClass">{{ modalConfig?.confirmLabel }}</button>
    </template>
  </MsModal>
</template>
