import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

export function useLearningLayout({ goal, view, contentTab, returnState }) {
  const PATH_MIN_WIDTH = 200
  const PATH_MAX_WIDTH = 340
  const tutorOpen = ref(returnState?.tutorOpen ?? !!goal.value.nodes?.length)
  const compactTutorOpen = ref(false)
  // View navigation must reveal the sibling panel directly; animate only explicit tutor toggles.
  const tutorTransitionEnabled = ref(false)
  const pathOpen = ref(returnState?.pathOpen ?? true)
  const pathWidth = ref(Math.max(PATH_MIN_WIDTH, Math.min(PATH_MAX_WIDTH, Number(returnState?.pathWidth) || 224)))
  const compactPathOverlay = ref(false)
  const quizTutorOpen = ref(returnState?.quizTutorOpen ?? false)
  const quizPathOpen = ref(returnState?.quizPathOpen ?? false)
  const inQuiz = computed(() => view.value === 'learn' && contentTab.value === 'quiz')
  const compactWorkspace = ref(false)
  const tutorVisible = computed(() => view.value === 'learn' && (compactWorkspace.value
    ? compactTutorOpen.value
    : (inQuiz.value ? quizTutorOpen.value : tutorOpen.value)))
  const pathVisible = computed(() => inQuiz.value ? quizPathOpen.value : pathOpen.value)
  const pathVisibilityChangedByUser = ref(returnState?.pathOpen != null)
  const pathLayoutReady = ref(false)
  let pathCollapsedForNarrowLayout = false
  let pathLayoutObserver = null
  const workspaceEl = ref(null)
  const tutorPanelEl = ref(null)
  const tutorToggleEl = ref(null)
  const pathPanelEl = ref(null)
  const pathToggleEl = ref(null)
  let tutorTransitionTimer = null

  function clearTutorTransition() {
    tutorTransitionEnabled.value = false
    if (tutorTransitionTimer) clearTimeout(tutorTransitionTimer)
    tutorTransitionTimer = null
  }

  watch(view, clearTutorTransition)

  async function toggleTutor() {
    const returningToReader = view.value !== 'learn'
    clearTutorTransition()
    view.value = 'learn'
    const panel = compactWorkspace.value
      ? compactTutorOpen
      : (inQuiz.value ? quizTutorOpen : tutorOpen)
    panel.value = returningToReader || !panel.value
    if (!returningToReader && !inQuiz.value) {
      tutorTransitionEnabled.value = true
      tutorTransitionTimer = setTimeout(clearTutorTransition, 240)
    }
    await nextTick()
    if (tutorVisible.value) tutorPanelEl.value?.focusInput()
    else tutorToggleEl.value?.focus()
  }

  async function openTutor() {
    clearTutorTransition()
    view.value = 'learn'
    if (compactWorkspace.value) compactTutorOpen.value = true
    else if (inQuiz.value) quizTutorOpen.value = true
    else tutorOpen.value = true
    await nextTick()
    tutorPanelEl.value?.focusInput()
  }

  function updateWorkspaceLayout(width) {
    compactWorkspace.value = width > 0 && width <= 1180
    if (width < 1180) {
      if (!pathVisibilityChangedByUser.value && pathOpen.value) {
        pathOpen.value = false
        pathCollapsedForNarrowLayout = true
      }
      return
    }
    if (width >= 1260 && pathCollapsedForNarrowLayout) {
      pathOpen.value = true
      pathCollapsedForNarrowLayout = false
    }
  }

  function togglePathLayout() {
    if (inQuiz.value) {
      quizPathOpen.value = !quizPathOpen.value
      nextTick(() => {
        if (quizPathOpen.value && compactPathOverlay.value) pathPanelEl.value?.focusCurrent()
        else if (!quizPathOpen.value) pathToggleEl.value?.focus()
      })
      return
    }
    pathVisibilityChangedByUser.value = true
    pathCollapsedForNarrowLayout = false
    pathOpen.value = !pathOpen.value
    nextTick(() => {
      if (pathOpen.value && compactPathOverlay.value) pathPanelEl.value?.focusCurrent()
      else if (!pathOpen.value) pathToggleEl.value?.focus()
    })
  }

  function resizePath(delta) {
    if (!Number.isFinite(delta) || compactPathOverlay.value) return
    pathWidth.value = Math.max(PATH_MIN_WIDTH, Math.min(PATH_MAX_WIDTH, pathWidth.value + delta))
  }

  function onWorkspaceKeydown(event) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.target.closest?.('#learning-tutor-history, [role="dialog"]:not(#learning-path):not(#learning-tutor)')) return
    if (compactWorkspace.value && tutorVisible.value) {
      event.preventDefault()
      compactTutorOpen.value = false
      nextTick(() => tutorToggleEl.value?.focus())
      return
    }
    if (compactPathOverlay.value && pathVisible.value) {
      event.preventDefault()
      if (inQuiz.value) quizPathOpen.value = false
      else pathOpen.value = false
      nextTick(() => pathToggleEl.value?.focus())
    }
  }

  onMounted(() => {
    const width = workspaceEl.value.clientWidth
    compactPathOverlay.value = width > 0 && width <= 760
    updateWorkspaceLayout(width)
    nextTick(() => { pathLayoutReady.value = true })
    if (workspaceEl.value && typeof ResizeObserver !== 'undefined') {
      pathLayoutObserver = new ResizeObserver(entries => {
        const width = entries[0]?.contentRect.width || 0
        compactPathOverlay.value = width > 0 && width <= 760
        updateWorkspaceLayout(width)
      })
      pathLayoutObserver.observe(workspaceEl.value)
    }
    workspaceEl.value?.addEventListener('keydown', onWorkspaceKeydown)
  })
  onBeforeUnmount(() => {
    pathLayoutObserver?.disconnect()
    workspaceEl.value?.removeEventListener('keydown', onWorkspaceKeydown)
    clearTutorTransition()
  })

  return {
    tutorOpen, compactWorkspace, compactPathOverlay, pathOpen, pathWidth, quizTutorOpen, quizPathOpen, inQuiz, tutorVisible, tutorTransitionEnabled, pathVisible,
    pathVisibilityChangedByUser, pathLayoutReady, workspaceEl, tutorPanelEl, tutorToggleEl, pathPanelEl, pathToggleEl,
    toggleTutor, openTutor, togglePathLayout, resizePath,
  }
}
