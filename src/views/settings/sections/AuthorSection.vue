<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAppStore } from '@/stores/app';
import logoUrl from '@/assets/logo-light.png';
import { getAppVersion } from '@/utils/tools';
import { useMessage } from '@/components/MsMessage/useMessage';

const appVersion = getAppVersion();
const appStore = useAppStore();
const isDark = computed(() => appStore.isDark);
const { t, tm, locale } = useI18n({ useScope: 'global' });
const copy = (key, params) => t(`settings.author.${key}`, params);
const isEnglish = computed(() => locale.value === 'en');
const msg = useMessage();
const qqGroupNumber = '1131466242';
const mobilePreviewUrl = 'https://www.reviva.cn/mobile-preview';

const author = {
  name: copy('author.name'),
  email: '1906837163@qq.com',
};

const focus = computed(() => [
  { key: 'agentDriven', tone: 'brand' },
  { key: 'localFirst', tone: 'purple' },
  { key: 'visualLearning', tone: 'emerald' },
  { key: 'knowledgeOverTime', tone: 'amber' },
].map(item => ({ ...item, text: copy(`focus.${item.key}`) })));

const social = computed(() => [
  { key: 'feedback', icon: 'ri-feedback-line', url: 'https://github.com/mingchen666/Reviva/issues', color: 'brand', svg: false },
  { key: 'github', icon: 'ri-github-fill', url: 'https://github.com/mingchen666/Reviva', color: 'brand', svg: false },
  { key: 'qq', icon: 'ri-group-line', url: 'https://github.com/mingchen666/Reviva/raw/main/readme-assets/qq-group.jpg', color: 'emerald', svg: false },
  { key: 'douyin', icon: 'ri-tiktok-line', url: 'https://v.douyin.com/W5RneZFGXRw/', color: 'tiktok', svg: false },
  { key: 'bilibili', icon: 'ri-bilibili-line', url: '', color: 'pink', svg: false },
].map(item => ({
  ...item,
  name: copy(`social.${item.key}`),
  value: item.key === 'qq' ? '' : copy(`social.values.${item.key}`),
})));

const intent = computed(() => [
  {
    key: 'materials',
    icon: 'ri-book-open-line',
    num: '01',
    color: 'brand',
  },
  {
    key: 'mastery',
    icon: 'ri-mind-map',
    num: '02',
    color: 'purple',
  },
  {
    key: 'outputs',
    icon: 'ri-rocket-line',
    num: '03',
    color: 'emerald',
  },
].map(item => ({
  ...item,
  title: copy(`intent.${item.key}.title`),
  desc: copy(`intent.${item.key}.description`),
})));

const focusAreas = computed(() => [
  {
    key: 'agents',
    icon: 'ri-robot-2-line',
    color: 'brand',
  },
  {
    key: 'knowledge',
    icon: 'ri-database-2-line',
    color: 'purple',
  },
  {
    key: 'learning',
    icon: 'ri-palette-line',
    color: 'emerald',
  },
].map(item => ({
  ...item,
  title: copy(`areas.${item.key}.title`),
  items: tm(`settings.author.areas.${item.key}.items`),
})));

const milestones = computed(() => [
  {
    key: 'start',
    icon: 'ri-seedling-line',
    color: 'brand',
  },
  {
    key: 'release',
    icon: 'ri-rocket-line',
    color: 'emerald',
  },
  {
    key: 'ongoing',
    icon: 'ri-road-map-line',
    color: 'purple',
  },
].map(item => ({
  ...item,
  phase: copy(`milestones.${item.key}.phase`),
  title: copy(`milestones.${item.key}.title`),
  desc: copy(`milestones.${item.key}.description`),
})));

const stats = computed(() => [
  { key: 'releaseStatus', value: copy('stats.stable'), icon: 'ri-shield-check-line', iconColor: 'text-emerald-400' },
  { key: 'mobile', value: copy('stats.mobileValue'), icon: 'ri-smartphone-line', iconColor: 'text-brand-400', url: mobilePreviewUrl },
  { key: 'version', value: `v${appVersion}`, icon: 'ri-code-s-slash-line', iconColor: 'text-brand-400' },
  { key: 'platforms', value: 'Windows / macOS / Linux', icon: 'ri-computer-line', iconColor: 'text-purple-400' },
  { key: 'license', value: copy('stats.licenseValue'), icon: 'ri-open-source-line', iconColor: 'text-amber-400' },
].map(item => ({ ...item, label: copy(`stats.${item.key}`) })));

/* ── 工具函数 ── */
function open(url) {
  if (!url) return;
  if (window.electronAPI?.openExternal) {
    window.electronAPI.openExternal(url).catch(console.error);
  } else if (/^mailto:/i.test(url)) {
    window.location.href = url;
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

function copyQQGroup() {
  navigator.clipboard?.writeText(qqGroupNumber).then(() => msg.success(copy('feedback.copied'))).catch(() => {});
}

function toneClass(tone) {
  const dark = {
    brand: 'bg-brand-400/10 text-brand-400 border-brand-400/20',
    purple: 'bg-purple-400/10 text-purple-400 border-purple-400/20',
    emerald: 'bg-emerald-400/10 text-emerald-400 border-emerald-400/20',
    amber: 'bg-amber-400/10 text-amber-400 border-amber-400/20',
  };
  const light = {
    brand: 'bg-brand-50 text-brand-600 border-brand-100',
    purple: 'bg-purple-50 text-purple-600 border-purple-100',
    emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
  };
  return (isDark.value ? dark : light)[tone] || dark.brand;
}

function toneText(tone) {
  const dark = { brand: 'text-brand-400', purple: 'text-purple-400', emerald: 'text-emerald-400', amber: 'text-amber-400' };
  const light = { brand: 'text-brand-600', purple: 'text-purple-600', emerald: 'text-emerald-600', amber: 'text-amber-600' };
  return (isDark.value ? dark : light)[tone] || dark.brand;
}

function socialIconStyle(color) {
  const dark = { brand: 'text-brand-400', tiktok: 'text-white', red: 'text-red-400', pink: 'text-pink-400', emerald: 'text-emerald-400' };
  const light = { brand: 'text-brand-600', tiktok: 'text-gray-800', red: 'text-red-600', pink: 'text-pink-600', emerald: 'text-emerald-600' };
  return (isDark.value ? dark : light)[color] || dark.brand;
}
</script>

<template>
  <div class="author-page max-w-5xl mx-auto px-6 lg:px-8 py-6 space-y-5" :class="{ 'author-english-layout': isEnglish }">

    <!-- ═══ Author Hero ═══ -->
    <div
      class="rounded-xl p-5 overflow-hidden relative"
      :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'"
    >
      <div class="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-brand-400 via-purple-500 to-emerald-400" />

      <div class="flex items-start gap-4 pt-1">
        <div class="w-16 h-16 rounded-2xl overflow-hidden shrink-0">
          <img :src="logoUrl" alt="" class="w-16 h-16 rounded-2xl" />
        </div>

        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2 flex-wrap mb-1">
            <h2 class="text-[21px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">
              {{ author.name }}
            </h2>
            <span class="ctx-pill border" :class="toneClass('purple')">{{ copy('author.badge') }}</span>
          </div>
          <p class="text-[12px] mb-3 font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
            {{ copy('author.role') }}
          </p>

          <div class="flex items-center gap-3 text-[11px] mb-3" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
            <a
              @click.prevent="open(`mailto:${author.email}`)"
              class="flex items-center gap-1 hover:underline cursor-pointer"
            >
              <i class="ri-mail-line text-[12px]" />
              {{ author.email }}
            </a>
          </div>

          <!-- 理念：稍大稍重 -->
          <p class="text-[13px] leading-relaxed font-medium mb-1.5" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
            {{ copy('author.bio') }}
          </p>
          <!-- 产品简介：辅助色、控行宽 -->
          <p class="text-[12px] leading-relaxed mb-3 max-w-xl" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
            {{ copy('author.bioExtra') }}
          </p>

          <div class="flex flex-wrap gap-1.5">
            <span
              v-for="tag in focus"
              :key="tag.key"
              class="ctx-pill border"
              :class="toneClass(tag.tone)"
            >
              {{ tag.text }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- ═══ 设计意图 ═══ -->
    <div
      class="rounded-xl p-4"
      :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'"
    >
      <div class="flex items-center gap-2 mb-4">
        <i class="ri-lightbulb-flash-line text-brand-400 text-[14px]" />
        <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('intent.title') }}</span>
        <span class="ml-auto text-[10px] tracking-wide" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
          {{ copy('intent.journey') }}
        </span>
      </div>

      <div class="author-intent-grid grid grid-cols-3 gap-3">
        <div
          v-for="item in intent"
          :key="item.key"
          class="rounded-lg p-3.5"
          :class="isDark ? 'bg-d0' : 'bg-l2'"
        >
          <div class="flex items-center justify-between mb-2.5">
            <i :class="[item.icon, 'text-[18px]', toneText(item.color)]" />
            <span class="text-[12.5px] font-mono font-bold" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
              {{ item.num }}
            </span>
          </div>
          <h4 class="text-[13px] font-bold mb-1.5" :class="isDark ? 'text-wt-main' : 'text-lt-main'">
            {{ item.title }}
          </h4>
          <p class="text-[11px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
            {{ item.desc }}
          </p>
        </div>
      </div>
    </div>

    <!-- ═══ 产品状态 + 联系方式 ═══ -->
    <div class="author-detail-grid grid grid-cols-2 gap-4">
      <div
        class="rounded-xl p-4"
        :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'"
      >
        <div class="flex items-center gap-2 mb-3">
          <i class="ri-bar-chart-box-line text-brand-400 text-[16px]" />
          <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('sections.status') }}</span>
        </div>
        <div class="space-y-2">
          <div
            v-for="stat in stats"
            :key="stat.label"
            class="flex items-center gap-3 rounded-lg px-3 py-2.5"
            :class="[
              stat.url ? 'cursor-pointer transition-colors' : '',
              stat.url
                ? isDark
                  ? 'bg-d0 hover:bg-brand-400/10'
                  : 'bg-l2 hover:bg-brand-50'
                : isDark
                  ? 'bg-d0'
                  : 'bg-l2'
            ]"
            @click="stat.url && open(stat.url)"
          >
            <i :class="[stat.icon, 'text-[16px]', stat.iconColor]" />
            <div class="flex-1 min-w-0">
              <span class="block text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
                {{ stat.label }}
              </span>
              <span
                class="flex items-center gap-1 text-[12px] font-bold"
                :class="isDark ? 'text-wt-main' : 'text-lt-main'"
              >
                {{ stat.value }}
                <i
                  v-if="stat.url"
                  class="ri-arrow-right-up-line text-[10px] text-brand-400"
                />
              </span>
            </div>
          </div>
        </div>
      </div>

      <div
        class="rounded-xl p-4"
        :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'"
      >
        <div class="flex items-center gap-2 mb-1">
          <i class="ri-links-line text-purple-400 text-[16px]" />
          <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('sections.contact') }}</span>
        </div>
        <p class="text-[10px] mb-2.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
          {{ copy('sections.contactDescription') }}
        </p>
        <div class="space-y-0.5">
          <div
            v-for="item in social"
            :key="item.key"
            class="flex items-center gap-2.5 py-1.5 px-2 rounded-lg transition-colors"
            :class="[
              item.url ? 'cursor-pointer' : 'opacity-60',
              isDark ? (item.url ? 'hover:bg-white/4' : '') : item.url ? 'hover:bg-l4' : ''
            ]"
            @click="item.url && open(item.url)"
          >
            <svg-icon
              v-if="item.svg"
              :icon-class="item.icon"
              :size="16"
              :class="socialIconStyle(item.color)"
            />
            <i v-else :class="[item.icon, 'text-[16px]', socialIconStyle(item.color)]" />
            <span class="flex-1 min-w-0">
              <span class="block text-[12.5px] font-medium" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
                {{ item.name }}
              </span>
              <!-- QQ 群号：badge + 复制按钮 -->
              <span v-if="item.key === 'qq'" class="flex items-center gap-1.5 mt-0.5">
                <span
                  class="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-bold leading-none"
                  :class="isDark ? 'bg-emerald-400/15 text-emerald-400' : 'bg-emerald-50 text-emerald-600'"
                >{{ qqGroupNumber }}</span>
                <button
                  class="w-4 h-4 rounded flex items-center justify-center transition-colors"
                  :class="isDark ? 'text-wt-dim hover:text-emerald-400' : 'text-lt-aux hover:text-emerald-600'"
                  :title="copy('social.copyGroup')"
                  @click.stop="copyQQGroup"
                >
                  <i class="ri-file-copy-line text-[11px]" />
                </button>
              </span>
              <span v-else class="block text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
                {{ item.value }}
              </span>
            </span>
            <i
              v-if="item.url"
              class="ri-arrow-right-up-line text-[14px]"
              :class="isDark ? 'text-wt-dim' : 'text-lt-aux'"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- ═══ 重点方向 + 开发历程 ═══ -->
    <div class="author-detail-grid grid grid-cols-2 gap-4">
      <div
        class="rounded-xl p-4"
        :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'"
      >
        <div class="flex items-center gap-2 mb-4">
          <i class="ri-focus-3-line text-purple-400 text-[16px]" />
          <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('sections.focusAreas') }}</span>
        </div>
        <div class="space-y-2.5">
          <div
            v-for="area in focusAreas"
            :key="area.key"
            class="rounded-lg p-3"
            :class="isDark ? 'bg-d0' : 'bg-l2'"
          >
            <div class="flex items-center gap-2 mb-2">
              <i :class="[area.icon, 'text-[15px]', toneText(area.color)]" />
              <span class="text-[12px] font-bold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
                {{ area.title }}
              </span>
            </div>
            <div class="flex flex-wrap gap-1.5 pl-7">
              <span
                v-for="item in area.items"
                :key="item"
                class="ctx-pill border"
                :class="toneClass(area.color)"
              >
                {{ item }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div
        class="rounded-xl p-4"
        :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'"
      >
        <div class="flex items-center gap-2 mb-4">
          <i class="ri-road-map-line text-emerald-400 text-[16px]" />
          <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('sections.milestones') }}</span>
        </div>
        <div class="space-y-2.5">
          <div
            v-for="m in milestones"
            :key="m.key"
            class="rounded-lg p-3 flex items-start gap-3"
            :class="isDark ? 'bg-d0' : 'bg-l2'"
          >
            <i :class="[m.icon, 'text-[16px] mt-0.5', toneText(m.color)]" />
            <div class="min-w-0">
              <div class="flex items-center gap-2 mb-0.5">
                <span class="text-[12px] font-bold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
                  {{ m.title }}
                </span>
                <span class="ctx-pill border text-[9px]" :class="toneClass(m.color)">
                  {{ m.phase }}
                </span>
              </div>
              <span class="block text-[11px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
                {{ m.desc }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ═══ Footer ═══ -->
    <div class="flex items-center justify-center gap-2 pt-2">
      <div class="h-px flex-1" :class="isDark ? 'bg-bdr' : 'bg-bdrF'" />
      <p class="text-[12px] px-3" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
        © 2026 Reviva · {{ author.name }} · v{{ appVersion }} · AGPL-3.0
      </p>
      <div class="h-px flex-1" :class="isDark ? 'bg-bdr' : 'bg-bdrF'" />
    </div>
  </div>
</template>

<style scoped>
.author-english-layout {
  container-type: inline-size;
  container-name: author;
}

@container author (max-width: 680px) {
  .author-intent-grid,
  .author-detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
