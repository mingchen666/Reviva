<script setup>
import { computed } from 'vue'
import { useAppStore } from '@/stores/app'
import MsModal from '@/components/MsModal/MsModal.vue'
import { useWorkspaceDirectoryManager } from '@/composables/useWorkspaceDirectoryManager'
import { resolvedLocale, t } from '@/i18n'
import DirectoryFeedback from './DirectoryFeedback.vue'

const appStore = useAppStore()
const isDark = computed(() => appStore.isDark)
const isEnglish = computed(() => resolvedLocale.value === 'en')
const copy = (key, params) => t(`settings.directory.${key}`, params)

const {
  workspaceState,
  pendingWorkspace,
  workspaces,
  workDirRoot,
  isReady,
  verifying,
  verifyResult,
  showChangeModeModal,
  showMigrateModal,
  showRestartPrompt,
  showRestartModal,
  requiresImmediateRestart,
  pendingNewPath,
  migrating,
  migrateResult,
  restarting,
  cleaningMigration,
  canCleanupFailedMigration,
  relaunchApp,
  dismissRestartPrompt,
  selectNewDir,
  firstTimeSetup,
  createIndependentWorkspace,
  openExistingWorkspace,
  prepareMigration,
  confirmMigration,
  cleanupFailedMigration,
  cancelMigration,
  switchWorkspace,
  cancelPendingSwitch,
  verify,
} = useWorkspaceDirectoryManager()

const restartMessage = computed(() => copy('restart.selected', { name: pendingWorkspace.value?.name || copy('restart.fallback') }))
const restartNote = computed(() => copy(requiresImmediateRestart.value ? 'restart.first' : 'restart.defer'))
</script>

<template>
  <div class="directory max-w-6xl mx-auto px-6 lg:px-8 py-6 space-y-5" :class="{ 'is-english': isEnglish }">
    <!-- Auth Root Directory -->
    <div class="rounded-xl p-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-2 mb-1" :class="{ 'flex-wrap': isEnglish }">
        <i class="ri-folder-shield-line text-emerald-400 text-[14px]" />
        <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('title') }}</span>
        <span
          v-if="!isReady"
          class="ctx-pill ml-auto"
          :class="
            isDark
              ? 'bg-red-400/8 text-red-400 border border-red-400/20'
              : 'bg-red-50 text-red-500 border border-red-100'
          ">
          {{ copy('required') }}
        </span>
        <span
          v-else
          class="ctx-pill ml-auto"
          :class="
            isDark
              ? 'bg-emerald-400/8 text-emerald-400 border border-emerald-400/20'
              : 'bg-emerald-50 text-emerald-600 border border-emerald-100'
          ">
          {{ copy('configured') }}
        </span>
      </div>
      <p class="text-[11px] mb-3" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
        {{ copy('intro') }}
      </p>

      <!-- "What is this?" friendly explainer -->
      <div
        class="mb-3 rounded-lg p-3 flex items-start gap-2.5"
        :class="isDark ? 'bg-brand-400/6 border border-brand-400/15' : 'bg-brand-50/60 border border-brand-100'">
        <i
          class="ri-lightbulb-flash-line text-[14px] mt-[1px] shrink-0"
          :class="isDark ? 'text-brand-400' : 'text-brand-500'" />
        <div class="text-[11px] leading-relaxed space-y-1" :class="isDark ? 'text-wt-aux' : 'text-lt-sub'">
          <div class="font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-main'">{{ copy('about') }}</div>
          <i18n-t keypath="settings.directory.explanation" scope="global" tag="div">
            <template #root><span class="font-semibold" :class="isDark ? 'text-brand-400' : 'text-brand-500'">{{ copy('root') }}</span></template>
          </i18n-t>
          <i18n-t keypath="settings.directory.location" scope="global" tag="div">
            <template #folders><span class="font-mono" :class="isDark ? 'text-wt-sub' : 'text-lt-main'">docs/ · notes/ · agents/ · skills/ · .reviva/</span></template>
          </i18n-t>
        </div>
      </div>

      <!-- Restart prompt (shown after init/migration succeeds) -->
      <div
        v-if="showRestartPrompt"
        class="restart-banner mb-3 rounded-lg p-3 flex items-start gap-2.5"
        :class="[isEnglish ? 'flex-wrap' : '', isDark ? 'bg-amber-400/8 border border-amber-400/20' : 'bg-amber-50 border border-amber-200']">
        <i
          class="ri-restart-line text-[14px] mt-[1px] shrink-0"
          :class="isDark ? 'text-amber-400' : 'text-amber-500'" />
        <div class="flex-1 min-w-0">
          <div class="text-[11.5px] font-semibold mb-0.5" :class="isDark ? 'text-amber-400' : 'text-amber-700'">
            {{ copy(requiresImmediateRestart ? 'restart.required' : 'restart.suggested') }}
          </div>
          <div class="text-[10.5px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
            {{ restartMessage }} {{ restartNote }}
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0" :class="isEnglish ? 'flex-wrap ml-auto' : ''">
          <button
            v-if="!requiresImmediateRestart"
            @click="dismissRestartPrompt"
            class="h-7 px-2.5 rounded-lg text-[10.5px] font-medium transition-colors"
            :class="
              isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/4' : 'text-lt-sub hover:text-lt-main hover:bg-l4'
            ">
            {{ copy('restart.dismiss') }}
          </button>
          <button
            @click="relaunchApp"
            :disabled="restarting"
            class="h-7 px-3 rounded-lg text-[10.5px] font-medium transition-colors flex items-center gap-1 disabled:opacity-50"
            :class="
              isDark
                ? 'bg-amber-400/15 text-amber-400 hover:bg-amber-400/25 border border-amber-400/30'
                : 'bg-amber-500 text-white hover:bg-amber-600'
            ">
            <i v-if="restarting" class="ri-loader-4-line animate-spin text-[10px]" />
            <i v-else class="ri-restart-line text-[10px]" />
            {{ copy(restarting ? 'restart.busy' : 'restart.now') }}
          </button>
        </div>
      </div>

      <!-- Path display + actions -->
      <div class="flex items-center gap-2 mb-2 flex-wrap">
        <div
          class="flex-1 min-w-[200px] flex items-center gap-2 px-3 rounded-lg"
          :class="[isEnglish ? 'min-h-9 py-1' : 'h-9', isDark ? 'bg-d0 border border-d4' : 'bg-l2 border border-bdrF']">
          <i class="ri-folder-line text-[15px] text-emerald-400" />
          <span :class="[isEnglish ? 'workspace-path fs-body font-mono' : 'text-[13px] font-mono truncate', isDark ? 'text-wt-sub' : 'text-lt-sub']">
            {{ workDirRoot || copy('unset') }}
          </span>
        </div>
        <!-- Edit/Select button -->
        <button
          v-if="isReady"
          @click="selectNewDir"
          class="h-9 px-3 rounded-lg text-[11px] font-medium transition-colors flex items-center gap-1"
          :class="
            isDark
              ? 'bg-brand-400/10 text-brand-400 border border-brand-400/20 hover:bg-brand-400/18'
              : 'bg-brand-50 text-brand-600 border border-brand-100 hover:bg-brand-100'
          ">
          <i class="ri-edit-line text-[12px]" />
          {{ copy('change') }}
        </button>
        <button
          v-else
          @click="firstTimeSetup"
          class="h-9 px-3 rounded-lg text-[11px] font-medium transition-colors flex items-center gap-1"
          :class="
            isDark
              ? 'bg-d0 border border-d4 text-wt-sub hover:border-brand-400/30'
              : 'bg-l2 border border-bdrF text-lt-sub hover:border-brand-200'
          ">
          <i class="ri-folder-open-line text-[12px]" />
          {{ copy('select') }}
        </button>
        <button
          v-if="isReady"
          @click="verify"
          :disabled="verifying || !isReady"
          class="h-9 px-3 rounded-lg text-[11px] font-medium transition-colors flex items-center gap-1 disabled:opacity-40"
          :class="
            isDark
              ? 'bg-emerald-400/10 text-emerald-400 border border-emerald-400/20 hover:bg-emerald-400/18'
              : 'bg-emerald-50 text-emerald-600 border border-emerald-100 hover:bg-emerald-100'
          ">
          <i class="ri-checkbox-circle-line text-[12px]" />
          {{ copy(verifying ? 'verifying' : 'verify') }}
        </button>
      </div>

      <!-- Verify result -->
      <div
        v-if="verifyResult"
        class="flex items-center gap-1.5 text-[10px]"
        :class="
          verifyResult.ok
            ? isDark
              ? 'text-emerald-400'
              : 'text-emerald-600'
            : isDark
              ? 'text-red-400'
              : 'text-red-500'
        ">
        <i :class="verifyResult.ok ? 'ri-checkbox-circle-line' : 'ri-error-warning-line'" class="text-[11px]" />
        <DirectoryFeedback :result="verifyResult" />
      </div>
      <div
        v-else-if="isReady"
        class="flex items-center gap-1.5 text-[11px]"
        :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
        <i class="ri-information-line text-[12px]" />
        <span>{{ copy('folders') }}</span>
      </div>

      <!-- Authorized roots / workspaces — keep the original card, append management here -->
      <div v-if="workspaces.length" class="mt-3 pt-3 border-t" :class="isDark ? 'border-d4' : 'border-bdrF'">
        <div class="flex items-center gap-2 mb-2" :class="{ 'flex-wrap': isEnglish }">
          <i class="ri-stack-line text-brand-400 text-[13px]" />
          <span class="fs-label font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('roots') }}</span>
          <span class="fs-caption" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('independent') }}</span>
        </div>
        <div class="space-y-1.5">
          <div v-for="workspace in workspaces" :key="workspace.id"
            class="workspace-row flex items-center gap-2 px-2.5 py-2 rounded-lg"
            :class="workspace.id === workspaceState.activeWorkspaceId
              ? (isDark ? 'bg-emerald-400/6 border border-emerald-400/15' : 'bg-emerald-50/70 border border-emerald-100')
              : (isDark ? 'bg-d0 border border-d4' : 'bg-l2 border border-bdrF')">
            <i :class="workspace.available === false ? 'ri-folder-warning-line text-red-400' : 'ri-folder-line text-emerald-400'" class="text-[15px] shrink-0" />
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-1.5" :class="{ 'flex-wrap': isEnglish }">
                <span :class="[isEnglish ? 'fs-body font-medium select-text' : 'text-[12.5px] font-medium truncate', isDark ? 'text-wt-sub' : 'text-lt-sub']">{{ workspace.name }}</span>
                <span v-if="workspace.id === workspaceState.activeWorkspaceId" class="text-[9px] px-1.5 py-0.5 rounded-full"
                  :class="isDark ? 'bg-emerald-400/10 text-emerald-400' : 'bg-emerald-50 text-emerald-600'">{{ copy('current') }}</span>
                <span v-if="workspace.id === workspaceState.pendingWorkspaceId" class="text-[9px] px-1.5 py-0.5 rounded-full"
                  :class="isDark ? 'bg-amber-400/10 text-amber-400' : 'bg-amber-50 text-amber-600'">{{ copy('pending') }}</span>
              </div>
              <div v-if="!isEnglish" class="text-[10.5px] font-mono truncate" :class="workspace.available === false ? 'text-red-400' : (isDark ? 'text-wt-dim' : 'text-lt-aux')">
                {{ workspace.available === false ? (workspace.error || workspace.rootPath) : workspace.rootPath }}
              </div>
              <template v-else>
                <div class="workspace-path fs-caption font-mono" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ workspace.rootPath }}</div>
                <DirectoryFeedback v-if="workspace.available === false" :result="workspace" :class="isDark ? 'text-red-400' : 'text-red-500'" />
              </template>
            </div>
            <button v-if="workspace.id !== workspaceState.activeWorkspaceId && workspace.id !== workspaceState.pendingWorkspaceId"
              @click="switchWorkspace(workspace)" :disabled="workspace.available === false"
              class="h-7 px-2.5 rounded-lg text-[10px] font-medium transition-colors disabled:opacity-40"
              :class="isDark ? 'text-brand-400 hover:bg-brand-400/10' : 'text-brand-600 hover:bg-brand-50'">
              {{ copy('switchAction') }}
            </button>
            <button v-if="workspace.id === workspaceState.pendingWorkspaceId" @click="cancelPendingSwitch"
              class="h-7 px-2 rounded-lg text-[10px] transition-colors"
              :class="isDark ? 'text-wt-aux hover:bg-white/5' : 'text-lt-aux hover:bg-l4'">{{ t('common.cancel') }}</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Directory Structure -->
    <div v-if="isReady" class="rounded-xl p-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-2 mb-3">
        <i class="ri-folder-tree-line text-brand-400 text-[14px]" />
        <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('structure.title') }}</span>
      </div>
      <div class="space-y-2">
        <div class="flex items-center gap-2 px-3 py-2 rounded-lg" :class="isDark ? 'bg-d0' : 'bg-l2'">
          <i class="ri-folder-line text-emerald-400 text-[14px]" />
          <span class="text-[12px] font-mono" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">docs/</span>
          <span class="text-[10px] ml-auto" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
            {{ copy('structure.docs') }}
          </span>
        </div>
        <div class="flex items-center gap-2 px-3 py-2 rounded-lg" :class="isDark ? 'bg-d0' : 'bg-l2'">
          <i class="ri-folder-line text-sky-400 text-[14px]" />
          <span class="text-[12px] font-mono" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">notes/</span>
          <span class="text-[10px] ml-auto" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
            {{ copy('structure.notes') }}
          </span>
        </div>
        <div class="flex items-center gap-2 px-3 py-2 rounded-lg" :class="isDark ? 'bg-d0' : 'bg-l2'">
          <i class="ri-folder-line text-brand-400 text-[14px]" />
          <span class="text-[12px] font-mono" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">agents/</span>
          <span class="text-[10px] ml-auto" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
            {{ copy('structure.agents') }}
          </span>
        </div>
        <div class="flex items-center gap-2 px-3 py-2 rounded-lg" :class="isDark ? 'bg-d0' : 'bg-l2'">
          <i class="ri-folder-line text-violet-400 text-[14px]" />
          <span class="text-[12px] font-mono" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">skills/</span>
          <span class="text-[10px] ml-auto" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
            {{ copy('structure.skills') }}
          </span>
        </div>
        <div class="flex items-center gap-2 px-3 py-2 rounded-lg" :class="isDark ? 'bg-d0' : 'bg-l2'">
          <i class="ri-folder-line text-wt-dim text-[14px]" />
          <span class="text-[12px] font-mono" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">.reviva/</span>
          <span class="text-[10px] ml-auto" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('structure.metadata') }}</span>
        </div>
      </div>
    </div>

    <!-- Permission Scope -->
    <div class="rounded-xl p-4" :class="isDark ? 'bg-d3 border border-bdr' : 'bg-l3 border border-bdrF'">
      <div class="flex items-center gap-2 mb-3">
        <i class="ri-shield-check-line text-amber-400 text-[14px]" />
        <span class="section-title" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('permissions.title') }}</span>
      </div>
      <div class="space-y-2">
        <div class="flex items-center gap-2 text-[11px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
          <i class="ri-checkbox-circle-line text-emerald-400 text-[12px] mt-[1px] shrink-0" />
          <span>{{ copy('permissions.files') }}</span>
        </div>
        <div class="flex items-center gap-2 text-[11px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
          <i class="ri-checkbox-circle-line text-emerald-400 text-[12px] mt-[1px] shrink-0" />
          <span>{{ copy('permissions.agent') }}</span>
        </div>
        <div class="flex items-center gap-2 text-[11px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
          <i class="ri-alert-line text-amber-400 text-[12px] mt-[1px] shrink-0" />
          <span>{{ copy('permissions.approval') }}</span>
        </div>
        <div class="flex items-center gap-2 text-[11px] leading-relaxed" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">
          <i class="ri-close-circle-line text-red-400 text-[12px] mt-[1px] shrink-0" />
          <span>{{ copy('permissions.denied') }}</span>
        </div>
      </div>
    </div>

    <!-- Change mode — preserve the original page and clarify the three operations -->
    <MsModal v-if="showChangeModeModal" v-model:show="showChangeModeModal" :width="480" :show-footer="false">
      <template #header>
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-brand-400/8' : 'bg-brand-50'">
            <i class="ri-folder-settings-line text-[16px] text-brand-400" />
          </div>
          <div>
            <div class="dialog-title font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('choose.title') }}</div>
            <div class="fs-caption mt-0.5" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('choose.hint') }}</div>
          </div>
        </div>
      </template>

      <div class="space-y-2">
        <button v-if="isReady" @click="prepareMigration"
          class="w-full p-3 rounded-lg text-left flex items-start gap-2.5 transition-colors"
          :class="isDark ? 'bg-amber-400/6 border border-amber-400/15 hover:bg-amber-400/10' : 'bg-amber-50 border border-amber-100 hover:bg-amber-100'">
          <i class="ri-folder-transfer-line text-[16px] text-amber-400 mt-0.5" />
          <div>
            <div class="fs-label font-semibold" :class="isDark ? 'text-amber-400' : 'text-amber-700'">{{ copy('choose.migrate') }}</div>
            <div class="fs-caption leading-relaxed mt-0.5" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ copy('choose.migrationHint') }}</div>
          </div>
        </button>

        <button @click="createIndependentWorkspace"
          class="w-full p-3 rounded-lg text-left flex items-start gap-2.5 transition-colors"
          :class="isDark ? 'bg-brand-400/6 border border-brand-400/15 hover:bg-brand-400/10' : 'bg-brand-50 border border-brand-100 hover:bg-brand-100'">
          <i class="ri-folder-add-line text-[16px] text-brand-400 mt-0.5" />
          <div>
            <div class="fs-label font-semibold" :class="isDark ? 'text-brand-400' : 'text-brand-600'">{{ copy('create.title') }}</div>
            <div class="fs-caption leading-relaxed mt-0.5" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ copy('choose.createHint') }}</div>
          </div>
        </button>

        <button @click="openExistingWorkspace"
          class="w-full p-3 rounded-lg text-left flex items-start gap-2.5 transition-colors"
          :class="isDark ? 'bg-d0 border border-d4 hover:border-emerald-400/25' : 'bg-l2 border border-bdrF hover:border-emerald-200'">
          <i class="ri-folder-open-line text-[16px] text-emerald-400 mt-0.5" />
          <div>
            <div class="fs-label font-semibold" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">{{ copy('open.title') }}</div>
            <div class="fs-caption leading-relaxed mt-0.5" :class="isDark ? 'text-wt-aux' : 'text-lt-aux'">{{ copy('choose.openHint') }}</div>
          </div>
        </button>
      </div>
    </MsModal>

    <!-- Restart confirmation shown immediately after add / migrate / switch -->
    <MsModal v-if="showRestartModal" v-model:show="showRestartModal" :width="440" :show-footer="true" :closable="!restarting && !requiresImmediateRestart" :close-on-overlay="!restarting && !requiresImmediateRestart">
      <template #header>
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-lg flex items-center justify-center" :class="isDark ? 'bg-amber-400/8' : 'bg-amber-50'">
            <i class="ri-restart-line text-[16px] text-amber-400" />
          </div>
          <span class="dialog-title font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('restart.title') }}</span>
        </div>
      </template>
      <div class="space-y-3">
        <p class="fs-label leading-relaxed" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
          {{ restartMessage }}
        </p>
        <div class="workspace-path fs-label font-mono">{{ pendingWorkspace?.rootPath }}</div>
        <div class="rounded-lg p-2.5 fs-caption leading-relaxed" :class="isDark ? 'bg-amber-400/6 text-amber-400' : 'bg-amber-50 text-amber-700'">
          {{ restartNote }}
        </div>
        <DirectoryFeedback v-if="verifyResult?.key === 'restartFailed'" class="text-red-500" :result="verifyResult" />
      </div>
      <template #footer="{ close }">
        <button v-if="!requiresImmediateRestart" @click="close" :disabled="restarting" class="h-8 px-4 rounded-lg text-[11px] font-medium disabled:opacity-40"
          :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">{{ copy('restart.later') }}</button>
        <button @click="relaunchApp" :disabled="restarting"
          class="h-8 px-4 rounded-lg text-[11px] font-medium bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50 flex items-center gap-1.5">
          <i :class="restarting ? 'ri-loader-4-line animate-spin' : 'ri-restart-line'" />
          {{ copy(restarting ? 'restart.busy' : 'restart.now') }}
        </button>
      </template>
    </MsModal>

    <!-- Migration Confirmation Modal -->
    <MsModal
      v-if="showMigrateModal"
      v-model:show="showMigrateModal"
      :width="440"
      :show-footer="true"
      :closable="!migrating && !cleaningMigration"
      :close-on-overlay="!migrating && !cleaningMigration"
      @close="cancelMigration">
      <template #header>
        <div class="flex items-center gap-2.5">
          <div
            class="w-8 h-8 rounded-lg flex items-center justify-center"
            :class="isDark ? 'bg-amber-400/8' : 'bg-amber-50'">
            <i class="ri-folder-transfer-line text-[16px] text-amber-400" />
          </div>
          <span class="dialog-title font-bold" :class="isDark ? 'text-wt-main' : 'text-lt-main'">{{ copy('migrate.title') }}</span>
        </div>
      </template>

      <div class="space-y-3">
        <p class="fs-label" :class="isDark ? 'text-wt-sub' : 'text-lt-sub'">
          {{ copy('migrate.description') }}
        </p>

        <!-- Old path -->
        <div>
          <span class="fs-caption font-medium mb-1 block" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">
            {{ copy('migrate.source') }}
          </span>
          <div
            class="px-3 py-2 rounded-lg text-[11px] font-mono flex items-center gap-2"
            :class="
              isDark ? 'bg-d0 text-red-400 border border-red-400/15' : 'bg-l2 text-red-600 border border-red-100'
            ">
            <i class="ri-folder-line text-[12px]" />
            <span class="workspace-path">{{ workDirRoot }}</span>
          </div>
        </div>

        <!-- Arrow -->
        <div class="flex justify-center">
          <i class="ri-arrow-down-line text-[14px]" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'" />
        </div>

        <!-- New path -->
        <div>
          <span class="fs-caption font-medium mb-1 block" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ copy('migrate.target') }}</span>
          <div
            class="px-3 py-2 rounded-lg text-[11px] font-mono flex items-center gap-2"
            :class="
              isDark
                ? 'bg-d0 text-emerald-400 border border-emerald-400/15'
                : 'bg-l2 text-emerald-600 border border-emerald-100'
            ">
            <i class="ri-folder-line text-[12px]" />
            <span class="workspace-path">{{ pendingNewPath }}</span>
          </div>
        </div>

        <!-- Migration info -->
        <div
          class="rounded-lg p-2.5 flex items-start gap-2"
          :class="isDark ? 'bg-amber-400/6 border border-amber-400/12' : 'bg-amber-50 border border-amber-100'">
          <i class="ri-information-line text-amber-400 text-[12px] mt-[1px] shrink-0" />
          <span class="fs-label leading-relaxed" :class="isDark ? 'text-amber-400' : 'text-amber-600'">
            {{ copy('migrate.info') }}
          </span>
        </div>

        <!-- Migration result feedback -->
        <div
          v-if="migrateResult"
          class="flex items-center gap-1.5 text-[11px]"
          :class="
            migrateResult.ok
              ? isDark
                ? 'text-emerald-400'
                : 'text-emerald-600'
              : isDark
                ? 'text-red-400'
                : 'text-red-500'
          ">
          <i :class="migrateResult.ok ? 'ri-checkbox-circle-line' : 'ri-error-warning-line'" class="text-[12px]" />
          <DirectoryFeedback :result="migrateResult" />
        </div>
        <button
          v-if="canCleanupFailedMigration"
          @click="cleanupFailedMigration"
          :disabled="cleaningMigration"
          class="h-8 px-3 rounded-lg text-[10.5px] font-medium transition-colors disabled:opacity-50 flex items-center gap-1.5"
          :class="isDark ? 'bg-red-400/8 text-red-400 hover:bg-red-400/14 border border-red-400/15' : 'bg-red-50 text-red-600 hover:bg-red-100 border border-red-100'">
          <i :class="cleaningMigration ? 'ri-loader-4-line animate-spin' : 'ri-delete-bin-line'" />
          {{ copy(cleaningMigration ? 'cleanup.busy' : 'cleanup.title') }}
        </button>
      </div>

      <template #footer>
        <button
          @click="cancelMigration"
          :disabled="migrating || cleaningMigration"
          class="h-8 px-4 rounded-lg text-[11px] font-medium transition-colors"
          :class="isDark ? 'text-wt-sub hover:text-wt-main' : 'text-lt-sub hover:text-lt-main'">
          {{ t('common.cancel') }}
        </button>
        <button
          @click="confirmMigration()"
          :disabled="migrating || cleaningMigration"
          class="h-8 px-4 rounded-lg text-[11px] font-medium transition-colors bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50 flex items-center gap-1.5">
          <i v-if="migrating" class="ri-loader-4-line animate-spin text-[11px]" />
          <i v-else class="ri-folder-transfer-line text-[11px]" />
          {{ copy(migrating ? 'migrate.busy' : 'migrate.confirm') }}
        </button>
      </template>
    </MsModal>
  </div>
</template>

<style scoped>
.directory.is-english { overflow-wrap: anywhere; }
.directory.is-english .section-title { font-size: var(--ui-size-title, 14px); text-transform: none; letter-spacing: normal; }
.directory.is-english .font-mono:not(.workspace-path), .directory.is-english i { flex-shrink: 0; }
.directory.is-english .workspace-path { user-select: text; white-space: pre-wrap; min-width: 0; overflow-wrap: anywhere; }
.directory.is-english .workspace-path:not(.fs-body, .fs-caption) { font-size: var(--ui-size-label, 12px); }
.directory.is-english .restart-banner > .flex-1 { flex-basis: 18rem; }
.directory.is-english .dialog-title { font-size: var(--ui-size-dialog, 16px); }
.directory.is-english button { white-space: normal; overflow-wrap: anywhere; max-width: 100%; }
.directory.is-english button.h-9, .directory.is-english button.h-8, .directory.is-english button.h-7 { height: auto; padding-block: .25rem; font-size: var(--ui-size-label, 12px); }
.directory.is-english button.h-9 { min-height: 2.25rem; }
.directory.is-english button.h-8 { min-height: 2rem; }
.directory.is-english button.h-7 { min-height: 1.75rem; }
.directory.is-english button:focus-visible { outline: 2px solid var(--brand); outline-offset: 1px; }
.directory:not(.is-english) .section-title { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; }
.directory:not(.is-english) .fs-caption { font-size: 10px; }
</style>
