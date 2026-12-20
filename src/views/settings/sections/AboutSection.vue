<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useAppStore } from '@/stores/app';
import { useAutoUpdate } from '@/composables/useAutoUpdate';
import { getAppVersion } from '@/utils/tools';
import { versionChangelog } from '@/config/release';
import { useMessage } from '@/components/MsMessage/useMessage';
import { i18n, resolvedLocale } from '@/i18n';

const appVersion = getAppVersion();
const router = useRouter();
const appStore = useAppStore();
const isDark = computed(() => appStore.isDark);
const msg = useMessage();
const { t } = useI18n({ useScope: 'global' });
const copy = (key, params) => t(`settings.about.${key}`, params);
const qqGroupNumber = '1131466242';
const mobilePreviewUrl = 'https://www.reviva.cn/mobile-preview';
const { checking, updateInfo, error, lastCheckStatus, lastCheckMessage, checkForUpdate } =
  useAutoUpdate();

const updateNotice = computed(() => {
  if (checking.value) return copy('update.checking');
  if (updateInfo.value?.version)
    return copy('update.available', { version: updateInfo.value.version });
  if (error.value) return copy('update.failed');
  if (lastCheckStatus.value === 'not-available')
    return lastCheckMessage.value || copy('update.latest');
  return '';
});

const localizedChangelog = computed(() => versionChangelog.map((item, index) => {
  const key = `settings.about.changelog.entries.${index}`;
  return { ...item, text: i18n.global.te(key, resolvedLocale.value) ? t(key) : item.text };
}));

const changelogTypeTone = { new: 'emerald', improve: 'brand', fix: 'amber' };

function changelogTypeLabel(type) {
  const supportedTypes = ['new', 'improve', 'fix'];
  return copy(`changelog.types.${supportedTypes.includes(type) ? type : 'other'}`);
}

function go(route) {
  if (!route) return;
  router.push(route);
}

function checkUpdate() {
  checkForUpdate();
}

function openExternal(url) {
  if (!url) return;
  if (window.electronAPI?.openExternal) {
    window.electronAPI.openExternal(url).catch(console.error);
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
    emerald: 'bg-emerald-400/10 text-emerald-400 border-emerald-400/20',
    amber: 'bg-amber-400/10 text-amber-400 border-amber-400/20',
    rose: 'bg-rose-400/10 text-rose-400 border-rose-400/20',
  };
  const light = {
    brand: 'bg-brand-50 text-brand-600 border-brand-100',
    emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
    rose: 'bg-rose-50 text-rose-600 border-rose-100',
  };
  const palette = isDark.value ? dark : light;
  return palette[tone] || palette.brand;
}

</script>

<template>
  <div class="about-page max-w-5xl mx-auto px-6 lg:px-8 py-6 space-y-5">
    <!-- ═══ Hero ═══ -->
    <div
      class="rounded-xl p-5"
      :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'"
    >
      <div class="flex items-start gap-4">
        <div
          class="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0"
          :class="isDark ? 'bg-d0' : 'bg-l2'"
        >
          <img
            class="h-12 w-12 rounded-xl"
            :src="isDark ? './logo-dark.png' : './logo-light.png'"
            alt="Reviva"
          />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h2
                  class="text-[21px] font-bold"
                  :class="isDark ? 'text-wt-main' : 'text-lt-main'"
                >
                  Reviva
                </h2>
                <span
                  class="ctx-pill"
                  :class="
                    isDark
                      ? 'bg-emerald-400/10 text-emerald-300 border border-emerald-400/20'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                  "
                  >{{ copy('hero.release') }}</span
                >
                <span
                  class="ctx-pill font-mono"
                  :class="
                    isDark
                      ? 'bg-d0 text-wt-sub border border-bdr'
                      : 'bg-l2 text-lt-sub border border-bdrF'
                  "
                  >v{{ appVersion }}</span
                >
              </div>
              <p
                class="text-[12px] leading-relaxed mt-2 max-w-3xl"
                :class="isDark ? 'text-wt-aux' : 'text-lt-aux'"
              >
                {{ copy('hero.description') }}
              </p>
            </div>
            <div class="flex flex-col items-end gap-2 shrink-0">
              <button
                class="h-8 px-3 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border transition-colors"
                :disabled="checking"
                :class="
                  isDark
                    ? 'bg-d0 border-bdr text-wt-sub hover:border-brand-400/30 disabled:opacity-60'
                    : 'bg-l2 border-bdrF text-lt-sub hover:border-brand-200 disabled:opacity-60'
                "
                @click="checkUpdate"
              >
                <i class="ri-refresh-line text-[12px]" :class="checking ? 'animate-spin' : ''" />
                {{ copy(checking ? 'update.checkShort' : 'update.check') }}
              </button>
              <button
                class="h-8 px-3 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border transition-colors"
                :class="
                  isDark
                    ? 'bg-brand-400/12 border-brand-400/25 text-brand-300 hover:bg-brand-400/20 hover:border-brand-400/40'
                    : 'bg-brand-50 border-brand-200 text-brand-600 hover:bg-brand-100 hover:border-brand-300'
                "
                @click="openExternal(mobilePreviewUrl)"
              >
                <i class="ri-smartphone-line text-[12px]" />
                {{ copy('update.mobile') }}
                <i class="ri-arrow-right-up-line text-[9px] opacity-60" />
              </button>
            </div>
          </div>
          <div
            v-if="updateNotice"
            class="inline-flex items-center gap-1.5 mt-3 px-2.5 py-1.5 rounded-lg text-[11px]"
            :class="
              isDark
                ? 'bg-amber-400/10 text-amber-400 border border-amber-400/20'
                : 'bg-amber-50 text-amber-700 border border-amber-100'
            "
          >
            <i class="ri-information-line text-[12px]" />
            <span>{{ updateNotice }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- ═══ 数据与隐私（原"关于 Reviva 1.0"，不再重复产品介绍） ═══ -->
    <div
      class="rounded-xl p-4"
      :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'"
    >
      <div class="flex items-start gap-3">
        <div
          class="w-9 h-9 rounded-lg flex items-center justify-center border shrink-0"
          :class="toneClass('brand')"
        >
          <i class="ri-lock-2-line text-[16px]" />
        </div>
        <div class="min-w-0">
          <h3
            class="text-[13px] font-bold mb-1.5"
            :class="isDark ? 'text-wt-main' : 'text-lt-main'"
          >
            {{ copy('privacy.title') }}
          </h3>
          <p
            class="text-[12px] leading-relaxed flex-1"
            :class="isDark ? 'text-wt-aux' : 'text-lt-aux'"
          >
            {{ copy('privacy.description') }}
          </p>
        </div>
      </div>
    </div>

    <!-- ═══ 当前版本更新日志 ═══ -->
    <div class="rounded-xl p-4"
        :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'"
    >
      <div class="flex items-center justify-between gap-3 mb-3">
        <div class="flex items-center gap-2">
          <i class="ri-file-list-3-line text-brand-400 text-[18px]" />
          <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'"
            >{{ copy('changelog.title') }}</span
          >
        </div>
        <span class="text-[14px] font-mono" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'"
          >v{{ appVersion }}</span
        >
      </div>

      <ul class="max-h-[280px] overflow-y-auto pr-1 -mt-1">
        <li
          v-for="(item, idx) in localizedChangelog"
          :key="idx"
          class="flex items-baseline gap-2 py-2 border-b last:border-b-0"
          :class="isDark ? 'border-white/5' : 'border-black/5'"
        >
          <span
            class="shrink-0 w-4 text-[12px] font-mono font-semibold leading-relaxed"
            :class="isDark ? 'text-wt-dim' : 'text-lt-aux'"
          >
            {{ idx + 1 }}
          </span>
          <span
            class="shrink-0 px-1.5 rounded text-[11px] font-bold leading-relaxed border"
            :class="toneClass(changelogTypeTone[item.type] || 'brand')"
          >
            {{ changelogTypeLabel(item.type) }}
          </span>
          <span
            class="text-[12px] leading-relaxed flex-1"
            :class="isDark ? 'text-wt-aux' : 'text-lt-aux'"
          >
            {{ item.text }}
          </span>
        </li>
      </ul>
    </div>

    <!-- ═══ 反馈与交流 ═══ -->
    <div
      class="rounded-xl p-4"
      :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'"
    >
      <div class="flex items-start gap-3">
        <div
          class="w-9 h-9 rounded-lg flex items-center justify-center border shrink-0"
          :class="toneClass('emerald')"
        >
          <i class="ri-feedback-line text-[16px]" />
        </div>
        <div class="min-w-0 flex-1">
          <h3
            class="text-[13px] font-bold mb-1.5"
            :class="isDark ? 'text-wt-main' : 'text-lt-main'"
          >
            {{ copy('feedback.title') }}
          </h3>
          <p
            class="text-[12px] leading-relaxed mb-3"
            :class="isDark ? 'text-wt-aux' : 'text-lt-aux'"
          >
            {{ copy('feedback.description') }}
          </p>
          <div class="flex flex-wrap gap-2">
            <button
              class="h-8 px-3 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 border transition-all"
              :class="isDark ? 'bg-brand-400/12 border-brand-400/25 text-brand-300 hover:bg-brand-400/20 hover:border-brand-400/40' : 'bg-brand-50 border-brand-200 text-brand-600 hover:bg-brand-100 hover:border-brand-300'"
              @click="openExternal('https://www.reviva.cn/tutorial')"
            >
              <i class="ri-graduation-cap-line text-[12px]" />
              {{ copy('feedback.tutorial') }}
              <i class="ri-arrow-right-up-line text-[9px] opacity-50" />
            </button>
            <button
              class="h-8 px-3 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border transition-colors"
              :class="isDark ? 'bg-d0 border-bdr text-wt-sub hover:border-brand-400/30' : 'bg-l2 border-bdrF text-lt-sub hover:border-brand-200'"
              @click="openExternal('https://github.com/mingchen666/Reviva/issues')"
            >
              <i class="ri-bug-line text-[12px]" />
              {{ copy('feedback.submit') }}
            </button>
            <!-- QQ 交流群：点击查看二维码，群号可一键复制 -->
            <div class="flex items-stretch">
              <button
                class="h-8 pl-3 pr-2 rounded-l-lg text-[11px] font-medium flex items-center gap-1.5 border transition-colors"
                :class="isDark ? 'bg-d0 border-bdr text-wt-sub hover:border-emerald-400/30' : 'bg-l2 border-bdrF text-lt-sub hover:border-emerald-200'"
                @click="openExternal('https://github.com/mingchen666/Reviva/raw/main/readme-assets/qq-group.jpg')"
              >
                <i class="ri-group-line text-[12px]" />
                {{ copy('feedback.joinGroup') }}
                <span
                  class="ml-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold leading-none"
                  :class="isDark ? 'bg-emerald-400/15 text-emerald-400' : 'bg-emerald-100 text-emerald-600'"
                >{{ qqGroupNumber }}</span>
              </button>
              <button
                class="h-8 w-8 rounded-r-lg flex items-center justify-center border border-l-0 transition-colors"
                :class="isDark ? 'bg-d0 border-bdr text-wt-aux hover:border-emerald-400/30 hover:text-emerald-400' : 'bg-l2 border-bdrF text-lt-aux hover:border-emerald-200 hover:text-emerald-600'"
                :title="copy('feedback.copyGroup')"
                @click="copyQQGroup"
              >
                <i class="ri-file-copy-line text-[12px]" />
              </button>
            </div>

            <button
              class="h-8 px-3 rounded-lg text-[11px] font-medium flex items-center gap-1.5 border transition-colors"
              :class="isDark ? 'bg-d0 border-bdr text-wt-sub hover:border-purple-400/30' : 'bg-l2 border-bdrF text-lt-sub hover:border-purple-200'"
              @click="go('/settings/author')"
            >
              <i class="ri-user-heart-line text-[12px]" />
              {{ copy('feedback.contactAuthor') }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ═══ Footer ═══ -->
    <p class="text-center text-[12px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
        Reviva Desktop · v{{ appVersion }} · {{ copy('footer.localFirst') }} · AGPL-3.0 · {{ copy('footer.ongoing') }}
    </p>
  </div>
</template>
