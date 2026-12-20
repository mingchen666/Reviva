<script setup>
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useAppStore } from '@/stores/app';
import { useSettingsStore } from '@/stores/settings';
import { parseModelRef } from '@/utils/modelRef';

const router = useRouter();
const appStore = useAppStore();
const settingsStore = useSettingsStore();
const isDark = computed(() => appStore.isDark);
const { t } = useI18n({ useScope: 'global' });
const copy = (key, params) => t(`settings.guide.${key}`, params);

function go(path) {
  if (!path) return;
  router.push(path);
}

function providerReady(provider) {
  if (!provider?.enabled) return false;
  if (!settingsStore.providerConfigured(provider)) return false;
  return (provider.models || []).some((m) => m.enabled && m.tier !== 'embedding');
}

function findModel(ref) {
  const parsed = parseModelRef(ref);
  if (!parsed.modelId) return null;
  if (parsed.scoped) {
    const p = settingsStore.providers.find((x) => x.id === parsed.providerId);
    const m = p?.models?.find((x) => x.id === parsed.modelId);
    return p && m ? { provider: p, model: m } : null;
  }
  for (const p of settingsStore.providers) {
    const m = p.models?.find((x) => x.id === parsed.modelId);
    if (m) return { provider: p, model: m };
  }
  return null;
}

const defaultModelKeys = [
  { key: 'chat', label: copy('modelUses.chat') },
  { key: 'title', label: copy('modelUses.title') },
  { key: 'translation', label: copy('modelUses.translation') },
];

const readyProviders = computed(() => settingsStore.providers.filter(providerReady));
const modelServiceReady = computed(() => readyProviders.value.length > 0);
const defaultModelsReady = computed(() =>
  defaultModelKeys.every(({ key }) => {
    const match = findModel(settingsStore.defaultModels[key]);
    return !!match && providerReady(match.provider) && match.model.enabled && match.model.tier !== 'embedding';
  }),
);

const workspaceReady = computed(() => settingsStore.isWorkspaceReady);
const progress = computed(() =>
  [workspaceReady.value, modelServiceReady.value, defaultModelsReady.value].filter(Boolean).length,
);
const allDone = computed(() => progress.value === 3);

const steps = computed(() => [
  {
    key: 'workspace',
    num: '1',
    title: copy('steps.workspace.title'),
    color: 'emerald',
    icon: 'ri-folder-shield-line',
    ready: workspaceReady.value,
    status: copy(workspaceReady.value ? 'steps.workspace.complete' : 'steps.workspace.incomplete'),
    path: '/settings/directory',
    summary: copy('steps.workspace.summary'),
    detail: copy('steps.workspace.detail'),
    tip: copy('steps.workspace.tip'),
  },
  {
    key: 'models',
    num: '2',
    title: copy('steps.models.title'),
    color: 'brand',
    icon: 'ri-ai-generate-3d-line',
    ready: modelServiceReady.value,
    status: copy(modelServiceReady.value ? 'steps.models.complete' : 'steps.models.incomplete'),
    path: '/settings/models',
    summary: copy('steps.models.summary'),
    detail: copy('steps.models.detail'),
    tip: copy('steps.models.tip'),
  },
  {
    key: 'defaults',
    num: '3',
    title: copy('steps.defaults.title'),
    color: 'sky',
    icon: 'ri-cpu-line',
    ready: defaultModelsReady.value,
    status: copy(defaultModelsReady.value ? 'steps.defaults.complete' : 'steps.defaults.incomplete'),
    path: '/settings/default-models',
    summary: copy('steps.defaults.summary'),
    detail: copy('steps.defaults.detail'),
    tip: copy('steps.defaults.tip'),
  },
  {
    key: 'agents',
    num: '4',
    title: copy('steps.agents.title'),
    color: 'violet',
    icon: 'ri-sparkling-2-line',
    ready: true,
    status: copy('steps.agents.complete'),
    path: '/agents',
    summary: copy('steps.agents.summary'),
    detail: copy('steps.agents.detail'),
    tip: copy('steps.agents.tip'),
  },
]);

const faqs = computed(() => [
  {
    q: copy('faqs.chat.question'),
    a: copy('faqs.chat.answer'),
    path: '/settings/models',
    icon: 'ri-ai-generate-3d-line',
  },
  {
    q: copy('faqs.import.question'),
    a: copy('faqs.import.answer'),
    path: '/docs-manage',
    icon: 'ri-file-damage-line',
  },
  {
    q: copy('faqs.agent.question'),
    a: copy('faqs.agent.answer'),
    path: '/settings/sandbox',
    icon: 'ri-tools-line',
  },
  {
    q: copy('faqs.knowledge.question'),
    a: copy('faqs.knowledge.answer'),
    path: '/settings/models',
    icon: 'ri-search-line',
  },
  {
    q: copy('faqs.connection.question'),
    a: copy('faqs.connection.answer'),
    path: '/settings/models',
    icon: 'ri-wifi-off-line',
  },
  {
    q: copy('faqs.update.question'),
    a: copy('faqs.update.answer'),
    path: '/settings/about',
    icon: 'ri-refresh-line',
  },
]);

function toneClass(tone) {
  const dark = {
    brand: 'bg-brand-400/10 text-brand-400 border-brand-400/20',
    emerald: 'bg-emerald-400/10 text-emerald-400 border-emerald-400/20',
    sky: 'bg-sky-400/10 text-sky-400 border-sky-400/20',
    violet: 'bg-violet-400/10 text-violet-400 border-violet-400/20',
    amber: 'bg-amber-400/10 text-amber-400 border-amber-400/20',
    rose: 'bg-rose-400/10 text-rose-400 border-rose-400/20',
  };
  const light = {
    brand: 'bg-brand-50 text-brand-600 border-brand-100',
    emerald: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    sky: 'bg-sky-50 text-sky-600 border-sky-100',
    violet: 'bg-violet-50 text-violet-600 border-violet-100',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
    rose: 'bg-rose-50 text-rose-600 border-rose-100',
  };
  return (isDark.value ? dark : light)[tone] || dark.brand;
}

function toneText(tone) {
  const dark = { brand: 'text-brand-400', emerald: 'text-emerald-400', sky: 'text-sky-400', violet: 'text-violet-400', amber: 'text-amber-400', rose: 'text-rose-400' };
  const light = { brand: 'text-brand-600', emerald: 'text-emerald-600', sky: 'text-sky-600', violet: 'text-violet-600', amber: 'text-amber-600', rose: 'text-rose-600' };
  return (isDark.value ? dark : light)[tone] || dark.brand;
}

function stepBorder(color) {
  const dark = { brand: 'border-l-brand-400', emerald: 'border-l-emerald-400', sky: 'border-l-sky-400', violet: 'border-l-violet-400' };
  const light = { brand: 'border-l-brand-500', emerald: 'border-l-emerald-500', sky: 'border-l-sky-500', violet: 'border-l-violet-500' };
  return (isDark.value ? dark : light)[color] || dark.brand;
}

function stepIconBg(tone) {
  const dark = { brand: 'bg-brand-400/12 text-brand-400', emerald: 'bg-emerald-400/12 text-emerald-400', sky: 'bg-sky-400/12 text-sky-400', violet: 'bg-violet-400/12 text-violet-400' };
  const light = { brand: 'bg-brand-50 text-brand-600', emerald: 'bg-emerald-50 text-emerald-600', sky: 'bg-sky-50 text-sky-600', violet: 'bg-violet-50 text-violet-600' };
  return (isDark.value ? dark : light)[tone] || dark.brand;
}

function btnClass(step) {
  if (step.ready) {
    return isDark.value
      ? 'bg-d0 border border-d4 text-wt-sub hover:border-brand-400/30'
      : 'bg-l2 border border-bdrF text-lt-sub hover:border-brand-200';
  }
  return isDark.value
    ? 'bg-brand-400/12 text-brand-300 hover:bg-brand-400/18'
    : 'bg-brand-50 text-brand-600 hover:bg-brand-100';
}
</script>

<template>
  <div class="guide-page max-w-5xl mx-auto px-6 lg:px-8 py-6 space-y-5">
    <!-- Hero -->
    <div class="rounded-xl p-5 relative overflow-hidden" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-brand-400 via-sky-400 to-emerald-400" />
      <div class="flex items-start gap-4 pt-1">
        <div class="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0" :class="stepIconBg('brand')">
          <i class="ri-compass-3-line text-[26px]" />
        </div>
        <div class="min-w-0 flex-1">
          <h2 class="text-[21px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('hero.title') }}</h2>
          <p class="text-[12px] leading-relaxed mt-2 max-w-3xl" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
            {{ copy('hero.description') }}
          </p>
        </div>
      </div>
    </div>

    <!-- 进度总览 -->
    <div class="rounded-xl p-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-3">
        <div class="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" :class="allDone ? toneClass('emerald') : (isDark ? 'bg-d0' : 'bg-l2')">
          <i :class="allDone ? 'ri-checkbox-circle-fill' : 'ri-list-check-2'" class="text-[18px]" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-3">
            <span class="text-[12px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('progress.title', { progress }) }}</span>
            <span class="text-[10px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy(allDone ? 'progress.complete' : 'progress.incomplete') }}</span>
          </div>
          <div class="h-1.5 rounded-full mt-2 overflow-hidden" :class="isDark ? 'bg-d4' : 'bg-l4'">
            <div class="h-full rounded-full transition-all duration-500" :class="allDone ? 'bg-emerald-400' : 'bg-brand-400'" :style="{ width: (progress / 3) * 100 + '%' }" />
          </div>
        </div>
      </div>
    </div>

    <!-- 配置步骤 -->
    <div>
      <div class="flex items-center gap-2 mb-3 px-1">
        <i class="ri-settings-4-line text-brand-400 text-[14px]" />
        <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('sections.quickSetup') }}</span>
      </div>
      <div class="space-y-3">
        <div v-for="step in steps" :key="step.key" :data-guide-step="step.key" class="rounded-xl p-4 border-l-[3px]" :class="[stepBorder(step.color), isDark ? 'border-y border-r border-bdr' : 'border-y border-r border-bdrF']">
          <div class="flex items-start gap-3.5">
            <div class="w-10 h-10 rounded-lg flex items-center justify-center shrink-0" :class="stepIconBg(step.color)">
              <i :class="[step.icon, 'text-[18px]']" />
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap mb-1.5">
                <span class="text-[11px] font-mono font-bold" :class="toneText(step.color)">{{ step.num }}</span>
                <h3 class="text-[13px] font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ step.title }}</h3>
                <span class="ctx-pill border" :class="step.ready ? toneClass('emerald') : toneClass(step.color)">
                  <i :class="[step.ready ? 'ri-check-line' : 'ri-time-line', 'text-[8px]']" />
                  {{ step.status }}
                </span>
              </div>
              <p class="text-[12px] leading-relaxed mb-2" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ step.summary }}</p>
              <p class="text-[11px] leading-relaxed mb-2.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ step.detail }}</p>
              <div class="rounded-lg px-2.5 py-2 flex items-start gap-2 mb-3" :class="isDark ? 'bg-d0' : 'bg-l2'">
                <i class="ri-lightbulb-line text-amber-400 text-[12px] mt-[1px] shrink-0" />
                <span class="text-[10.5px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ step.tip }}</span>
              </div>
              <button class="h-8 px-3.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors" :class="btnClass(step)" @click="go(step.path)">
                <i :class="[step.ready ? 'ri-eye-line' : 'ri-arrow-right-line', 'text-[11px]']" />
                {{ copy(step.ready ? 'actions.viewSettings' : 'actions.goToSettings') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 常见问题 -->
    <div>
      <div class="flex items-center gap-2 mb-3 px-1">
        <i class="ri-question-line text-amber-400 text-[14px]" />
        <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('sections.faqs') }}</span>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div v-for="faq in faqs" :key="faq.q" class="rounded-xl p-3.5 cursor-pointer transition-colors" :class="isDark ? 'bg-d3 border border-bdr hover:border-amber-400/30' : 'bg-l3 border border-bdrF hover:border-amber-200'" @click="go(faq.path)">
          <div class="flex items-start gap-2.5">
            <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" :class="toneClass('amber')">
              <i :class="[faq.icon, 'text-[16px]']" />
            </div>
            <div class="min-w-0 flex-1">
              <h4 class="text-[12px] font-bold mb-1" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ faq.q }}</h4>
              <p class="text-[10.5px] leading-relaxed mb-2" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ faq.a }}</p>
              <span class="text-[10px] inline-flex items-center gap-1" :class="isDark ? 'text-brand-400' : 'text-brand-600'">
                <i class="ri-arrow-right-line text-[10px]" />{{ copy('actions.troubleshoot') }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 底部反馈 -->
    <div class="rounded-xl p-4 flex items-center justify-between gap-3 flex-wrap" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-2.5 min-w-0">
        <div class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" :class="toneClass('brand')">
          <i class="ri-customer-service-2-line text-[15px]" />
        </div>
        <div class="min-w-0">
          <div class="text-[12px] font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('sections.moreHelp') }}</div>
          <div class="text-[10.5px] leading-snug" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('sections.moreHelpDescription') }}</div>
        </div>
      </div>
      <button class="h-8 px-3.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors shrink-0" :class="isDark ? 'bg-brand-400/12 text-brand-300 hover:bg-brand-400/18' : 'bg-brand-50 text-brand-600 hover:bg-brand-100'" @click="go('/settings/about')">
        <i class="ri-arrow-right-line text-[11px]" />
        {{ copy('actions.feedback') }}
      </button>
    </div>
  </div>
</template>
