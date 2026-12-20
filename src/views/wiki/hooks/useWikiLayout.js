import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useElementSize, useEventListener, useLocalStorage, useWindowSize } from '@vueuse/core'

export function useWikiLayout() {
  const { width: windowWidth } = useWindowSize()
  const wikiRootRef = ref(null)
  const { width: rootWidth } = useElementSize(wikiRootRef)
  const layoutWidth = computed(() => rootWidth.value || windowWidth.value || 1280)
  const isDesktopLayout = computed(() => layoutWidth.value > 860)

  const SIDEBAR_MIN = 220
  const SIDEBAR_DEFAULT = 282
  const SIDEBAR_MAX = 380
  const PAGE_LIST_MIN = 200
  const PAGE_LIST_DEFAULT = 252
  const PAGE_LIST_MAX = 420
  const READER_MIN = 420
  const RESIZE_GUTTERS = 12

  const sidebarWidth = useLocalStorage('reviva:wiki:sidebar-width', SIDEBAR_DEFAULT)
  const pageListWidth = useLocalStorage('reviva:wiki:page-list-width', PAGE_LIST_DEFAULT)
  const activeResize = ref('')
  const resizeState = {
    pointerId: null,
    target: null,
    startX: 0,
    startSidebarWidth: SIDEBAR_DEFAULT,
    startPageListWidth: PAGE_LIST_DEFAULT,
  }
  const sidebarMax = computed(() => Math.min(
    SIDEBAR_MAX,
    Math.max(SIDEBAR_MIN, layoutWidth.value - PAGE_LIST_MIN - READER_MIN - RESIZE_GUTTERS),
  ))
  const pageListMax = computed(() => Math.min(
    PAGE_LIST_MAX,
    Math.max(PAGE_LIST_MIN, layoutWidth.value - Number(sidebarWidth.value || SIDEBAR_DEFAULT) - READER_MIN - RESIZE_GUTTERS),
  ))
  const wikiShellStyle = computed(() => (
    isDesktopLayout.value
      ? { gridTemplateColumns: `${pageListWidth.value}px 6px minmax(0, 1fr)` }
      : {}
  ))

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, Math.round(Number(value) || min)))
  }

  function normalizeLayoutWidths() {
    if (!isDesktopLayout.value) return
    sidebarWidth.value = clamp(sidebarWidth.value, SIDEBAR_MIN, sidebarMax.value)
    pageListWidth.value = clamp(pageListWidth.value, PAGE_LIST_MIN, pageListMax.value)
  }

  function startResize(name, event) {
    if (!isDesktopLayout.value) return
    event?.preventDefault?.()
    event?.currentTarget?.setPointerCapture?.(event.pointerId)
    activeResize.value = name
    resizeState.pointerId = event?.pointerId ?? null
    resizeState.target = event?.currentTarget || null
    resizeState.startX = event?.clientX ?? 0
    resizeState.startSidebarWidth = Number(sidebarWidth.value || SIDEBAR_DEFAULT)
    resizeState.startPageListWidth = Number(pageListWidth.value || PAGE_LIST_DEFAULT)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }

  function handleResizeMove(event) {
    if (!activeResize.value || !isDesktopLayout.value) return
    if (resizeState.pointerId !== null && event.pointerId !== resizeState.pointerId) return
    event.preventDefault()

    const delta = event.clientX - resizeState.startX
    if (activeResize.value === 'sidebar') {
      sidebarWidth.value = clamp(resizeState.startSidebarWidth + delta, SIDEBAR_MIN, sidebarMax.value)
      pageListWidth.value = clamp(pageListWidth.value, PAGE_LIST_MIN, pageListMax.value)
      return
    }
    if (activeResize.value === 'pages') {
      pageListWidth.value = clamp(resizeState.startPageListWidth + delta, PAGE_LIST_MIN, pageListMax.value)
    }
  }

  function stopResize(event) {
    if (!activeResize.value) return
    if (resizeState.pointerId !== null && event?.pointerId !== undefined && event.pointerId !== resizeState.pointerId) return
    resizeState.target?.releasePointerCapture?.(resizeState.pointerId)
    activeResize.value = ''
    resizeState.pointerId = null
    resizeState.target = null
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }

  useEventListener(window, 'pointermove', handleResizeMove)
  useEventListener(window, 'pointerup', stopResize)
  useEventListener(window, 'pointercancel', stopResize)

  watch(layoutWidth, normalizeLayoutWidths, { immediate: true })
  watch(sidebarWidth, () => {
    if (!isDesktopLayout.value) return
    pageListWidth.value = clamp(pageListWidth.value, PAGE_LIST_MIN, pageListMax.value)
  })

  onBeforeUnmount(() => stopResize())

  return {
    wikiRootRef, isDesktopLayout, sidebarWidth, pageListWidth, activeResize, wikiShellStyle, startResize,
  }
}
