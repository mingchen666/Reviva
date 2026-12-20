<script setup>
import { computed, ref } from 'vue'
import { useAppStore } from '@/stores/app'
import { useI18n } from 'vue-i18n'
const appStore = useAppStore()
const { t, locale } = useI18n()
const isDark = computed(() => appStore.isDark)
const isEnglish = computed(() => locale.value === 'en')
const openFaqIndex = ref(0)
const stepKeys = ['connection', 'agent', 'message', 'files']
const steps = computed(() => stepKeys.map(key => [t(`wechat.help.steps.${key}.title`), t(`wechat.help.steps.${key}.description`)]))
const cmds = computed(() => [
  { c: '/help', d: t('wechat.help.commands.help') },
  { c: '/new', d: t('wechat.help.commands.new') },
  { c: '/clear', d: t('wechat.help.commands.clear') },
  { c: '/agent', d: t('wechat.help.commands.agentList') },
  { c: '/agent <名称>', d: t('wechat.help.commands.agentSwitch') },
  { c: '/status', d: t('wechat.help.commands.status') },
  { c: '/files', d: t('wechat.help.commands.files') },
  { c: '/doc <文件名>', d: t('wechat.help.commands.doc') },
])
const types = computed(() => ['text', 'image', 'file', 'voice', 'link'].map((key, index) => ({ i: ['ri-font-line', 'ri-image-line', 'ri-file-3-line', 'ri-mic-line', 'ri-link'][index], t: t(`wechat.help.typeNames.${key}`) })))
const faqKeys = ['expiry', 'restart', 'batching', 'typing', 'images', 'groups']
const faqs = computed(() => faqKeys.map((key, index) => ({ q: t(`wechat.help.faqs.${key}.question`), a: t(`wechat.help.faqs.${key}.answer`), open: openFaqIndex.value === index })))
function toggleFaq(index) { openFaqIndex.value = openFaqIndex.value === index ? -1 : index }
</script>
<template>
  <div class="max-w-5xl mx-auto px-5 space-y-4">
    <div class="rounded-xl p-5" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
      <div class="flex items-center gap-2 mb-3"><i class="ri-rocket-line text-[16.5px] text-brand-400" /><span class="text-[14.5px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('wechat.help.quickStart') }}</span></div>
      <div class="grid grid-cols-2 gap-2.5">
        <div v-for="(s, index) in steps" :key="index" class="flex items-center gap-2.5 px-3 py-2.5 rounded-md" :class="isDark ? 'bg-d0 border border-d4' : 'bg-l3 border border-bdrF'">
          <div class="w-5 h-5 rounded-full bg-brand-500 text-white text-[11.5px] font-semibold flex items-center justify-center shrink-0">{{ index + 1 }}</div>
          <div class="min-w-0">
            <div class="text-[13.5px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ s[0] }}</div>
            <div class="text-[12.5px]" :class="[isDark ? 'text-wt-aux' : 'text-lt-aux', isEnglish ? 'whitespace-normal break-words leading-snug' : 'truncate']">{{ s[1] }}</div>
          </div>
        </div>
      </div>
      <div class="mt-4 pt-4 border-t" :class="isDark ? 'border-d4' : 'border-bdrF'">
        <div class="text-[12.5px] font-semibold mb-2" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('wechat.help.firstReply') }}</div>
        <div class="rounded-md p-3.5" :class="isDark ? 'bg-d3' : 'bg-l3'">
          <div class="text-[13.5px] leading-relaxed" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('wechat.help.replyPreview') }}</div>
        </div>
        <div class="text-[13px] mt-2" :class="[isDark ? 'text-wt-aux' : 'text-lt-aux', isEnglish ? 'break-words' : '']">{{ t('wechat.help.replyHelp') }}</div>
      </div>
    </div>
    <div class="rounded-xl overflow-hidden" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
      <div class="flex items-center gap-2 px-5 pt-4 pb-2.5"><i class="ri-terminal-line text-[16.5px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'" /><span class="text-[14.5px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('wechat.help.commandsTitle') }}</span></div>
      <div class="px-5 pb-4">
        <table class="w-full" style="border-collapse:collapse">
          <thead>
            <tr :class="isDark ? 'bg-d0' : 'bg-l4'">
              <th class="text-[12.5px] font-semibold text-left w-[140px] px-3 py-2.5 border border-solid border-bdrF" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('wechat.help.command') }}</th>
              <th class="text-[12.5px] font-semibold text-left px-3 py-2.5 border border-solid border-bdrF" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t('wechat.help.description') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="cmd in cmds" :key="cmd.c">
              <td class="px-3 py-2.5 border border-solid border-bdrF"><code class="font-mono text-[14px] text-brand-400 font-semibold">{{ cmd.c }}</code></td>
              <td class="text-[13px] leading-relaxed px-3 py-2.5 border border-solid border-bdrF" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ cmd.d }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <div class="rounded-xl p-5" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
      <div class="flex items-center gap-2 mb-3"><i class="ri-mail-line text-[16.5px] text-blue-400" /><span class="text-[14.5px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('wechat.help.types') }}</span></div>
      <div class="flex gap-2 flex-wrap">
        <span v-for="t in types" :key="t.t" class="flex items-center gap-1.5 text-[13px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'"><i :class="[t.i, 'text-[15.5px]', isDark ? 'text-blue-400' : 'text-blue-500']" /><span class="text-[13px]" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ t.t }}</span></span>
      </div>
    </div>
    <div class="rounded-xl p-5" :class="isDark ? 'bg-d2 border border-bdr' : 'bg-l2 border border-bdrF'">
      <div class="flex items-center gap-2 mb-3"><i class="ri-question-line text-[16.5px] text-amber-400" /><span class="text-[14.5px] font-semibold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ t('wechat.help.faq') }}</span></div>
      <div class="space-y-2">
        <div v-for="(f, i) in faqs" :key="i" class="rounded-md border transition-colors" :class="isDark ? 'border-d4 hover:border-bdr' : 'border-bdrF hover:border-brand-400'">
          <div class="flex items-center gap-2.5 px-3 py-2.5 cursor-pointer" role="button" tabindex="0" @click="toggleFaq(i)" @keydown.enter="toggleFaq(i)" @keydown.space.prevent="toggleFaq(i)">
            <i class="ri-arrow-right-s-line text-[15.5px] shrink-0 transition-transform duration-200" :class="[(isDark ? 'text-wt-aux' : 'text-lt-aux'), f.open ? 'rotate-90' : '' ]" />
            <span class="flex-1 text-[14px] font-medium" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ f.q }}</span>
          </div>
          <div v-show="f.open" class="pl-9 pr-3 pb-3 text-[13px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ f.a }}</div>
        </div>
      </div>
    </div>
  </div>
</template>
