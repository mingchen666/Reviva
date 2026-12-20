<script setup>
import { computed, ref } from 'vue'
import { useAppStore } from '@/stores/app'
import { useWechatBotStore } from '@/stores/wechatBot'
import { useMessage } from '@/components/MsMessage/useMessage'
import { useMessageBox } from '@/components/MsMessageBox/useMessageBox'
import { useI18n } from 'vue-i18n'
const { t, locale } = useI18n()
const appStore = useAppStore()
const botStore = useWechatBotStore()
const msg = useMessage()
const mbox = useMessageBox()
const isDark = computed(() => appStore.isDark)
const isEnglish = computed(() => locale.value === 'en')
const filter = ref('all')
const chips = computed(() => ['all', 'inbound', 'outbound', 'text', 'image', 'file', 'voice'].map(key => ({ key, label: t(`wechat.log.${key}`) })))
const log = computed(() => {
  const f = filter.value
  const all = botStore.messageLog
  if (f === 'all') return all
  if (f === 'inbound' || f === 'outbound') return all.filter(m => m.direction === f)
  if (f === 'file') return all.filter(m => m.type === 'file' || m.type === 'file-imported')
  return all.filter(m => m.type === f)
})
async function clearLog() {
  const confirmed = await mbox.confirm({
    title: t('wechat.log.clearTitle'),
    subtitle: t('wechat.log.clearSubtitle'),
    message: t('wechat.log.clearWarning'),
    variant: 'warning', confirmText: t('wechat.log.clear'), cancelText: t('common.cancel'),
  })
  if (!confirmed) return
  botStore.clearMessageLog()
  msg.success(t('wechat.log.cleared'))
}
</script>
<template>
  <div class="max-w-5xl mx-auto px-6 py-5 space-y-3">
    <div class="flex gap-1.5 items-center" :class="isEnglish ? 'flex-wrap' : ''">
      <button v-for="c in chips" :key="c.key" class="px-3 py-1 rounded-md text-[13.5px] font-medium transition" :class="filter === c.key ? (isDark ? 'bg-white/12 text-wt-main' : 'bg-l4 text-lt-main') : (isDark ? 'text-wt-aux hover:bg-white/4' : 'text-lt-aux hover:bg-l4')" @click="filter = c.key">{{ c.label }}</button>
      <button class="ml-auto h-7 px-2.5 rounded-lg text-[13.5px]" :class="isDark ? 'text-red-400 hover:bg-red-400/10' : 'text-red-500 hover:bg-red-50'" @click="clearLog"><i class="ri-delete-bin-line mr-1" />{{ t('wechat.log.clear') }}</button>
    </div>
    <div class="rounded-xl overflow-hidden" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
      <div class="flex items-center gap-2 px-0 pt-4 pb-2.5"><i class="ri-history-line text-[15px] text-brand-400" /><span class="text-[13px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('wechat.log.title') }}</span><span class="ml-2 text-[11px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ t('wechat.log.count', { count: log.length }) }}</span></div>
      <div class="px-5 pb-4 space-y-0.5">
        <template v-if="log.length">
          <div v-for="(m, i) in log" :key="i" class="flex items-center gap-3 px-2.5 py-2 text-[12px] border-t" :class="isDark ? 'border-d4 hover:bg-d3/30' : 'border-bdrF hover:bg-l3/30'">
            <i :class="[m.direction === 'inbound' ? 'ri-arrow-right-line' : 'ri-arrow-left-line', 'text-[14px]', m.direction === 'inbound' ? (isDark ? 'text-blue-400' : 'text-blue-500') : (isDark ? 'text-brand-400' : 'text-brand-500')]" />
            <span class="text-[10.5px] w-10 shrink-0 tabular-nums" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ m.time || '' }}</span>
            <span class="flex-1 truncate" :class="[isDark ? 'text-wt-sub' : 'text-lt-sub', isEnglish ? 'min-w-0' : '']" :tabindex="isEnglish ? 0 : undefined" :title="isEnglish ? m.content : undefined">{{ m.content }}</span>
            <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0" :class="isDark ? 'bg-white/5 text-wt-dim' : 'bg-l4 text-lt-aux'">{{ m.type }}</span>
          </div>
        </template>
        <div v-else class="text-center py-8"><i class="ri-history-line text-[28px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" /><div class="text-[12px] mt-2" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ botStore.messageLog.length ? t('wechat.log.noMatch') : t('wechat.log.empty') }}</div></div>
      </div>
    </div>
  </div>
</template>
