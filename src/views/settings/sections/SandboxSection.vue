<script setup>
import { computed, ref } from 'vue'
import { useAppStore } from '@/stores/app'
import { useSettingsStore } from '@/stores/settings'
import { resolvedLocale, t } from '@/i18n'
import SettingsPicker from './SettingsPicker.vue'

const appStore = useAppStore()
const ss = useSettingsStore()
const isDark = computed(() => appStore.isDark)
const isEnglish = computed(() => resolvedLocale.value === 'en')
const copy = (key, params) => t(`settings.sandbox.${key}`, params)
const wiki = computed(() => ss.wikiWebResearchSettings)
const scopeOptions = computed(() => [
  { value: 'outputs-only', label: copy('delete.outputs') },
  { value: 'workspace', label: copy('delete.workspace') },
])
const limitGroups = [
  {
    key: 'execution', icon: 'ri-refresh-line text-brand-400',
    fields: [{ key: 'maxIter', min: 0 }, { key: 'maxTaskMin', stored: true }, { key: 'toolCallLimit' }, { key: 'modelCallLimit' }],
  },
  {
    key: 'resources', icon: 'ri-speed-line text-emerald-400',
    fields: [{ key: 'searchLimit', icon: 'ri-global-line text-blue-400' }, { key: 'fileOpLimit', icon: 'ri-folder-line text-emerald-400' }],
  },
]
const protectedPaths = ['/memories/', '/skills/', '/.reviva/', '/agents/*/memory/']
const blInput = ref('')
const saveError = ref(null)

async function save(key, value) {
  const result = await ss.savePreference(key, value, { reportError: true })
  if (result?.success === false) saveError.value = { key, detail: result.error }
  else if (saveError.value?.key === key) saveError.value = null
}

function chooseScope(value) {
  ss.deleteScope = value
  save('deleteScope', value)
}

function updateWikiWebResearch(patch) {
  save('wikiWebResearchSettings', { ...wiki.value, ...patch })
}

function saveWikiWebHardLimit() {
  const value = Math.min(Math.max(Number(wiki.value?.hardLimit || 10), 1), 10)
  updateWikiWebResearch({ hardLimit: value })
}

function addBlacklist() {
  const prefix = blInput.value.trim().toLowerCase()
  if (prefix && !ss.commandBlacklist.includes(prefix)) {
    ss.commandBlacklist.push(prefix)
    save('commandBlacklist', ss.commandBlacklist)
  }
  blInput.value = ''
}

function removeBlacklist(index) {
  ss.commandBlacklist.splice(index, 1)
  save('commandBlacklist', ss.commandBlacklist)
}
</script>

<template>
  <div class="sandbox max-w-6xl mx-auto px-6 lg:px-8 py-6 space-y-5" :class="{ 'is-dark': isDark, 'is-english': isEnglish }">
    <div v-if="saveError" role="alert" class="save-error sticky top-0 z-10 rounded-lg p-3 fs-label text-red-500">
      {{ copy('saveFailed') }}
      <details v-if="saveError.detail"><summary>{{ t('common.details') }}</summary>{{ saveError.detail }}</details>
    </div>
    <div class="rounded-xl p-3 flex items-start gap-2" :class="isDark ? 'bg-amber-400/6 border border-amber-400/20' : 'bg-amber-50/60 border border-amber-100'">
      <i class="ri-shield-keyhole-line text-amber-400 text-[14px] mt-[1px]" />
      <div class="flex-1 min-w-0">
        <div class="fs-body font-semibold mb-0.5" :class="isDark ? 'text-amber-400' : 'text-amber-600'">{{ copy('title') }}</div>
        <i18n-t keypath="settings.sandbox.intro" scope="global" tag="p" class="fs-label leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
          <template #enforced><span class="badge">{{ copy('enforced') }}</span></template>
        </i18n-t>
      </div>
    </div>

    <section class="panel rounded-xl p-4">
      <h2 class="heading mb-3"><i class="ri-book-2-line text-brand-400" />{{ copy('wiki.title') }}<span class="badge global">{{ copy('wiki.global') }}</span></h2>
      <div class="flex items-center gap-4">
        <div class="min-w-0 flex-1">
          <div id="wiki-label" class="fs-body font-medium">{{ copy('wiki.allow') }}</div>
          <p id="wiki-hint" class="fs-caption mt-1 leading-relaxed">{{ copy('wiki.description') }}</p>
        </div>
        <button type="button" class="toggle" role="switch" :aria-checked="wiki.enabled" aria-labelledby="wiki-label" aria-describedby="wiki-hint"
          @click="updateWikiWebResearch({ enabled: !wiki.enabled })" />
      </div>
      <div class="wiki-budget mt-3 pt-3 border-t grid grid-cols-3 gap-3" :class="isDark ? 'border-d4' : 'border-bdrL'">
        <div>
          <div class="fs-caption">{{ copy('wiki.strategy') }}</div>
          <div class="mt-1 fs-label font-medium">{{ copy('wiki.adaptive', { simple: wiki.simpleLimit, normal: wiki.normalLimit, complex: wiki.complexLimit }) }}</div>
        </div>
        <div>
          <label for="wiki-hard-limit" class="block fs-caption">{{ copy('wiki.hardLimit') }}</label>
          <div class="mt-1 flex items-center gap-1.5">
            <input id="wiki-hard-limit" v-model.number="wiki.hardLimit" type="number" min="1" max="10" aria-describedby="wiki-unit"
              class="w-16 min-h-7 px-2 rounded-md fs-label text-center" @blur="saveWikiWebHardLimit">
            <span id="wiki-unit" class="fs-caption">{{ copy('wiki.unit') }}</span>
          </div>
        </div>
        <div>
          <div class="fs-caption">{{ copy('wiki.privacy') }}</div>
          <div class="mt-1 fs-label font-medium text-emerald-500">{{ copy('wiki.always') }}</div>
        </div>
      </div>
    </section>

    <div class="limits grid grid-cols-2 gap-3">
      <section v-for="group in limitGroups" :key="group.key" class="panel rounded-xl p-4">
        <h2 class="heading mb-4"><i :class="group.icon" />{{ copy(group.key) }}</h2>
        <div class="space-y-3">
          <div v-for="field in group.fields" :key="field.key" class="row limit-row">
            <i v-if="field.icon" :class="field.icon" class="text-[13px]" />
            <div class="min-w-0 flex-1">
              <div class="field-title">
                <label :for="field.key">{{ copy(`${field.key}.label`) }}</label>
                <span class="badge" :class="{ stored: field.stored }">{{ copy(field.stored ? 'stored' : 'enforced') }}</span>
              </div>
              <p :id="`${field.key}-hint`" class="fs-caption">{{ copy(`${field.key}.hint`) }}</p>
            </div>
            <div class="number-unit" :class="{ 'number-unit-resource': group.key === 'resources' }">
              <input :id="field.key" v-model.number="ss[field.key]" type="number" :min="field.min" :aria-describedby="`${field.key}-hint ${field.key}-unit`"
                class="min-h-8 px-2 rounded-md fs-body text-center" @blur="save(field.key, ss[field.key])">
              <span :id="`${field.key}-unit`" class="fs-caption">{{ copy(`${field.key}.unit`) }}</span>
            </div>
          </div>
        </div>
      </section>
    </div>

    <section class="panel rounded-xl p-4 space-y-1">
      <h2 class="heading mb-4"><i class="ri-shield-keyhole-line text-red-400" />{{ copy('security') }}</h2>
      <div class="row">
        <i class="ri-delete-bin-line text-[14px] text-red-400" />
        <div class="min-w-0 flex-1">
          <div class="field-title"><span id="delete-label">{{ copy('delete.label') }}</span><span class="badge">{{ copy('enforced') }}</span></div>
          <p id="delete-hint" class="fs-caption">{{ copy('delete.hint') }}</p>
        </div>
        <button type="button" class="toggle" role="switch" :aria-checked="ss.allowFileDelete" aria-labelledby="delete-label" aria-describedby="delete-hint"
          @click="save('allowFileDelete', !ss.allowFileDelete)" />
      </div>
      <div class="row scope-row">
        <i class="ri-folder-shield-2-line text-[14px] text-amber-400" />
        <div class="min-w-0">
          <div class="field-title">{{ copy('delete.scope') }}<span class="badge">{{ copy('enforced') }}</span></div>
          <p id="scope-hint" class="fs-caption">{{ copy('delete.scopeHint') }}</p>
        </div>
        <div class="scope-picker">
          <SettingsPicker id="delete-scope" :label="copy('delete.scope')" :value="ss.deleteScope" :options="scopeOptions"
            description-id="scope-hint" @select="chooseScope" />
        </div>
      </div>
      <div class="row">
        <i class="ri-lock-line text-[14px] text-emerald-400 self-start mt-[1px]" />
        <div class="min-w-0 flex-1">
          <div class="field-title">{{ copy('delete.protected') }}<span class="badge">{{ copy('enforced') }}</span></div>
          <p class="fs-caption leading-relaxed mt-0.5">{{ copy('delete.protectedHint') }}</p>
          <div class="flex flex-wrap gap-x-3 fs-caption select-text"><code v-for="path in protectedPaths" :key="path">{{ path }}</code></div>
        </div>
      </div>
    </section>

    <section class="panel rounded-xl p-4">
      <h2 class="heading mb-4"><i class="ri-terminal-box-line text-violet-400" />{{ copy('commands.title') }}</h2>
      <div class="row">
        <i class="ri-terminal-line text-[14px] text-violet-400" />
        <div class="min-w-0 flex-1">
          <div class="field-title"><span id="command-label">{{ copy('commands.allow') }}</span><span class="badge">{{ copy('enforced') }}</span></div>
          <p id="command-hint" class="fs-caption">{{ copy('commands.hint') }}</p>
        </div>
        <button type="button" class="toggle" role="switch" :aria-checked="ss.allowExecCommand" aria-labelledby="command-label" aria-describedby="command-hint"
          @click="save('allowExecCommand', !ss.allowExecCommand)" />
      </div>
      <div class="mt-3 p-2 rounded-lg" :class="isDark ? 'bg-d0/60' : 'bg-l2/60'">
        <div class="flex flex-wrap items-center gap-1.5 mb-2">
          <i class="ri-forbid-line text-[13px] text-red-400" />
          <span class="fs-label font-medium">{{ copy('commands.blocklist') }}</span>
          <label for="command-prefix" class="fs-caption">{{ copy('commands.prefixes') }}</label>
        </div>
        <p id="blocklist-hint" class="fs-caption leading-relaxed mb-2">{{ copy('commands.description') }}</p>
        <div class="flex flex-wrap gap-1.5 mb-2">
          <button v-for="(prefix, index) in ss.commandBlacklist" :key="index" type="button" :aria-label="copy('commands.remove', { prefix })"
            class="prefix inline-flex items-center gap-1 px-2 py-0.5 rounded-md fs-label font-mono transition-colors"
            :class="isDark ? 'bg-red-400/10 text-red-400 border border-red-400/20 hover:bg-d4 hover:text-wt-aux hover:border-bdr' : 'bg-red-50 text-red-500 border border-red-100 hover:bg-l4 hover:text-lt-aux hover:border-bdrF'"
            @click="removeBlacklist(index)">
            <span class="min-w-0 whitespace-pre-wrap">{{ prefix }}</span><i class="ri-close-line text-[11px]" />
          </button>
          <span v-if="!ss.commandBlacklist.length" class="fs-caption">{{ copy('commands.empty') }}</span>
        </div>
        <div class="flex items-center gap-1.5">
          <input id="command-prefix" v-model="blInput" type="text" :placeholder="copy('commands.placeholder')" aria-describedby="blocklist-hint"
            class="flex-1 min-w-0 min-h-7 px-2 rounded-md fs-label" @keydown.enter="addBlacklist">
          <button type="button" :aria-label="copy('commands.add')" :title="copy('commands.add')" @click="addBlacklist" class="min-h-7 px-2.5 rounded-md fs-caption transition-colors"
            :class="isDark ? 'bg-red-400/10 text-red-400 hover:bg-red-400/20 border border-red-400/20' : 'bg-red-50 text-red-500 hover:bg-red-100 border border-red-100'">
            <i class="ri-add-line text-[12px]" />
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.sandbox { color: var(--ui-text-sub); --muted: var(--ui-text-aux); --field: var(--ui-bg-2); }
.sandbox.is-english { container-type: inline-size; overflow-wrap: anywhere; }
.sandbox.is-dark { --muted: var(--ui-text-dim); --field: var(--ui-bg-0); }
.sandbox:not(.is-english) { --ui-size-title: 12px; --ui-size-body: 13px; --ui-size-caption: 11px; --ui-size-label: 12px; }
.panel, .save-error { background: var(--ui-bg-3); border: 1px solid var(--ui-border-card); }
.save-error { max-height: 25vh; overflow: auto; user-select: text; }
.heading, .field-title { display: flex; align-items: center; flex-wrap: wrap; gap: .25rem .5rem; }
.heading { font-size: var(--ui-size-title, 14px); font-weight: 700; }
.field-title { font-size: var(--ui-size-body, 13px); font-weight: 500; }
.fs-caption { color: var(--muted); }
.badge { display: inline-flex; align-items: center; border: 1px solid color-mix(in srgb, currentColor 20%, transparent); background: color-mix(in srgb, currentColor 9%, transparent); color: #059669; border-radius: 3px; padding: 1px 4px; font-size: 10px; font-weight: 600; line-height: 1.3; }
.is-dark .badge { color: #34d399; }
.badge.global { color: #2563eb; }
.is-dark .badge.global { color: #60a5fa; }
.badge.stored { color: var(--muted); }
.row { display: flex; align-items: center; gap: .75rem; padding: .5rem; border-radius: .5rem; }
.row:hover { background: color-mix(in srgb, var(--ui-text-main) 4%, transparent); }
.sandbox i { flex-shrink: 0; }
.sandbox input { background: var(--field); border: 1px solid var(--ui-border-panel); color: var(--ui-text-sub); }
.sandbox :focus-visible { outline: 2px solid var(--brand); outline-offset: 1px; }
.number-unit { display: grid; grid-template-columns: max(4rem, 4.8em) 5em; gap: .5rem; align-items: center; font-size: var(--ui-size-body, 13px); flex-shrink: 0; }
.number-unit input { width: 100%; min-width: 0; }
.sandbox.is-english .scope-row { display: grid; grid-template-columns: auto minmax(0, 1fr) 16rem; }
.sandbox.is-english .scope-picker { min-width: 0; }
.sandbox:not(.is-english) .number-unit { display: flex; gap: .75rem; font-size: 13px; }
.sandbox:not(.is-english) .number-unit input { width: 4rem; height: 2rem; }
.sandbox:not(.is-english) .number-unit span { flex: 0 0 2rem; }
.sandbox:not(.is-english) .number-unit-resource span { flex-basis: 1.5rem; }
.sandbox:not(.is-english) .scope-picker { width: 10rem; flex-shrink: 0; }
.sandbox:not(.is-english) .scope-picker :deep(.picker-trigger) { min-height: 2rem; }
.prefix { max-width: 100%; overflow-wrap: anywhere; }
.toggle { width: 32px; height: 18px; border-radius: 9px; position: relative; cursor: pointer; transition: background .2s; flex-shrink: 0; background: #b0b0ba; }
.toggle::after { content: ''; position: absolute; width: 14px; height: 14px; border-radius: 50%; top: 2px; left: 2px; transition: transform .2s; background: #fff; }
.is-dark .toggle { background: #555568; }
.toggle[aria-checked=true] { background: var(--brand); }
.toggle[aria-checked=true]::after { transform: translateX(14px); }
@container (max-width: 44rem) {
  .limits { grid-template-columns: minmax(0, 1fr); }
}
@container (max-width: 40rem) {
  .scope-row { grid-template-columns: auto minmax(0, 1fr); }
  .scope-picker { grid-column: 1 / -1; }
}
</style>
