<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useSettingsStore } from '@/stores/settings'
import { resolvedLocale, t } from '@/i18n'
import { useRecycleBinStore } from '@/stores/recycleBin'
import { useWechatBotStore } from '@/stores/wechatBot'

const props = defineProps({
  position: { type: String, required: true },
  iconRailWidth: { type: Number, default: 52 },
  leadingInset: { type: Number, default: 0 },
})

const appStore = useAppStore()
const settingsStore = useSettingsStore()
const recycleBinStore = useRecycleBinStore()
const botStore = useWechatBotStore()
const route = useRoute()
const router = useRouter()

const navItems = [
  { name: 'Dashboard', icon: 'ri-dashboard-3-line', tip: '首页', tipKey: 'navigation.dashboard', route: '/' },
  { name: 'Learn', icon: 'ri-message-ai-3-line', tip: '学习台', tipKey: 'navigation.workchat', route: '/workchat' },
  { name: 'LearningSpace', icon: 'ri-compass-3-line', tip: '学习空间', tipKey: 'navigation.learningSpace', route: '/learning-space' },
  { name: 'Spaces', icon: 'ri-database-2-line', tip: '知识库', tipKey: 'navigation.knowledge.spaces', route: '/spaces' },
  { name: 'Docs', icon: 'ri-folder-2-line', tip: '文档', tipKey: 'navigation.knowledge.documents', route: '/docs-manage' },
  { name: 'Wiki', icon: 'ri-book-ai-line', tip: 'Wiki', tipKey: 'navigation.knowledge.wiki', route: '/wiki' },
  { name: 'Agents', icon: 'ri-sparkling-2-line', tip: '智能体', tipKey: 'navigation.agents', route: '/agents' },
  { name: 'Skills', icon: 'ri-flashlight-line', tip: '技能', tipKey: 'navigation.skills', route: '/skills' },
  { name: 'Tools', icon: 'ri-tools-line', tip: '工具', tipKey: 'navigation.tools', route: '/tools' },
  { name: 'Notes', icon: 'notebook', tip: '笔记', tipKey: 'navigation.knowledge.notes', route: '/notes', isSvg: true },
  { name: 'Outputs', icon: 'ri-file-chart-line', tip: '输出中心', tipKey: 'navigation.outputs', route: '/outputs' },
  { name: 'Translate', icon: 'ri-translate-2', tip: '翻译', tipKey: 'navigation.translate', route: '/translate' },
  { name: 'RecycleBin', icon: 'ri-delete-bin-line', tip: '回收站', tipKey: 'navigation.recycleBin', route: '/recycle-bin' },
]
const moreNavOrder = ['Agents', 'Tools','Skills', 'Translate', 'Outputs','RecycleBin']
const moreNavNames = new Set(moreNavOrder)
const primaryNavItems = navItems.filter(item => !moreNavNames.has(item.name))
const fixedMoreItems = moreNavOrder.map(name => navItems.find(item => item.name === name)).filter(Boolean)
function navItemTip(item) { return item.tipKey ? t(item.tipKey) : item.tip }

const isDark = computed(() => appStore.isDark)
const accentHex = computed(() => settingsStore.currentAccentHex)
const currentPath = computed(() => route.path)
const isHorizontal = computed(() => props.position === 'top' || props.position === 'bottom')
const isRightRail = computed(() => props.position === 'right')
const isTop = computed(() => props.position === 'top')
const isBottom = computed(() => props.position === 'bottom')
const visiblePrimaryCount = ref(primaryNavItems.length)
const visiblePrimaryItems = computed(() => primaryNavItems.slice(0, visiblePrimaryCount.value))
const overflowPrimaryItems = computed(() => isHorizontal.value ? primaryNavItems.slice(visiblePrimaryCount.value) : [])
const moreMenuGroups = computed(() => {
  const groups = []
  if (overflowPrimaryItems.value.length) groups.push({ label: t('navigation.otherEntries'), items: overflowPrimaryItems.value })
  groups.push({ label: t('navigation.moreFeatures'), items: fixedMoreItems })
  return groups
})
const moreMenuActive = computed(() => [...overflowPrimaryItems.value, ...fixedMoreItems].some(isActive))
const themeIcon = computed(() => isDark.value ? 'ri-sun-line' : 'ri-moon-line')
const wxStatusText = computed(() => t(`wechat.status.${botStore.connectionStatus}`))
const wxDotClass = computed(() => {
  switch (botStore.connectionStatus) {
    case 'connected': return 'wx-status-dot--connected'
    case 'scanning': return 'wx-status-dot--scanning'
    case 'expired': return 'wx-status-dot--expired'
    default: return 'wx-status-dot--disconnected'
  }
})

const horizontalRowRef = ref(null)
const horizontalGroupRef = ref(null)
const horizontalNavRef = ref(null)
const utilitiesDividerRef = ref(null)
const utilitiesRef = ref(null)
const measureRowRef = ref(null)
const measureMoreRef = ref(null)
const measureItemRefs = []
const moreTriggerRef = ref(null)
const moreMenuRef = ref(null)
const moreMenuOpen = ref(false)
const moreMenuPositionReady = ref(false)
const moreMenuPosition = ref({ left: 0, top: 0 })
const moreMenuMaxHeight = ref(280)
const moreMenuArrowOffset = ref(24)
const moreMenuArrowSide = computed(() => isTop.value ? 'top' : isBottom.value ? 'bottom' : isRightRail.value ? 'right' : 'left')
const contextMenuRef = ref(null)
const contextMenu = ref(null)
let resizeObserver = null
let measureFrame = 0

const positionOptions = computed(() => [
  { key: 'left', label: t('navigation.positions.left'), icon: 'ri-layout-left-line' },
  { key: 'right', label: t('navigation.positions.right'), icon: 'ri-layout-right-line' },
  { key: 'top', label: t('navigation.positions.top'), icon: 'ri-layout-top-line' },
  { key: 'bottom', label: t('navigation.positions.bottom'), icon: 'ri-layout-bottom-line' },
])

function isActive(item) {
  if (item.route === '/') return currentPath.value === '/'
  return currentPath.value.startsWith(item.route)
}

function isSettingsActive() {
  return currentPath.value.startsWith('/settings')
}

function isProfileActive() {
  return currentPath.value.startsWith('/profile')
}

function isWeChatBridgeActive() {
  return currentPath.value.startsWith('/wechat-bridge')
}

function navItemTone(item) {
  if (isActive(item)) return isDark.value ? 'text-wt-main bg-brand-400/12' : 'text-lt-main bg-brand-50'
  return isDark.value
    ? 'text-wt-sub hover:text-wt-main hover:bg-white/4'
    : 'text-lt-sub hover:text-lt-main hover:bg-l4'
}

function setMeasureItemRef(element, index) {
  if (element) measureItemRefs[index] = element
}

function measureHorizontalNavigation() {
  if (!isHorizontal.value || !horizontalRowRef.value || !horizontalNavRef.value) return
  const rowStyle = window.getComputedStyle(horizontalRowRef.value)
  const navStyle = window.getComputedStyle(horizontalNavRef.value)
  const rowWidth = horizontalRowRef.value.clientWidth
    - (Number.parseFloat(rowStyle.paddingLeft) || 0)
    - (Number.parseFloat(rowStyle.paddingRight) || 0)
  const horizontalGap = Number.parseFloat(navStyle.columnGap) || 0
  const utilitiesWidth = utilitiesRef.value?.getBoundingClientRect().width || 0
  const groupGap = isTop.value && horizontalGroupRef.value
    ? Number.parseFloat(window.getComputedStyle(horizontalGroupRef.value).columnGap) || 0
    : 0
  const dividerWidth = utilitiesDividerRef.value?.getBoundingClientRect().width || 0
  const utilitiesGap = isBottom.value
    ? Number.parseFloat(rowStyle.columnGap) || 0
    : groupGap * 2 + dividerWidth
  // 底部主导航独立居中，左右对称预留工具组宽度，避免与右侧按钮重叠。
  const reservedWidth = isBottom.value
    ? 2 * (utilitiesWidth + utilitiesGap)
    : utilitiesWidth + utilitiesGap
  const availableWidth = Math.max(0, rowWidth - reservedWidth - 1)
  const itemWidths = primaryNavItems.map((_, index) => measureItemRefs[index]?.getBoundingClientRect().width || 0)
  const moreWidth = measureMoreRef.value?.getBoundingClientRect().width || 88
  let count = primaryNavItems.length
  const requiredWidth = itemCount => itemWidths.slice(0, itemCount).reduce((total, width) => total + width, 0) + horizontalGap * itemCount + moreWidth
  while (count > 0 && requiredWidth(count) > availableWidth) count -= 1
  if (visiblePrimaryCount.value !== count) {
    visiblePrimaryCount.value = count
    moreMenuOpen.value = false
    contextMenu.value = null
  }
}

function scheduleMeasure() {
  if (!isHorizontal.value) return
  if (measureFrame) cancelAnimationFrame(measureFrame)
  measureFrame = requestAnimationFrame(() => {
    measureFrame = 0
    measureHorizontalNavigation()
  })
}

async function observeHorizontalNavigation() {
  await nextTick()
  resizeObserver?.disconnect()
  if (!isHorizontal.value) {
    visiblePrimaryCount.value = primaryNavItems.length
    return
  }
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver ||= new ResizeObserver(scheduleMeasure)
    if (horizontalRowRef.value) resizeObserver.observe(horizontalRowRef.value)
    if (horizontalNavRef.value) resizeObserver.observe(horizontalNavRef.value)
    if (isTop.value && horizontalGroupRef.value) resizeObserver.observe(horizontalGroupRef.value)
    if (utilitiesRef.value) resizeObserver.observe(utilitiesRef.value)
    if (measureRowRef.value) resizeObserver.observe(measureRowRef.value)
  }
  scheduleMeasure()
}

function navigateTo(item) {
  moreMenuOpen.value = false
  router.push(item.route)
}

function toggleTheme() {
  const next = settingsStore.themeMode === 'dark' ? 'light' : settingsStore.themeMode === 'light' ? 'dark' : 'dark'
  settingsStore.savePreference('themeMode', next)
}

async function positionMoreMenu() {
  const triggerRect = moreTriggerRef.value?.getBoundingClientRect()
  if (!triggerRect) return

  const viewportInset = 8
  const menuGap = 12
  const availableHeight = isTop.value
    ? window.innerHeight - triggerRect.bottom - menuGap - viewportInset
    : isBottom.value
      ? triggerRect.top - menuGap - viewportInset
      : window.innerHeight - 2 * viewportInset
  moreMenuMaxHeight.value = Math.max(0, availableHeight - 2)
  await nextTick()

  const menuRect = moreMenuRef.value?.getBoundingClientRect()
  if (!moreMenuOpen.value || !menuRect) return

  const menuWidth = menuRect.width || 224
  const menuHeight = menuRect.height || 280
  let left = triggerRect.left
  let top = triggerRect.bottom + menuGap
  if (isBottom.value) top = triggerRect.top - menuHeight - menuGap
  if (props.position === 'left') left = triggerRect.right + menuGap
  if (isRightRail.value) left = triggerRect.left - menuWidth - menuGap
  if (isRightRail.value || props.position === 'left') top = triggerRect.top + triggerRect.height / 2 - 24

  left = Math.max(viewportInset, Math.min(left, window.innerWidth - menuWidth - viewportInset))
  top = Math.max(viewportInset, Math.min(top, window.innerHeight - menuHeight - viewportInset))
  const triggerCenter = isHorizontal.value
    ? triggerRect.left + triggerRect.width / 2 - left
    : triggerRect.top + triggerRect.height / 2 - top
  const menuLength = isHorizontal.value ? menuWidth : menuHeight
  moreMenuArrowOffset.value = Math.max(18, Math.min(triggerCenter, menuLength - 18))
  moreMenuPosition.value = { left, top }
  moreMenuPositionReady.value = true
}

async function toggleMoreMenu() {
  contextMenu.value = null
  if (moreMenuOpen.value) {
    moreMenuOpen.value = false
    return
  }
  moreMenuOpen.value = true
  moreMenuPositionReady.value = false
  await nextTick()
  await positionMoreMenu()
}

function setNavigationPosition(position) {
  moreMenuOpen.value = false
  contextMenu.value = null
  settingsStore.savePreference('navigationLayout', position)
}

function openNavigationContextMenu(event) {
  event.preventDefault()
  moreMenuOpen.value = false
  const menuWidth = 220
  const menuHeight = 220
  contextMenu.value = {
    left: Math.max(8, Math.min(event.clientX, window.innerWidth - menuWidth - 8)),
    top: Math.max(8, Math.min(event.clientY, window.innerHeight - menuHeight - 8)),
  }
}

function closeMenusOnPointerDown(event) {
  const target = event.target
  if (!moreMenuRef.value?.contains(target) && !moreTriggerRef.value?.contains(target)) moreMenuOpen.value = false
  if (!contextMenuRef.value?.contains(target)) contextMenu.value = null
}

function handleGlobalKeydown(event) {
  if (event.key === 'Escape') {
    moreMenuOpen.value = false
    contextMenu.value = null
  }
}

function handleWindowResize() {
  moreMenuOpen.value = false
  contextMenu.value = null
  scheduleMeasure()
}

onMounted(() => {
  document.addEventListener('pointerdown', closeMenusOnPointerDown)
  document.addEventListener('keydown', handleGlobalKeydown)
  window.addEventListener('resize', handleWindowResize)
  observeHorizontalNavigation()
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  document.removeEventListener('pointerdown', closeMenusOnPointerDown)
  document.removeEventListener('keydown', handleGlobalKeydown)
  window.removeEventListener('resize', handleWindowResize)
  if (measureFrame) cancelAnimationFrame(measureFrame)
})

watch(() => props.position, () => {
  moreMenuOpen.value = false
  contextMenu.value = null
  observeHorizontalNavigation()
})

watch(currentPath, () => {
  moreMenuOpen.value = false
  contextMenu.value = null
  scheduleMeasure()
})

watch(resolvedLocale, scheduleMeasure)
</script>

<template>
  <div
    v-if="isHorizontal"
    ref="horizontalRowRef"
    class="navigation-horizontal relative z-20 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center px-3 drag-region"
    :class="isTop ? 'navigation-horizontal--top h-full' : 'navigation-horizontal--bottom nav-horizontal-bottom shrink-0'"
    :style="{ '--nav-leading-inset': `${isTop ? Math.max(0, props.leadingInset) : 0}px` }"
    @contextmenu="openNavigationContextMenu">
    <div ref="horizontalGroupRef" :class="isBottom ? 'contents' : 'col-start-2 flex min-w-0 items-center justify-center gap-3 no-drag'">
      <nav ref="horizontalNavRef" class="relative col-start-2 row-start-1 flex min-w-0 items-center justify-center gap-1 no-drag" :aria-label="$t('navigation.mainNavigation')">
        <button
          v-for="item in visiblePrimaryItems"
          :key="item.name"
          type="button"
          class="nav-horizontal-link shrink-0"
          :class="{ 'is-active': isActive(item) }"
          :aria-current="isActive(item) ? 'page' : undefined"
          @click="navigateTo(item)">
          <i v-if="!item.isSvg" :class="item.icon" class="text-[17px]" />
          <SvgIcon v-else :icon-class="item.icon" :size="17" />
          <span>{{ navItemTip(item) }}</span>
        </button>

        <button
          ref="moreTriggerRef"
          type="button"
          class="nav-horizontal-more shrink-0"
          :class="{ 'is-active': moreMenuActive, 'is-open': moreMenuOpen }"
          :aria-expanded="moreMenuOpen"
          :aria-label="$t('navigation.moreNavigation')"
          aria-haspopup="menu"
          @click="toggleMoreMenu">
          <i class="ri-more-2-fill text-[17px]" />
          <span>{{ $t('navigation.more') }}</span>
          <i :class="isBottom ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'" class="text-[14px] opacity-70" />
        </button>

        <div ref="measureRowRef" class="nav-measure-row" aria-hidden="true">
          <button
            v-for="(item, index) in primaryNavItems"
            :key="item.name"
            :ref="element => setMeasureItemRef(element, index)"
            type="button"
            tabindex="-1"
            class="nav-horizontal-link shrink-0"
            :class="{ 'is-active': isActive(item) }">
            <i v-if="!item.isSvg" :class="item.icon" class="text-[17px]" />
            <SvgIcon v-else :icon-class="item.icon" :size="17" />
            <span>{{ navItemTip(item) }}</span>
          </button>
          <button ref="measureMoreRef" type="button" tabindex="-1" class="nav-horizontal-more shrink-0" :class="{ 'is-active': moreMenuActive }">
            <i class="ri-more-2-fill text-[17px]" />
            <span>{{ $t('navigation.more') }}</span>
            <i :class="isBottom ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'" class="text-[14px] opacity-70" />
          </button>
        </div>
      </nav>

      <span v-if="isTop" ref="utilitiesDividerRef" class="nav-utilities-divider h-4 w-px shrink-0" aria-hidden="true" />

      <div ref="utilitiesRef" class="flex shrink-0 items-center gap-1.5 no-drag" :class="isBottom ? 'col-start-3 row-start-1 justify-self-end' : ''">
        <button
          type="button"
          class="nav-utility"
          :title="$t(isDark ? 'navigation.switchToLightTheme' : 'navigation.switchToDarkTheme')"
          :aria-label="$t('navigation.switchTheme')"
          @click="toggleTheme">
          <i :class="themeIcon" class="text-[18px]" />
        </button>
        <button
          type="button"
          class="nav-utility relative"
          :class="{ 'is-active': isWeChatBridgeActive() }"
          :aria-current="isWeChatBridgeActive() ? 'page' : undefined"
          :title="$t('wechat.navigationTitle', { status: wxStatusText })"
          :aria-label="$t('wechat.navigationAria', { status: wxStatusText })"
          @click="router.push('/wechat-bridge')">
          <SvgIcon icon-class="clawbot" :size="19" />
          <span class="wx-status-dot absolute" :class="wxDotClass" :data-status="botStore.connectionStatus" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="nav-utility"
          :class="{ 'is-active': isSettingsActive() }"
          :aria-current="isSettingsActive() ? 'page' : undefined"
          :title="$t('navigation.entry')"
          :aria-label="$t('navigation.entry')"
          @click="router.push('/settings')">
          <i class="ri-settings-3-line text-[18px]" />
        </button>
        <button
          type="button"
          class="nav-profile"
          :class="{ 'is-active': isProfileActive() }"
          :aria-current="isProfileActive() ? 'page' : undefined"
          :title="$t('navigation.profile')"
          :aria-label="$t('navigation.profile')"
          @click="router.push('/profile')">
          <i class="ri-user-3-line text-[17px]" />
        </button>
      </div>
    </div>
  </div>

  <nav
    v-else
    class="relative flex h-full flex-col shrink-0 border-0 border-solid drag-region"
    :class="[
      isRightRail ? 'border-l-2' : 'border-r-2',
      isDark ? 'bg-d1 border-bdr' : 'bg-l1 border-bdrL',
      isRightRail ? 'right-nav-rail order-2' : 'left-nav-rail order-0',
    ]"
    :style="{ width: iconRailWidth + 'px' }"
    :aria-label="$t('navigation.mainNavigation')"
    @contextmenu="openNavigationContextMenu">
    <div class="no-drag flex flex-col gap-1.5 w-full px-[6px] mt-2">
      <button
        v-for="item in primaryNavItems"
        :key="item.name"
        type="button"
        class="nav-rail-btn h-8 rounded-lg flex items-center justify-center transition-all"
        :class="navItemTone(item)"
        :aria-current="isActive(item) ? 'page' : undefined"
        :aria-label="navItemTip(item)"
        @click="navigateTo(item)">
        <span v-show="isActive(item)" class="absolute top-2 bottom-2 w-[3px] rounded-r" :class="isRightRail ? 'right-0 rounded-l rounded-r-none' : 'left-0'" :style="{ backgroundColor: accentHex }" />
        <i v-if="!item.isSvg" :class="item.icon" class="text-[20px]" />
        <SvgIcon v-else :icon-class="item.icon" :size="18" />
        <span class="nav-tip" :class="isRightRail ? 'right-tip' : ''">{{ navItemTip(item) }}</span>
      </button>

      <button
        ref="moreTriggerRef"
        type="button"
        class="nav-rail-btn h-8 rounded-lg flex items-center justify-center transition-all"
        :class="moreMenuActive || moreMenuOpen
          ? (isDark ? 'text-wt-main bg-brand-400/12' : 'text-lt-main bg-brand-50')
          : (isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/4' : 'text-lt-sub hover:text-lt-main hover:bg-l4')"
        :title="$t('navigation.more')"
        :aria-label="$t('navigation.moreNavigation')"
        :aria-expanded="moreMenuOpen"
        aria-haspopup="menu"
        @click="toggleMoreMenu">
        <i class="ri-more-2-fill text-[20px]" />
        <span class="nav-tip" :class="isRightRail ? 'right-tip' : ''">{{ $t('navigation.more') }}</span>
      </button>
    </div>

    <div class="no-drag flex flex-col gap-1.5 w-full px-[6px] mt-auto mb-2">
      <button type="button" class="nav-rail-btn h-8 rounded-lg flex items-center justify-center transition-all" :class="isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/4' : 'text-lt-sub hover:text-lt-main hover:bg-l4'" :title="$t(isDark ? 'navigation.switchToLightTheme' : 'navigation.switchToDarkTheme')" :aria-label="$t('navigation.switchTheme')" @click="toggleTheme">
        <i :class="themeIcon" class="text-[20px]" />
        <span class="nav-tip" :class="isRightRail ? 'right-tip' : ''">{{ $t('navigation.switchTheme') }}</span>
      </button>
      <button type="button" class="nav-rail-btn h-8 rounded-lg flex items-center justify-center transition-all relative" :class="isWeChatBridgeActive() ? (isDark ? 'text-wt-main bg-brand-400/12' : 'text-lt-main bg-brand-50') : (isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/4' : 'text-lt-sub hover:text-lt-main hover:bg-l4')" :title="$t('wechat.navigationTitle', { status: wxStatusText })" :aria-label="$t('wechat.navigationAria', { status: wxStatusText })" @click="router.push('/wechat-bridge')">
        <span v-show="isWeChatBridgeActive()" class="absolute top-2 bottom-2 w-[3px] rounded-r" :class="isRightRail ? 'right-0 rounded-l rounded-r-none' : 'left-0'" :style="{ backgroundColor: accentHex }" />
        <SvgIcon icon-class="clawbot" :size="20" />
        <span class="wx-status-dot absolute" :class="wxDotClass" :data-status="botStore.connectionStatus" aria-hidden="true" />
        <span class="nav-tip" :class="isRightRail ? 'right-tip' : ''">{{ t('wechat.navigationLabel') }}</span>
      </button>
      <button type="button" class="nav-rail-btn h-8 rounded-lg flex items-center justify-center transition-all relative" :class="isSettingsActive() ? (isDark ? 'text-wt-main bg-brand-400/12' : 'text-lt-main bg-brand-50') : (isDark ? 'text-wt-sub hover:text-wt-main hover:bg-white/4' : 'text-lt-sub hover:text-lt-main hover:bg-l4')" :title="$t('navigation.entry')" :aria-label="$t('navigation.entry')" @click="router.push('/settings')">
        <span v-show="isSettingsActive()" class="absolute top-2 bottom-2 w-[3px] rounded-r" :class="isRightRail ? 'right-0 rounded-l rounded-r-none' : 'left-0'" :style="{ backgroundColor: accentHex }" />
        <i class="ri-settings-3-line text-[20px]" />
        <span class="nav-tip" :class="isRightRail ? 'right-tip' : ''">{{ $t('navigation.entry') }}</span>
      </button>
      <button type="button" class="nav-profile nav-rail-profile mx-auto mt-1" :class="isProfileActive() ? 'ring-2 ring-offset-1 scale-105' : 'hover:ring-2 hover:ring-offset-1'" :style="{ background: 'linear-gradient(135deg, var(--brand), #A78BFA)', boxShadow: isProfileActive() ? '0 0 0 2px ' + accentHex : '' }" :title="$t('navigation.profile')" :aria-label="$t('navigation.profile')" @click="router.push('/profile')">
        <i class="ri-user-3-line text-[20px]" />
        <span class="nav-tip" :class="isRightRail ? 'right-tip' : ''">{{ $t('navigation.profile') }}</span>
      </button>
    </div>
  </nav>

  <Teleport to="body">
    <div
      v-if="moreMenuOpen"
      ref="moreMenuRef"
      class="nav-more-menu fixed z-[1000] w-56 rounded-xl border border-solid shadow-xl"
      :class="isDark ? 'nav-more-menu--dark bg-d2 border-d4' : 'nav-more-menu--light bg-white border-bdrF'"
      :style="{ left: `${moreMenuPosition.left}px`, top: `${moreMenuPosition.top}px`, visibility: moreMenuPositionReady ? 'visible' : 'hidden' }"
      @contextmenu.prevent>
      <span
        class="nav-more-arrow"
        :data-side="moreMenuArrowSide"
        :style="isHorizontal ? { left: `${moreMenuArrowOffset}px` } : { top: `${moreMenuArrowOffset}px` }"
        aria-hidden="true" />
      <div class="nav-more-content relative overflow-y-auto p-1.5" :style="{ maxHeight: `${moreMenuMaxHeight}px` }">
        <template v-for="(group, index) in moreMenuGroups" :key="group.label">
          <div class="px-2.5 py-1.5 text-[11px] font-semibold" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ group.label }}</div>
          <button
            v-for="item in group.items"
            :key="item.name"
            type="button"
            class="nav-more-item w-full flex items-center gap-2.5 px-2.5 py-2 text-left text-[12px]"
            :class="{ 'is-active': isActive(item) }"
            :aria-current="isActive(item) ? 'page' : undefined"
            @click="navigateTo(item)">
            <i v-if="!item.isSvg" :class="item.icon" class="text-[17px]" />
            <SvgIcon v-else :icon-class="item.icon" :size="17" />
            <span class="flex-1">{{ navItemTip(item) }}</span>
            <span v-if="item.name === 'RecycleBin' && recycleBinStore.totalCount > 0" class="min-w-[17px] h-[17px] px-1 rounded-full bg-red-400 text-white text-[9px] font-bold flex items-center justify-center">
              {{ recycleBinStore.totalCount > 99 ? '99+' : recycleBinStore.totalCount }}
            </span>
          </button>
          <div v-if="index < moreMenuGroups.length - 1" class="my-1.5 border-t border-solid" :class="isDark ? 'border-d4' : 'border-bdrF'" />
        </template>
      </div>
    </div>

    <div
      v-if="contextMenu"
      ref="contextMenuRef"
      class="fixed z-[1001] w-52 rounded-xl border p-1.5 shadow-xl"
      :class="isDark ? 'bg-d2 border-d4' : 'bg-white border-bdrF'"
      :style="{ left: `${contextMenu.left}px`, top: `${contextMenu.top}px` }"
      @contextmenu.prevent>
      <div class="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide" :class="isDark ? 'text-wt-dim' : 'text-lt-aux'">{{ $t('navigation.position') }}</div>
      <button
        v-for="option in positionOptions"
        :key="option.key"
        type="button"
        class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-[12px] transition-colors"
        :class="settingsStore.navigationLayout === option.key
          ? (isDark ? 'text-wt-main bg-brand-400/12' : 'text-lt-main bg-brand-50')
          : (isDark ? 'text-wt-sub hover:bg-white/5 hover:text-wt-main' : 'text-lt-sub hover:bg-l4 hover:text-lt-main')"
        @click="setNavigationPosition(option.key)">
        <i :class="option.icon" class="text-[17px]" />
        <span class="flex-1">{{ option.label }}</span>
        <i v-if="settingsStore.navigationLayout === option.key" class="ri-check-line text-[15px] text-brand-500" />
      </button>
      <div class="my-1.5 border-t" :class="isDark ? 'border-d4' : 'border-bdrF'" />
      <button type="button" class="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-[12px] transition-colors" :class="isDark ? 'text-wt-sub hover:bg-white/5 hover:text-wt-main' : 'text-lt-sub hover:bg-l4 hover:text-lt-main'" @click="contextMenu = null; router.push('/settings/preference')">
        <i class="ri-settings-3-line text-[17px]" />
        {{ $t('navigation.openPreferences') }}
      </button>
    </div>
  </Teleport>
</template>

<style scoped>
.navigation-horizontal {
  background: var(--ui-nav-bg, var(--ui-bg-1));
}
.navigation-horizontal--bottom {
  height: 48px;
  column-gap: 24px;
}
.navigation-horizontal--top {
  padding-left: calc(12px + var(--nav-leading-inset, 0px));
}
.nav-horizontal-bottom::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 1px;
  background: var(--ui-nav-border, var(--ui-border-panel));
  pointer-events: none;
  z-index: 1;
}
.nav-more-menu {
  max-width: calc(100vw - 16px);
}
.nav-more-content {
  border-radius: inherit;
}
.nav-more-arrow {
  position: absolute;
  width: 10px;
  height: 10px;
  background-color: inherit;
  border-color: inherit;
  border-style: solid;
  border-width: 1px 0 0 1px;
  pointer-events: none;
}
.nav-more-arrow[data-side='top'] {
  top: -6px;
  transform: translateX(-50%) rotate(45deg);
}
.nav-more-arrow[data-side='bottom'] {
  bottom: -6px;
  transform: translateX(-50%) rotate(225deg);
}
.nav-more-arrow[data-side='left'] {
  left: -6px;
  transform: translateY(-50%) rotate(-45deg);
}
.nav-more-arrow[data-side='right'] {
  right: -6px;
  transform: translateY(-50%) rotate(135deg);
}
.nav-horizontal-link,
.nav-horizontal-more {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 12px;
  border-radius: var(--ui-radius-control, 6px);
  color: var(--ui-text-sub);
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  transition: background-color var(--ui-motion-fast, 140ms), color var(--ui-motion-fast, 140ms), box-shadow var(--ui-motion-fast, 140ms);
}
.navigation-horizontal--top .nav-horizontal-link,
.navigation-horizontal--top .nav-horizontal-more {
  height: 28px;
}
.nav-horizontal-link:hover,
.nav-horizontal-more:hover,
.nav-more-item:hover {
  color: var(--ui-text-main);
  background: var(--ui-fill-hover);
}
.nav-horizontal-link.is-active,
.nav-horizontal-more.is-active,
.nav-horizontal-more.is-open {
  color: var(--ui-text-main);
  background: var(--ui-nav-active-bg, var(--ui-bg-2));
  box-shadow: inset 0 0 0 1px var(--ui-nav-active-border, var(--ui-border-card));
}
.nav-horizontal-link.is-active,
.nav-horizontal-more.is-active {
  font-weight: 600;
}
.nav-horizontal-link.is-active::after,
.nav-horizontal-more.is-active::after {
  content: '';
  position: absolute;
  bottom: -4px;
  left: 12px;
  right: 12px;
  height: 2px;
  border-radius: 2px;
  background: var(--brand);
}
.navigation-horizontal--bottom .nav-horizontal-link.is-active::after,
.navigation-horizontal--bottom .nav-horizontal-more.is-active::after {
  top: -5px;
  bottom: auto;
}
.nav-horizontal-link.is-active > i,
.nav-horizontal-more.is-active > i:first-child,
.nav-more-item.is-active > i {
  color: var(--brand);
}
.nav-horizontal-more { gap: 6px; }
.nav-utilities-divider {
  background: var(--ui-nav-border, var(--ui-border-panel));
}
.nav-utility {
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--ui-radius-control, 6px);
  color: var(--ui-text-sub);
  transition: background 0.12s, color 0.12s;
}
.navigation-horizontal--top .nav-utility {
  width: 28px;
  height: 28px;
}
.nav-utility:hover,
.navigation-horizontal .nav-profile:hover {
  color: var(--ui-text-main);
  background: var(--ui-fill-hover);
}
.nav-utility.is-active,
.navigation-horizontal .nav-profile.is-active {
  color: var(--ui-text-main);
  background: var(--ui-nav-active-bg, var(--ui-fill-active));
  box-shadow: inset 0 0 0 1px var(--ui-nav-active-border, var(--ui-nav-border, var(--ui-border-panel)));
}
.navigation-horizontal .nav-utility,
.navigation-horizontal .nav-profile {
  position: relative;
}
.navigation-horizontal .nav-utility.is-active::after,
.navigation-horizontal .nav-profile.is-active::after {
  content: '';
  position: absolute;
  left: 4px;
  right: 4px;
  bottom: -5px;
  height: 2px;
  border-radius: 2px;
  background: var(--brand);
}
.navigation-horizontal--top .nav-utility.is-active::after,
.navigation-horizontal--top .nav-profile.is-active::after {
  bottom: -5px;
}
.navigation-horizontal--bottom .nav-utility.is-active::after,
.navigation-horizontal--bottom .nav-profile.is-active::after {
  top: -5px;
  bottom: auto;
}
.nav-more-item {
  border-radius: var(--ui-radius-control, 6px);
  color: var(--ui-text-sub);
  transition: background-color var(--ui-motion-fast, 140ms), color var(--ui-motion-fast, 140ms);
}
.nav-more-item.is-active {
  color: var(--ui-text-main);
  background: var(--ui-fill-active);
  font-weight: 600;
}
.nav-more-menu--light .nav-more-item:hover,
.nav-more-menu--light .nav-more-item.is-active:hover,
.nav-more-menu--light .nav-more-item:focus-visible {
  color: var(--ui-brand-600, var(--brand));
  background: rgba(var(--brand-rgb), 0.1);
  box-shadow: inset 0 0 0 1px rgba(var(--brand-rgb), 0.2);
}
.nav-more-menu--dark .nav-more-item:hover,
.nav-more-menu--dark .nav-more-item.is-active:hover,
.nav-more-menu--dark .nav-more-item:focus-visible {
  color: var(--ui-brand-400, var(--brand));
  background: rgba(var(--brand-rgb), 0.14);
  box-shadow: inset 0 0 0 1px rgba(var(--brand-rgb), 0.24);
}
.navigation-horizontal button:focus-visible,
.nav-more-item:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 2px;
}
.nav-profile {
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-left: 2px;
  border-radius: 9999px;
  color: white;
  transition: box-shadow 0.12s, transform 0.12s;
}
.navigation-horizontal .nav-profile {
  margin-left: 0;
  color: var(--ui-text-sub);
  background: var(--ui-fill-subtle);
  box-shadow: inset 0 0 0 1px var(--ui-nav-border, var(--ui-border-panel));
}
.wx-status-dot {
  top: 4px;
  right: 4px;
  width: 7px;
  height: 7px;
  border: 1.5px solid var(--ui-nav-bg, var(--ui-bg-1));
  border-radius: 9999px;
  transition: background-color var(--ui-motion-fast, 140ms);
}
.wx-status-dot--connected {
  background: var(--success, var(--ui-output-500));
}
.wx-status-dot--scanning {
  background: var(--warning, #d97706);
}
.wx-status-dot--expired {
  background: var(--error, #dc2626);
}
.wx-status-dot--disconnected {
  background: var(--ui-text-dim);
}
.nav-utility:hover .wx-status-dot {
  border-color: var(--ui-fill-hover);
}
.nav-utility.is-active .wx-status-dot {
  border-color: var(--ui-nav-active-bg, var(--ui-fill-active));
}
.nav-rail-btn:hover .wx-status-dot {
  border-color: var(--ui-fill-hover);
}
.nav-rail-profile {
  margin-left: auto;
  margin-right: auto;
}
.left-nav-rail > .no-drag {
  padding-right: 4px;
}
.right-nav-rail > .no-drag {
  padding-left: 4px;
}
.nav-rail-btn,
.nav-rail-profile {
  position: relative;
}
.nav-rail-btn .nav-tip,
.nav-rail-profile .nav-tip {
  position: absolute;
  left: calc(100% + 10px);
  top: 50%;
  transform: translateY(-50%);
  white-space: nowrap;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid var(--ui-border-card);
  background-color: var(--ui-popover-bg, var(--ui-bg-2));
  color: var(--ui-text-main);
  box-shadow: var(--ui-shadow-popup);
  font-size: 13px;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s;
  z-index: 100;
  font-weight: 500;
}
.nav-rail-btn:hover .nav-tip,
.nav-rail-profile:hover .nav-tip { opacity: 1; }
.right-nav-rail .nav-rail-btn .nav-tip,
.right-nav-rail .nav-rail-profile .nav-tip {
  left: auto;
  right: calc(100% + 10px);
}
.nav-measure-row {
  position: fixed;
  top: 0;
  left: -10000px;
  display: flex;
  gap: 4px;
  width: max-content;
  visibility: hidden;
  pointer-events: none;
  white-space: nowrap;
}
</style>
