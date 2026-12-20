<script setup>
import { resolvedLocale, t } from '@/i18n'
import { computed, ref } from 'vue'

const props = defineProps({
  lintReport: { type: Object, default: null },
  pages: { type: Array, default: () => [] },
  semanticAudit: { type: Object, default: null },
  semanticAuditEnabled: { type: Boolean, default: false },
  evaluation: { type: Object, default: null },
  health: { type: Object, default: null },
  linting: { type: Boolean, default: false },
  auditing: { type: Boolean, default: false },
  evaluating: { type: Boolean, default: false },
  isDark: { type: Boolean, default: false },
})
const emit = defineEmits(['run-lint', 'run-semantic-audit', 'run-evaluation', 'open-page'])
const lintSummary = computed(() => props.lintReport?.summary || { error: 0, warning: 0, info: 0 })
const severityFilter = ref('all')
const severities = computed(() => [
  { value: 'error', label: t('knowledge.wiki.sections.wiki-checks-panel.error'), icon: 'ri-close-circle-line' },
  { value: 'warning', label: t('knowledge.wiki.sections.wiki-checks-panel.warning'), icon: 'ri-alert-line' },
  { value: 'info', label: t('knowledge.wiki.sections.wiki-checks-panel.info'), icon: 'ri-information-line' },
])
const issues = computed(() => (Array.isArray(props.lintReport?.issues) ? props.lintReport.issues : []).filter(item => item && typeof item === 'object'))
const filteredIssues = computed(() => issues.value.filter(item => severityFilter.value === 'all' || item.severity === severityFilter.value))
const filterLabel = computed(() => severities.value.find(item => item.value === severityFilter.value)?.label || t('knowledge.wiki.sections.wiki-checks-panel.issue'))
const hasMissingDetails = computed(() => ['error', 'warning', 'info'].some(severity =>
  Number(lintSummary.value[severity] || 0) > issues.value.filter(item => item.severity === severity).length,
))
const pagePaths = computed(() => new Set(props.pages.map(page => page.path)))

// Explain the deterministic lint codes without suggesting an automatic write.
const issueHelp = computed(() => ({
  SCHEMA_MISSING: [t('knowledge.wiki.sections.wiki-checks-panel.missing-wiki-rules-file'), t('knowledge.wiki.sections.wiki-checks-panel.add-schema-md-then-run-the-check-again')],
  SCHEMA_TOO_LARGE: [t('knowledge.wiki.sections.wiki-checks-panel.wiki-rules-file-is-too-long'), t('knowledge.wiki.sections.wiki-checks-panel.shorten-schema-md-and-keep-the-page-format-and-essenti')],
  REQUIRED_PAGE_MISSING: [t('knowledge.wiki.sections.wiki-checks-panel.missing-navigation-page'), t('knowledge.wiki.sections.wiki-checks-panel.add-the-listed-navigation-pages-and-link-to-existing-k')],
  FRONTMATTER_INVALID: [t('knowledge.wiki.sections.wiki-checks-panel.invalid-page-metadata-format'), t('knowledge.wiki.sections.wiki-checks-panel.check-the-yaml-metadata-and-delimiters-at-the-start-of')],
  PAGE_ID_MISSING: [t('knowledge.wiki.sections.wiki-checks-panel.page-id-is-missing'), t('knowledge.wiki.sections.wiki-checks-panel.add-a-unique-id-to-the-page-metadata')],
  PAGE_TYPE_INVALID: [t('knowledge.wiki.sections.wiki-checks-panel.invalid-page-type'), t('knowledge.wiki.sections.wiki-checks-panel.check-that-type-matches-the-page-category')],
  PAGE_STATUS_INVALID: [t('knowledge.wiki.sections.wiki-checks-panel.invalid-page-status'), t('knowledge.wiki.sections.wiki-checks-panel.check-status-allowed-values-active-stale-unsupported-r')],
  SOURCE_IDS_INVALID: [t('knowledge.wiki.sections.wiki-checks-panel.invalid-source-list-format'), t('knowledge.wiki.sections.wiki-checks-panel.write-source-ids-as-a-yaml-list-of-valid-source-ids-fr')],
  SOURCE_REFERENCE_MISSING: [t('knowledge.wiki.sections.wiki-checks-panel.referenced-source-not-found'), t('knowledge.wiki.sections.wiki-checks-panel.check-whether-the-source-was-removed-add-valid-evidenc')],
  SUMMARY_SOURCE_MISSING: [t('knowledge.wiki.sections.wiki-checks-panel.summary-has-no-linked-source'), t('knowledge.wiki.sections.wiki-checks-panel.check-the-original-material-and-add-its-source-id-to-s')],
  PAGE_SOURCE_MISSING: [t('knowledge.wiki.sections.wiki-checks-panel.knowledge-page-has-no-source-evidence'), t('knowledge.wiki.sections.wiki-checks-panel.check-the-page-s-claims-and-add-valid-sources-to-sourc')],
  PAGE_ID_DUPLICATE: [t('knowledge.wiki.sections.wiki-checks-panel.duplicate-page-id'), t('knowledge.wiki.sections.wiki-checks-panel.assign-a-different-stable-id-to-each-listed-page')],
  PAGE_TITLE_DUPLICATE: [t('knowledge.wiki.sections.wiki-checks-panel.duplicate-page-title'), t('knowledge.wiki.sections.wiki-checks-panel.check-whether-these-pages-cover-the-same-topic-use-dis')],
  PAGE_REGISTRY_MISSING: [t('knowledge.wiki.sections.wiki-checks-panel.page-is-not-registered'), t('knowledge.wiki.sections.wiki-checks-panel.refresh-the-wiki-and-run-the-check-again-to-confirm-th')],
  PAGE_REGISTRY_STALE: [t('knowledge.wiki.sections.wiki-checks-panel.page-index-is-out-of-date'), t('knowledge.wiki.sections.wiki-checks-panel.refresh-the-wiki-and-run-the-check-again-to-update-the')],
  LINK_BROKEN: [t('knowledge.wiki.sections.wiki-checks-panel.broken-link'), t('knowledge.wiki.sections.wiki-checks-panel.check-that-the-target-page-exists-and-the-relative-lin')],
  ASSET_MISSING: [t('knowledge.wiki.sections.wiki-checks-panel.image-asset-not-found'), t('knowledge.wiki.sections.wiki-checks-panel.check-the-image-path-and-confirm-the-file-still-exists')],
  INDEX_COVERAGE_MISSING: [t('knowledge.wiki.sections.wiki-checks-panel.page-is-missing-from-the-home-navigation'), t('knowledge.wiki.sections.wiki-checks-panel.add-a-link-to-this-knowledge-page-in-index-md')],
  PAGE_ORPHAN: [t('knowledge.wiki.sections.wiki-checks-panel.page-has-no-incoming-links'), t('knowledge.wiki.sections.wiki-checks-panel.add-a-link-to-this-page-from-the-navigation-or-a-relat')],
  SOURCE_SUMMARY_MISSING: [t('knowledge.wiki.sections.wiki-checks-panel.parsed-source-has-no-summary'), t('knowledge.wiki.sections.wiki-checks-panel.create-a-canonical-summary-page-backed-by-evidence-fro')],
  PAGE_REGISTRY_ORPHAN: [t('knowledge.wiki.sections.wiki-checks-panel.index-references-a-missing-page'), t('knowledge.wiki.sections.wiki-checks-panel.check-whether-the-page-was-deleted-or-moved-then-refre')],
}))
function issueTitle(item) {
  return issueHelp.value[item.code]?.[0] || item.code || t('knowledge.wiki.sections.wiki-checks-panel.issues-found')
}
function issueSuggestion(item) {
  return issueHelp.value[item.code]?.[1] || t('knowledge.wiki.sections.wiki-checks-panel.review-the-affected-content-make-corrections-and-run-t')
}
function issueDescription(item) {
  return String(item.message || '').replace(/^Linked page does not exist: /, t('knowledge.wiki.sections.wiki-checks-panel.link-target-does-not-exist'))
    .replace(/^Unresolved (?:markdown|wikilink) link: /, t('knowledge.wiki.sections.wiki-checks-panel.could-not-parse-link'))
    .replace(/^Image asset does not exist: /, t('knowledge.wiki.sections.wiki-checks-panel.image-asset-not-found-2'))
}
function severityLabel(value) {
  return severities.value.find(item => item.value === value)?.label || t('knowledge.wiki.sections.wiki-checks-panel.issue')
}
function openIssuePage(item) {
  if (pagePaths.value.has(item.page_path)) emit('open-page', item.page_path)
}

function formatDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(resolvedLocale.value, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
function metricValue(value) {
  return typeof value === 'number' ? `${Math.round(value * 1000) / 10}%` : '—'
}
</script>

<template>
  <div class="wiki-checks-content" :class="{ 'is-dark': isDark }">
    <section class="check-section" :aria-label="$t('knowledge.wiki.sections.wiki-checks-panel.health-check')">
      <div class="section-heading">
        <div><h3><i class="ri-shield-check-line" />{{ $t('knowledge.wiki.sections.wiki-checks-panel.health-check') }}</h3><p class="muted">{{ $t('knowledge.wiki.sections.wiki-checks-panel.check-links-citations-and-page-structure') }}</p></div>
        <button class="action-button" :disabled="linting" @click="emit('run-lint')"><i :class="linting ? 'ri-loader-4-line spin' : 'ri-play-line'" />{{ linting ? t('knowledge.wiki.sections.wiki-checks-panel.checking') : t('knowledge.wiki.sections.wiki-checks-panel.check') }}</button>
      </div>
      <template v-if="lintReport">
        <div class="check-counts" role="group" :aria-label="$t('knowledge.wiki.sections.wiki-checks-panel.filter-by-issue-level')">
          <button v-for="severity in severities" :key="severity.value" type="button" :class="[`metric-${severity.value}`, { selected: severityFilter === severity.value }]"
            :aria-pressed="severityFilter === severity.value" @click="severityFilter = severity.value">
            <i :class="severity.icon" /><b>{{ lintSummary[severity.value] || 0 }}</b> {{ severity.label }}
          </button>
        </div>
        <div class="issues-heading">
          <span role="status">{{ severityFilter === 'all' ? t('knowledge.wiki.sections.wiki-checks-panel.all-issues') : t('knowledge.wiki.sections.wiki-checks-panel.value-details', { value1: (filterLabel) }) }} · {{ filteredIssues.length }} {{ $t('knowledge.wiki.sections.wiki-checks-panel.items') }}</span>
          <button type="button" class="show-all" :aria-pressed="severityFilter === 'all'" @click="severityFilter = 'all'">{{ $t('knowledge.wiki.sections.wiki-checks-panel.view-all') }}</button>
        </div>
        <p v-if="hasMissingDetails" class="empty-hint">{{ $t('knowledge.wiki.sections.wiki-checks-panel.some-issue-details-are-missing-select-check-to-generat') }}</p>
        <ol v-if="filteredIssues.length" class="issue-list" :aria-label="$t('knowledge.wiki.sections.wiki-checks-panel.health-check-issues')">
          <li v-for="(item, index) in filteredIssues" :key="`${item.code}:${item.page_path || item.source_id || ''}:${index}`" class="issue-card">
            <div class="issue-title"><span class="issue-severity" :class="`metric-${item.severity}`">{{ severityLabel(item.severity) }}</span><h4>{{ issueTitle(item) }}</h4></div>
            <button v-if="pagePaths.has(item.page_path)" type="button" class="issue-page" :aria-label="t('knowledge.wiki.sections.wiki-checks-panel.open-page-value', { value1: (item.page_path) })" @click="openIssuePage(item)"><i class="ri-file-text-line" /><span>{{ item.page_path }}</span><i class="ri-arrow-right-up-line" /></button>
            <p v-else-if="item.page_path" class="issue-location">{{ $t('knowledge.wiki.sections.wiki-checks-panel.affected-pages') }}{{ item.page_path }}{{ $t('knowledge.wiki.sections.wiki-checks-panel.not-in-the-current-page-list') }}</p>
            <p v-if="item.source_id" class="issue-location">{{ $t('knowledge.wiki.sections.wiki-checks-panel.source') }}{{ item.source_id }}</p>
            <p v-if="item.message" class="issue-description">{{ issueDescription(item) }}</p>
            <p class="issue-suggestion"><strong>{{ $t('knowledge.wiki.sections.wiki-checks-panel.suggested-action') }}</strong>{{ issueSuggestion(item) }}</p>
            <details v-if="item.code" class="issue-technical"><summary>{{ $t('knowledge.wiki.sections.wiki-checks-panel.check-code') }}</summary><code>{{ item.code }}</code></details>
          </li>
        </ol>
        <p v-else-if="!hasMissingDetails" class="empty-hint">{{ issues.length ? t('knowledge.wiki.sections.wiki-checks-panel.no-value-found-try-another-issue-level', { value1: (filterLabel) }) : t('knowledge.wiki.sections.wiki-checks-panel.no-issues-found') }}</p>
      </template>
      <p v-else class="empty-hint">{{ $t('knowledge.wiki.sections.wiki-checks-panel.not-checked-yet-you-can-run-a-local-check-anytime') }}</p>
    </section>

    <section class="check-section" :aria-label="$t('knowledge.wiki.sections.wiki-checks-panel.ai-semantic-review')">
      <div class="section-heading">
        <div><h3><i class="ri-sparkling-2-line" />{{ $t('knowledge.wiki.sections.wiki-checks-panel.ai-semantic-review') }}</h3><p class="muted">{{ $t('knowledge.wiki.sections.wiki-checks-panel.check-semantic-consistency-across-knowledge-pages') }}</p></div>
        <button class="action-button" :disabled="!semanticAuditEnabled || auditing" @click="emit('run-semantic-audit')"><i :class="auditing ? 'ri-loader-4-line spin' : 'ri-play-line'" />{{ auditing ? t('knowledge.wiki.sections.wiki-checks-panel.reviewing') : t('knowledge.wiki.sections.wiki-checks-panel.review') }}</button>
      </div>
      <p class="empty-hint">{{ semanticAuditEnabled ? (semanticAudit?.created_at ? t('knowledge.wiki.sections.wiki-checks-panel.last-reviewed-value', { value1: (formatDate(semanticAudit.created_at)) }) : t('knowledge.wiki.sections.wiki-checks-panel.enabled-not-run-yet')) : t('knowledge.wiki.sections.wiki-checks-panel.enable-this-in-wikiagent-settings') }}</p>
    </section>

    <section class="check-section" :aria-label="$t('knowledge.wiki.sections.wiki-checks-panel.retrieval-evaluation')">
      <div class="section-heading">
        <div><h3><i class="ri-line-chart-line" />{{ $t('knowledge.wiki.sections.wiki-checks-panel.retrieval-evaluation') }}</h3><p class="muted">{{ $t('knowledge.wiki.sections.wiki-checks-panel.evaluate-search-results-and-citation-quality-without-c') }}</p></div>
        <button class="action-button" :disabled="evaluating" @click="emit('run-evaluation')"><i :class="evaluating ? 'ri-loader-4-line spin' : 'ri-play-line'" />{{ evaluating ? t('knowledge.wiki.sections.wiki-checks-panel.evaluating') : t('knowledge.wiki.sections.wiki-checks-panel.run-evaluation') }}</button>
      </div>
      <p v-if="!evaluation" class="empty-hint">{{ $t('knowledge.wiki.sections.wiki-checks-panel.no-evaluation-report-yet-run-an-evaluation-to-see-how') }}</p>
      <template v-else>
        <div class="evaluation-meta"><span>{{ evaluation.case_count || 0 }} {{ $t('knowledge.wiki.sections.wiki-checks-panel.test-cases') }}</span><span>{{ evaluation.status === 'empty' ? t('knowledge.wiki.sections.wiki-checks-panel.evaluation-set-is-empty') : t('knowledge.wiki.sections.wiki-checks-panel.most-recent-evaluation') }}</span><time>{{ formatDate(evaluation.created_at) }}</time></div>
        <div class="evaluation-metrics">
          <div><span>Recall@5</span><strong :class="{ 'has-value': evaluation.metrics?.recall_at_5 != null }">{{ metricValue(evaluation.metrics?.recall_at_5) }}</strong></div>
          <div><span>Recall@10</span><strong :class="{ 'has-value': evaluation.metrics?.recall_at_10 != null }">{{ metricValue(evaluation.metrics?.recall_at_10) }}</strong></div>
          <div><span>MRR</span><strong :class="{ 'has-value': evaluation.metrics?.mrr != null }">{{ metricValue(evaluation.metrics?.mrr) }}</strong></div>
          <div><span>{{ $t('knowledge.wiki.sections.wiki-checks-panel.citation-accuracy') }}</span><strong :class="{ 'has-value': evaluation.metrics?.citation_validity != null, 'fully-valid': evaluation.metrics?.citation_validity === 1 }">{{ metricValue(evaluation.metrics?.citation_validity) }}</strong></div>
        </div>
        <details v-if="health?.scores" class="health-details"><summary>{{ $t('knowledge.wiki.sections.wiki-checks-panel.quality-metrics') }}</summary><div class="health-scores"><span>{{ $t('knowledge.wiki.sections.wiki-checks-panel.search') }} <b>{{ metricValue(health.scores.search) }}</b></span><span>{{ $t('knowledge.wiki.sections.wiki-checks-panel.citations') }} <b>{{ metricValue(health.scores.citation) }}</b></span><span>{{ $t('knowledge.wiki.sections.wiki-checks-panel.coverage') }} <b>{{ metricValue(health.scores.coverage) }}</b></span><span>{{ $t('knowledge.wiki.sections.wiki-checks-panel.structure') }} <b>{{ metricValue(health.scores.lint) }}</b></span></div></details>
      </template>
    </section>
  </div>
</template>

<style scoped>
.wiki-checks-content { display: flex; flex-direction: column; gap: 24px; color: var(--ui-text-main); min-width: 0; font-size: 12px; --wiki-info: var(--ui-brand-600); --wiki-success: #047857; --wiki-warning: #b45309; --wiki-error: #b91c1c; }
.wiki-checks-content.is-dark { --wiki-info: var(--ui-brand-400); --wiki-success: #6ee7b7; --wiki-warning: #fcd34d; --wiki-error: #fca5a5; }
.check-section + .check-section { padding-top: 24px; border-top: 1px solid var(--ui-border-panel); }
.section-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
h3 { display: flex; align-items: center; gap: 7px; margin: 0; font-size: 13px; font-weight: 650; }
h3 i { color: var(--wiki-info); font-size: 15px; }
.muted { margin: 5px 0 0; color: var(--ui-text-aux); font-size: 11px; line-height: 1.7; }
.action-button { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 32px; padding: 0 10px; border: 1px solid var(--ui-border-card); border-radius: 7px; color: var(--ui-text-sub); font-size: 12px; white-space: nowrap; flex-shrink: 0; transition: background-color .15s; }
.action-button:hover { background: var(--ui-bg-3); }
button:disabled { opacity: .5; cursor: not-allowed; }
button:focus-visible, summary:focus-visible { outline: 2px solid var(--ui-brand-400); outline-offset: 3px; }
.empty-hint { margin: 14px 0 0; padding: 12px 14px; background: var(--ui-bg-2); border-radius: 8px; font-size: 11px; line-height: 1.8; color: var(--ui-text-aux); }
.check-counts { display: flex; flex-wrap: wrap; gap: 8px; padding-top: 14px; font-size: 11px; }
.check-counts > button { display: inline-flex; align-items: center; gap: 5px; padding: 6px 9px; border: 1px solid transparent; border-radius: 6px; background: color-mix(in srgb, currentColor 7%, var(--ui-bg-1)); font-weight: 550; white-space: nowrap; cursor: pointer; }
.check-counts > button:hover { background: color-mix(in srgb, currentColor 13%, var(--ui-bg-1)); }
.check-counts > button.selected { border-color: currentColor; }
.check-counts b { color: inherit; font-weight: 650; font-size: 14px; font-variant-numeric: tabular-nums; }
.metric-info { color: var(--wiki-info); }
.metric-warning { color: var(--wiki-warning); }
.metric-error { color: var(--wiki-error); }
.issues-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 16px; color: var(--ui-text-aux); font-size: 11px; }
.show-all { color: var(--wiki-info); padding: 5px 0 5px 8px; cursor: pointer; }
.issue-list { list-style: none; padding: 0; margin: 10px 0 0; display: flex; flex-direction: column; gap: 10px; }
.issue-card { border: 1px solid var(--ui-border-card); border-radius: 8px; padding: 12px; background: var(--ui-bg-2); }
.issue-title { display: flex; align-items: center; gap: 8px; }
.issue-title h4 { margin: 0; font-size: 12px; font-weight: 600; overflow-wrap: anywhere; }
.issue-severity { font-size: 10px; padding: 2px 5px; border-radius: 4px; background: color-mix(in srgb, currentColor 8%, var(--ui-bg-2)); white-space: nowrap; }
.issue-page { display: flex; align-items: flex-start; gap: 5px; width: 100%; text-align: left; color: var(--wiki-info); font-size: 11px; line-height: 1.7; margin-top: 9px; padding: 3px 0; cursor: pointer; }
.issue-page span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.issue-page:hover span { text-decoration: underline; }
.issue-location { color: var(--ui-text-aux); font-size: 11px; line-height: 1.7; margin-top: 8px; overflow-wrap: anywhere; }
.issue-description { color: var(--ui-text-sub); font-size: 11px; line-height: 1.8; margin: 8px 0; overflow-wrap: anywhere; white-space: pre-wrap; }
.issue-suggestion { color: var(--ui-text-aux); font-size: 11px; line-height: 1.8; overflow-wrap: anywhere; }
.issue-suggestion strong { display: block; color: var(--ui-text-sub); font-size: 10px; font-weight: 550; margin-bottom: 3px; }
.issue-technical summary { padding-bottom: 0; color: var(--ui-text-aux); font-size: 10px; }
.issue-technical code { display: block; font-size: 10px; color: var(--ui-text-aux); margin-top: 6px; overflow-wrap: anywhere; }
.evaluation-meta { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 18px; font-size: 10px; color: var(--ui-text-aux); }
.evaluation-meta time { margin-left: auto; }
.evaluation-metrics { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 16px 24px; margin-top: 18px; }
.evaluation-metrics > div { display: flex; flex-direction: column; gap: 6px; }
.evaluation-metrics span { font-size: 11px; color: var(--ui-text-aux); }
.evaluation-metrics strong { font-size: 19px; font-weight: 600; font-variant-numeric: tabular-nums; }
.evaluation-metrics strong.has-value { color: var(--wiki-info); }
.evaluation-metrics strong.fully-valid { color: var(--wiki-success); }
.health-details { margin-top: 16px; border-top: 1px solid var(--ui-border-card); }
summary { padding: 10px 0; color: var(--ui-text-sub); cursor: pointer; font-size: 11px; }
.health-scores { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; color: var(--ui-text-aux); font-size: 11px; }
.health-scores b { color: var(--wiki-info); font-weight: 600; }
@keyframes spin { to { transform: rotate(360deg); } }
.spin { animation: spin 1s linear infinite; }
@media (prefers-reduced-motion: reduce) { .spin { animation: none; } .action-button { transition: none; } }
</style>
