<script setup>
import { t } from '@/i18n'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useSettingsStore } from '@/stores/settings'
import { useWikiStore } from '@/stores/wiki'
import { useMessage } from '@/components/MsMessage/useMessage'
import MainContent from '@/components/layout/MainContent.vue'
import WikiSidebar from './sections/WikiSidebar.vue'
import WikiPageList from './sections/WikiPageList.vue'
import WikiReader from './sections/WikiReader.vue'
import WikiInspector from './sections/WikiInspector.vue'
import WikiReviewPanel from './sections/WikiReviewPanel.vue'
import WikiChecksPanel from './sections/WikiChecksPanel.vue'
import WikiCreateModal from './sections/WikiCreateModal.vue'
import WikiDeleteConfirmModal from './sections/WikiDeleteConfirmModal.vue'
import WikiSourceDeleteConfirmModal from './sections/WikiSourceDeleteConfirmModal.vue'
import WikiSourcePicker from './sections/WikiSourcePicker.vue'
import WikiAgentSettingsModal from './sections/WikiAgentSettingsModal.vue'
import PdfProcessingSettingsModal from '@/views/docs/sections/PdfProcessingSettingsModal.vue'
import MediaDetailModal from '@/components/media/MediaDetailModal.vue'

import { useWikiLayout } from './hooks/useWikiLayout.js'
import { useWikiPolling } from './hooks/useWikiPolling.js'
import { useWikiSources } from './hooks/useWikiSources.js'
import { useWikiReview } from './hooks/useWikiReview.js'

const router = useRouter()
const appStore = useAppStore()
const settingsStore = useSettingsStore()
const wikiStore = useWikiStore()
const msg = useMessage()

const isDark = computed(() => appStore.isDark)
const isReady = computed(() => settingsStore.isWorkspaceReady)
const selectedWiki = computed(() => wikiStore.currentWikiSummary)
const selectedAgent = computed(() => wikiStore.currentWiki?.agent || selectedWiki.value?.agent || null)
const showCreate = ref(false)
const showDelete = ref(false)
const showAgentSettings = ref(false)
const showInspectorDrawer = ref(false)
const reviewInspectorTab = ref('status')
const readerMode = ref('page')
const createError = ref('')
const deleteError = ref('')
const deletingWiki = ref(false)
const deleteTarget = ref(null)
const refreshingWiki = ref(false)
const inspectorVersion = ref(0)
watch(() => wikiStore.currentWikiId, () => {
  readerMode.value = 'page'
  inspectorVersion.value += 1
}, { flush: 'sync' })
onBeforeUnmount(() => {
  inspectorVersion.value += 1
  wikiStore.closeSourceExtract()
})

const { wikiRootRef, isDesktopLayout, sidebarWidth, pageListWidth, activeResize, wikiShellStyle, startResize } = useWikiLayout()
const { armWikiPoller, startWikiPoller } = useWikiPolling({ wikiStore, selectedAgent })
const {
  showSourcePicker, showSourceDelete, showDocumentProcessingSettings, showMediaDetail, mediaDetailItem,
  sourceError, sourceDeleteError, sourceAdding, sourceDeleteTarget, deletingSourceId, reparseSourceId, ocrSourceId,
  wikiWebSettings, wikiWebProviders, wikiWebJobs, wikiWebSubmitting, wikiPdfSettings,
  loadWikiWebSettings, loadWikiWebJobs, bindWebJobUpdates, openWikiWebSettings, saveWikiWebSettings,
  addUrlSource, retryWikiWebJob, deleteWikiWebJob, clearWikiWebJobs, openWikiWebSource, openSourcePicker,
  addDocSource, addNoteSource, reparseSource, openWikiMedia, reanalyzeWikiMedia, runOcr, openDeleteSource, confirmDeleteSource,
} = useWikiSources({ wikiStore, msg, selectedWiki, armWikiPoller, showInspectorDrawer, reviewInspectorTab, revision: inspectorVersion })
const {
  lintingWiki, auditingWiki, maintainingWiki, loadingProposals, reviewBusy, evaluatingWiki, selectedProposal, reviewActionError,
  openCheckedPage, runWikiLint, runSemanticAudit, runWikiMaintenance, loadReviewQueue, openReviewQueue, openWikiStatus,
  selectProposal, reviewProposalAction, applyProposalAction, runWikiEvaluation, changeInspectorTab,
} = useWikiReview({ wikiStore, msg, selectedWiki, selectedAgent, readerMode, showInspectorDrawer, reviewInspectorTab, revision: inspectorVersion })

onMounted(async () => {
  if (!isReady.value) return
  await wikiStore.loadWikis()
  await wikiStore.loadOcrProviders().catch(() => {})
  if (wikiStore.currentWikiId) await wikiStore.openWiki(wikiStore.currentWikiId)
  startWikiPoller()
  await loadWikiWebSettings()
  await loadWikiWebJobs()
  bindWebJobUpdates()
})

watch(() => settingsStore.workDirRoot, async (root) => {
  if (!root) return
  await wikiStore.loadWikis()
  await wikiStore.loadOcrProviders().catch(() => {})
  if (wikiStore.currentWikiId) await wikiStore.openWiki(wikiStore.currentWikiId)
  startWikiPoller()
})
async function createWiki(data) {
  createError.value = ''
  try {
    const created = await wikiStore.createWiki(data)
    showCreate.value = false
    await wikiStore.openWiki(created.id)
    msg.success(t('knowledge.wiki.wiki-created'))
  } catch (err) {
    createError.value = err.message
    msg.error(err.message || t('knowledge.wiki.could-not-create-wiki'))
  }
}

function openDeleteWiki(wiki) {
  if (!wiki) return
  deleteTarget.value = wiki
  deleteError.value = ''
  showDelete.value = true
}

async function confirmDeleteWiki() {
  if (!deleteTarget.value || deletingWiki.value) return
  deletingWiki.value = true
  deleteError.value = ''
  try {
    await wikiStore.deleteWiki(deleteTarget.value.id)
    showDelete.value = false
    deleteTarget.value = null
    msg.success(t('knowledge.wiki.wiki-deleted'))
  } catch (err) {
    deleteError.value = err.message || t('knowledge.wiki.could-not-delete-wiki')
    msg.error(deleteError.value)
  } finally {
    deletingWiki.value = false
  }
}

function openCreateModal() {
  createError.value = ''
  showCreate.value = true
}

async function openWiki(id) {
  await wikiStore.openWiki(id)
}

async function refreshWiki() {
  if (refreshingWiki.value) return
  refreshingWiki.value = true
  try {
    await wikiStore.refreshCurrentWiki()
  } catch (err) {
    const message = err.message || t('knowledge.wiki.could-not-refresh-wiki')
    wikiStore.error = message
    msg.error(message)
  } finally {
    setTimeout(() => {
      refreshingWiki.value = false
    }, 180)
  }
}

async function openPage(pagePath) {
  if (/^(?:\/?sources[\\/])/.test(String(pagePath || ''))) return
  readerMode.value = 'page'
  try {
    await wikiStore.readPage(resolveWikiPagePath(pagePath))
  } catch (err) {
    wikiStore.error = err.message
  }
}

async function openSourceExtract(target) {
  const { sourceId, location } = typeof target === 'string' ? { sourceId: target } : target || {}
  if (!wikiStore.currentWikiId) return
  showInspectorDrawer.value = false
  readerMode.value = 'source'
  await wikiStore.openSourceExtract(sourceId, location)
}

function changeReaderMode(mode) {
  readerMode.value = mode === 'source' ? 'source' : 'page'
}

function slugText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function resolveWikiPagePath(inputPath) {
  const raw = String(inputPath || '').trim().replace(/\\/g, '/').replace(/^\/+/, '')
  if (!raw) return 'index.md'
  const pages = wikiStore.pages || []
  const exact = pages.find(page => page.path === raw)
  if (exact) return exact.path
  const withMd = raw.toLowerCase().endsWith('.md') ? raw : `${raw}.md`
  const exactMd = pages.find(page => page.path === withMd || page.path.endsWith(`/${withMd}`))
  if (exactMd) return exactMd.path
  const rawSlug = slugText(raw.replace(/\.md$/i, '').split('/').pop())
  const fuzzy = pages.find(page => {
    const titleSlug = slugText(page.title || '')
    const fileSlug = slugText(String(page.path || '').replace(/\.md$/i, '').split('/').pop())
    return titleSlug === rawSlug || fileSlug === rawSlug
  })
  return fuzzy?.path || withMd
}

async function saveAgentConfig(config) {
  try {
    await wikiStore.updateAgentConfig(config)
    showAgentSettings.value = false
    msg.success(t('knowledge.wiki.wikiagent-settings-saved'))
  } catch (err) {
    msg.error(err.message || t('knowledge.wiki.could-not-save-wikiagent-settings'))
  }
}

function openOcrSettings() {
  router.push('/settings/ocr')
}
</script>

<template>
  <div ref="wikiRootRef" class="flex h-full overflow-hidden">
    <aside
      class="wiki-sidebar-shell shrink-0 flex flex-col overflow-hidden"
      :class="isDark ? 'bg-d1 border-d4' : 'bg-l1 border-bdrL'"
      :style="{ width: isDesktopLayout ? `${sidebarWidth}px` : '282px' }">
      <WikiSidebar
        :wikis="wikiStore.wikis"
        :current-wiki-id="wikiStore.currentWikiId"
        :is-ready="isReady"
        :is-dark="isDark"
        @create="openCreateModal"
        @open="openWiki"
        @delete="openDeleteWiki"
      />
    </aside>

    <div
      v-if="isDesktopLayout"
      class="wiki-resize-handle"
      :class="[isDark ? 'bg-d0' : 'bg-l0', activeResize === 'sidebar' ? 'is-active' : '']"
      role="separator"
      aria-orientation="vertical"
      :title="$t('knowledge.wiki.drag-to-resize-wiki-panels')"
      @pointerdown="startResize('sidebar', $event)">
      <span />
    </div>

    <MainContent padding="p-0">
      <div class="wiki-shell h-full overflow-hidden" :class="isDark ? 'bg-d0' : 'bg-l0'" :style="wikiShellStyle">
        <div class="wiki-pages border-r" :class="isDark ? 'border-d4' : 'border-bdrL'">
          <WikiPageList
            :root-pages="wikiStore.rootPages"
            :content-pages="wikiStore.contentPages"
            :current-page-path="wikiStore.currentPagePath"
            :has-wiki="!!selectedWiki"
            :refreshing="refreshingWiki"
            :is-dark="isDark"
            @open-page="openPage"
            @refresh="refreshWiki"
          />
        </div>

        <div
          v-if="isDesktopLayout"
          class="wiki-resize-handle wiki-resize-handle--inner"
          :class="[isDark ? 'bg-d0' : 'bg-l0', activeResize === 'pages' ? 'is-active' : '']"
          role="separator"
          aria-orientation="vertical"
          :title="$t('knowledge.wiki.drag-to-resize-the-page-list')"
          @pointerdown="startResize('pages', $event)">
          <span />
        </div>

        <div class="wiki-reader min-w-0">
          <WikiReader
            :key="wikiStore.currentWikiId"
            :wiki="selectedWiki"
            :agent="selectedAgent"
            :page="wikiStore.currentPage"
            :sources="wikiStore.sources"
            :source-extract="wikiStore.sourceExtract"
            :reader-mode="readerMode"
            :error="wikiStore.error"
            :source-error="sourceError"
            :is-dark="isDark"
            @add-source="openSourcePicker"
            @open-page="openPage"
            @open-source-extract="openSourceExtract"
            @change-mode="changeReaderMode"
            @open-status="openWikiStatus"
            @open-review-queue="openReviewQueue"
            @configure-agent="showAgentSettings = true"
          />
        </div>

        <Transition name="drawer-fade">
          <div v-if="showInspectorDrawer" class="drawer-layer">
            <div class="drawer-backdrop" @click="showInspectorDrawer = false" />
            <div class="wiki-inspector drawer-panel border-l" :class="isDark ? 'border-d4 shadow-[0_20px_60px_rgba(0,0,0,0.36)]' : 'border-bdrL shadow-[0_20px_60px_rgba(15,23,42,0.16)]'">
              <WikiInspector
                :key="wikiStore.currentWikiId"
                :wiki="selectedWiki"
                :agent="selectedAgent"
                :sources="wikiStore.sources"
                :jobs="wikiStore.jobs"
                :ocr-providers="wikiStore.ocrProviders"
                :ocr-jobs="wikiStore.ocrJobs"
                :maintaining="maintainingWiki"
                :reparse-source-id="reparseSourceId"
                :ocr-source-id="ocrSourceId"
                :delete-source-id="deletingSourceId"
                :is-dark="isDark"
                :initial-tab="reviewInspectorTab"
                :review-count="wikiStore.proposals.length"
                @configure-ocr="openOcrSettings"
                @reparse-source="reparseSource"
                @run-ocr="runOcr"
                @delete-source="openDeleteSource"
                @open-media="openWikiMedia"
                @view-source-extract="openSourceExtract"
                @run-maintenance="runWikiMaintenance"
                @close="showInspectorDrawer = false"
                @tab-change="changeInspectorTab"
              >
                <template #review>
                  <WikiReviewPanel
                    :proposals="wikiStore.proposals"
                    :selected-proposal="selectedProposal"
                    :loading="loadingProposals"
                    :review-busy="reviewBusy"
                    :action-error="reviewActionError"
                    :is-dark="isDark"
                    @refresh="loadReviewQueue"
                    @select="selectProposal"
                    @reject="proposal => reviewProposalAction(proposal, 'rejected')"
                    @confirm="proposal => reviewProposalAction(proposal, 'confirmed')"
                    @apply="applyProposalAction"
                  />
                </template>
                <template #checks>
                  <WikiChecksPanel
                    :lint-report="wikiStore.lintReport"
                    :pages="wikiStore.pages"
                    :semantic-audit="wikiStore.semanticAudit"
                    :semantic-audit-enabled="!!selectedAgent?.semantic_audit?.enabled"
                    :evaluation="wikiStore.evaluation"
                    :health="wikiStore.evaluationHealth"
                    :linting="lintingWiki"
                    :auditing="auditingWiki"
                    :evaluating="evaluatingWiki"
                    :is-dark="isDark"
                    @run-lint="runWikiLint"
                    @run-semantic-audit="runSemanticAudit"
                    @run-evaluation="runWikiEvaluation"
                    @open-page="openCheckedPage"
                  />
                </template>
              </WikiInspector>
            </div>
          </div>
        </Transition>
      </div>
    </MainContent>

    <MediaDetailModal
      v-if="showMediaDetail"
      v-model:show="showMediaDetail"
      :is-dark="isDark"
      :item="mediaDetailItem"
      @reanalyze="reanalyzeWikiMedia" />

    <WikiCreateModal
      :show="showCreate"
      :is-dark="isDark"
      :external-error="createError"
      @close="showCreate = false"
      @create="createWiki"
    />

    <WikiDeleteConfirmModal
      :show="showDelete"
      :wiki="deleteTarget"
      :is-dark="isDark"
      :busy="deletingWiki"
      :external-error="deleteError"
      @close="showDelete = false"
      @confirm="confirmDeleteWiki"
    />

    <WikiSourceDeleteConfirmModal
      :show="showSourceDelete"
      :source="sourceDeleteTarget"
      :is-dark="isDark"
      :busy="!!deletingSourceId"
      :external-error="sourceDeleteError"
      @close="showSourceDelete = false"
      @confirm="confirmDeleteSource"
    />

    <WikiSourcePicker
      :show="showSourcePicker"
      :is-dark="isDark"
      :busy="sourceAdding"
      :external-error="sourceError"
      :web-settings="wikiWebSettings"
      :web-providers="wikiWebProviders"
      :web-jobs="wikiWebJobs"
      :web-submitting="wikiWebSubmitting"
      @close="showSourcePicker = false"
      @add-doc="addDocSource"
      @add-note="addNoteSource"
      @add-url="addUrlSource"
      @open-web-settings="openWikiWebSettings"
      @retry-web-job="retryWikiWebJob"
      @delete-web-job="deleteWikiWebJob"
      @clear-web-jobs="clearWikiWebJobs"
      @open-web-source="openWikiWebSource"
    />

    <PdfProcessingSettingsModal
      v-model:show="showDocumentProcessingSettings"
      :is-dark="isDark"
      :settings="wikiPdfSettings"
      initial-tab="web"
      :web-settings="wikiWebSettings"
      :web-providers="wikiWebProviders"
      @save="close => close?.()"
      @save-web-settings="saveWikiWebSettings" />

    <WikiAgentSettingsModal
      :show="showAgentSettings"
      :agent="selectedAgent"
      :model-options="settingsStore.chatModelOptions"
      :default-model-label="settingsStore.getModelName(settingsStore.defaultModels.chat)"
      :global-web-research-enabled="!!settingsStore.wikiWebResearchSettings?.enabled"
      :is-dark="isDark"
      @close="showAgentSettings = false"
      @save="saveAgentConfig"
    />

  </div>
</template>

<style scoped>
.wiki-sidebar-shell {
  min-width: 220px;
  max-width: 380px;
  border-right-width: 1px;
}
.wiki-shell {
  display: grid;
  position: relative;
  grid-template-columns: 252px 6px minmax(0, 1fr);
}
.wiki-pages,
.wiki-reader {
  min-height: 0;
  overflow: hidden;
}
.wiki-resize-handle {
  position: relative;
  width: 6px;
  min-width: 6px;
  height: 100%;
  cursor: col-resize;
  flex-shrink: 0;
  touch-action: none;
  z-index: 12;
}
.wiki-resize-handle--inner {
  z-index: 6;
}
.wiki-resize-handle span {
  position: absolute;
  inset: 0 1px;
  border-radius: 999px;
  background: transparent;
  transition: background-color 0.16s ease, transform 0.16s ease;
}
.wiki-resize-handle:hover span,
.wiki-resize-handle.is-active span {
  background: rgba(74, 108, 255, 0.32);
  transform: scaleX(1.12);
}
.drawer-layer {
  position: absolute;
  inset: 0;
  z-index: 20;
  pointer-events: none;
}
.drawer-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(8, 10, 20, 0.30);
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
  pointer-events: auto;
}
.drawer-panel {
  position: absolute;
  top: 0;
  right: 0;
  width: min(420px, 100%);
  height: 100%;
  pointer-events: auto;
}
.drawer-fade-enter-active,
.drawer-fade-leave-active {
  transition: opacity 0.16s ease;
}
.drawer-fade-enter-from,
.drawer-fade-leave-to {
  opacity: 0;
}
.drawer-fade-enter-active .drawer-panel,
.drawer-fade-leave-active .drawer-panel {
  transition: transform 0.18s ease;
}
.drawer-fade-enter-from .drawer-panel,
.drawer-fade-leave-to .drawer-panel {
  transform: translateX(18px);
}
@media (max-width: 1180px) {
  .wiki-shell {
    grid-template-columns: 220px 6px minmax(0, 1fr);
  }
}
@media (max-width: 860px) {
  .wiki-shell {
    grid-template-columns: minmax(0, 1fr);
  }
  .wiki-pages {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .drawer-fade-enter-active, .drawer-fade-leave-active,
  .drawer-fade-enter-active .drawer-panel, .drawer-fade-leave-active .drawer-panel,
  .wiki-resize-handle span {
    transition: none;
  }
}
</style>
