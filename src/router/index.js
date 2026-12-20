import { createRouter, createWebHashHistory } from 'vue-router'
import { ensureRouteResources } from '@/services/routeResources'
import { t } from '@/i18n'
import { settingsMeta } from '@/views/settings/navigation'

const localTestPage = import.meta.env.DEV
  ? import.meta.glob('../views/test/index.vue')['../views/test/index.vue']
  : undefined

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/landing',
      name: 'Landing',
      component: () => import('@/views/landing/index.vue'),
      meta: { noLayout: true, titleKey: 'landing.pageTitle', get title() { return t(this.titleKey) } },
    },
    {
      path: '/login',
      name: 'Login',
      component: () => import('@/views/login/index.vue'),
      meta: { noLayout: true, titleKey: 'login.login.title', get title() { return t(this.titleKey) }, layout: { iconRail: false } },
    },
    {
      path: '/',
      name: 'Dashboard',
      component: () => import('@/views/dashboard/index.vue'),
      meta: { titleKey: 'navigation.dashboard', get title() { return t(this.titleKey) }, icon: 'ri-dashboard-3-line', layout: { iconRail: true, iconRailWidth: 52 } },
    },
    {
      path: '/workchat',
      name: 'Learn',
      component: () => import('@/views/workchat/index.vue'),
      meta: { titleKey: 'navigation.workchat', get title() { return t(this.titleKey) }, icon: 'ri-chat-smile-2-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/learning-space',
      name: 'LearningSpace',
      component: () => import('@/views/learning-space/LearningGoals.vue'),
      meta: { title: '学习空间', icon: 'ri-compass-3-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/learning-space/:goalId',
      component: () => import('@/views/learning-space/LearningGoalRoute.vue'),
      props: true,
      meta: { layout: { iconRail: true, iconRailWidth: 48 } },
      children: [
        { path: '', name: 'LearningGoalDetail', component: () => import('@/views/learning-space/index.vue'), meta: { title: '学习空间' } },
        { path: 'settings', name: 'LearningGoalSettings', component: () => import('@/views/learning-space/LearningGoalSettings.vue'), meta: { title: '目标设置' } },
      ],
    },
    {
      path: '/spaces',
      name: 'Spaces',
      component: () => import('@/views/spaces/index.vue'),
      meta: { titleKey: 'navigation.knowledge.spaces', get title() { return t(this.titleKey) }, icon: 'ri-database-2-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/spaces/:id',
      name: 'SpaceDetail',
      component: () => import('@/views/spaces/detail.vue'),
      meta: { titleKey: 'navigation.knowledge.spaceDetail', get title() { return t(this.titleKey) }, icon: 'ri-database-2-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/docs-manage',
      name: 'DocsManage',
      component: () => import('@/views/docs/index.vue'),
      meta: { titleKey: 'navigation.knowledge.documents', get title() { return t(this.titleKey) }, icon: 'ri-folder-2-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/notes',
      name: 'Notes',
      component: () => import('@/views/notes/index.vue'),
      meta: { titleKey: 'navigation.knowledge.notes', get title() { return t(this.titleKey) }, icon: 'ri-note-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/wiki',
      name: 'Wiki',
      component: () => import('@/views/wiki/index.vue'),
      meta: { titleKey: 'navigation.knowledge.wiki', get title() { return t(this.titleKey) }, icon: 'ri-book-3-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/recycle-bin',
      name: 'RecycleBin',
      component: () => import('@/views/recycle-bin/index.vue'),
      meta: { titleKey: 'navigation.recycleBin', get title() { return t(this.titleKey) }, icon: 'ri-delete-bin-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/workspace',
      name: 'Workspace',
      component: () => import('@/views/workspace/index.vue'),
      meta: { title: '对话工作台', icon: 'ri-chat-3-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/agents',
      name: 'Agents',
      component: () => import('@/views/agents/index.vue'),
      meta: { title: '智能体', icon: 'ri-sparkling-2-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/agents/create',
      name: 'AgentCreate',
      component: () => import('@/views/agents/edit.vue'),
      meta: { title: '创建 Agent', icon: 'ri-sparkling-2-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/agents/:id/edit',
      name: 'AgentEdit',
      component: () => import('@/views/agents/edit.vue'),
      meta: { title: '编辑 Agent', icon: 'ri-sparkling-2-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/skills',
      name: 'Skills',
      component: () => import('@/views/skills/index.vue'),
      meta: { title: 'Skills', icon: 'ri-flashlight-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/tools',
      name: 'Tools',
      component: () => import('@/views/tools/index.vue'),
      meta: { title: '工具', icon: 'ri-tools-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/tasks',
      name: 'Tasks',
      component: () => import('@/views/tasks/index.vue'),
      meta: { titleKey: 'navigation.tasks', get title() { return t(this.titleKey) }, icon: 'ri-list-check-3', layout: { iconRail: true, iconRailWidth: 52 } },
    },
    {
      path: '/translate',
      name: 'Translate',
      component: () => import('@/views/translate/index.vue'),
      meta: { titleKey: 'navigation.translate', get title() { return t(this.titleKey) }, icon: 'ri-translate-2', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/outputs',
      name: 'Outputs',
      component: () => import('@/views/outputs/index.vue'),
      meta: { titleKey: 'navigation.outputs', get title() { return t(this.titleKey) }, icon: 'ri-file-chart-line', layout: { iconRail: true, iconRailWidth: 52 } },
    },
    {
      path: '/profile',
      name: 'Profile',
      component: () => import('@/views/profile/index.vue'),
      meta: { title: '个人中心', icon: 'ri-user-3-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/profile/transactions',
      name: 'ProfileTransactions',
      component: () => import('@/views/profile/transactions.vue'),
      meta: { title: '积分流水', icon: 'ri-file-list-3-line', layout: { iconRail: true, iconRailWidth: 48 } },
    },
    {
      path: '/settings',
      name: 'Settings',
      component: () => import('@/views/settings/index.vue'),
      meta: { get title() { return t('navigation.settings') }, icon: 'ri-settings-3-line', layout: { iconRail: true, iconRailWidth: 48 } },
      redirect: '/settings/default-models',
      children: [
        {
          path: 'account',
          name: 'SettingsAccount',
          component: () => import('@/views/settings/sections/AccountSection.vue'),
          meta: settingsMeta('account'),
        },
        {
          path: 'default-models',
          name: 'SettingsDefaultModels',
          component: () => import('@/views/settings/sections/DefaultModelsSection.vue'),
          meta: settingsMeta('default-models'),
        },
        {
          path: 'models',
          name: 'SettingsModels',
          component: () => import('@/views/settings/sections/ModelsSection.vue'),
          meta: settingsMeta('models'),
        },
        {
          path: 'speech-models',
          name: 'SettingsSpeechModels',
          component: () => import('@/views/settings/sections/SpeechModelsSection.vue'),
          meta: settingsMeta('speech-models'),
        },
        {
          path: 'image-models',
          name: 'SettingsImageModels',
          component: () => import('@/views/settings/sections/ImageModelsSection.vue'),
          meta: settingsMeta('image-models'),
        },
        {
          path: 'directory',
          name: 'SettingsDirectory',
          component: () => import('@/views/settings/sections/DirectorySection.vue'),
          meta: settingsMeta('directory'),
        },
        {
          path: 'environment',
          name: 'SettingsEnvironment',
          component: () => import('@/views/settings/sections/EnvironmentSection.vue'),
          meta: settingsMeta('environment'),
        },
        {
          path: 'python-env',
          name: 'SettingsPythonEnv',
          component: () => import('@/views/settings/sections/PythonEnvSection.vue'),
          meta: settingsMeta('python-env'),
        },
        {
          path: 'ocr',
          name: 'SettingsOcr',
          component: () => import('@/views/settings/sections/OcrSection.vue'),
          meta: settingsMeta('ocr'),
        },
        {
          path: 'network',
          name: 'SettingsNetwork',
          component: () => import('@/views/settings/sections/NetworkSection.vue'),
          meta: settingsMeta('network'),
        },
        {
          path: 'sandbox',
          name: 'SettingsSandbox',
          component: () => import('@/views/settings/sections/SandboxSection.vue'),
          meta: settingsMeta('sandbox'),
        },
        {
          path: 'creation-tools',
          name: 'SettingsCreationTools',
          component: () => import('@/views/settings/sections/CreationToolsSection.vue'),
          meta: settingsMeta('creation-tools'),
        },
        {
          path: 'memory',
          name: 'SettingsMemory',
          component: () => import('@/views/settings/sections/MemorySection.vue'),
          meta: settingsMeta('memory'),
        },
        {
          path: 'learning-memory',
          name: 'SettingsLearningMemory',
          component: () => import('@/views/settings/sections/LearningMemorySection.vue'),
          meta: settingsMeta('learning-memory'),
        },
        {
          path: 'usage',
          name: 'SettingsUsage',
          component: () => import('@/views/settings/sections/UsageSection.vue'),
          meta: settingsMeta('usage'),
        },
        {
          path: 'theme',
          name: 'SettingsTheme',
          component: () => import('@/views/settings/sections/ThemeSection.vue'),
          meta: settingsMeta('theme'),
        },
        {
          path: 'preference',
          name: 'SettingsPreference',
          component: () => import('@/views/settings/sections/PreferenceSection.vue'),
          meta: settingsMeta('preference'),
        },
        {
          path: 'shortcuts',
          name: 'SettingsShortcuts',
          component: () => import('@/views/settings/sections/ShortcutsSection.vue'),
          meta: settingsMeta('shortcuts'),
        },
        {
          path: 'quick-inputs',
          name: 'SettingsQuickInputs',
          component: () => import('@/views/settings/sections/QuickInputsSection.vue'),
          meta: settingsMeta('quick-inputs'),
        },
        {
          path: 'notifications',
          name: 'SettingsNotifications',
          component: () => import('@/views/settings/sections/NotificationsSection.vue'),
          meta: settingsMeta('notifications'),
        },
        {
          path: 'local-gateway',
          name: 'SettingsLocalGateway',
          component: () => import('@/views/settings/sections/LocalGatewaySection.vue'),
          meta: settingsMeta('local-gateway'),
        },
        {
          path: 'data',
          name: 'SettingsData',
          component: () => import('@/views/settings/sections/DataSection.vue'),
          meta: settingsMeta('data'),
        },
        {
          path: 'about',
          name: 'SettingsAbout',
          component: () => import('@/views/settings/sections/AboutSection.vue'),
          meta: settingsMeta('about'),
        },
        {
         path: 'author',
         name: 'SettingsAuthor',
         component: () => import('@/views/settings/sections/AuthorSection.vue'),
         meta: settingsMeta('author'),
       },
        {
          path: 'guide',
          name: 'SettingsGuide',
          component: () => import('@/views/settings/sections/GuideSection.vue'),
          meta: settingsMeta('guide'),
        },
     ],
   },
    // {
    //   path: '/legal/user-agreement',
    //   name: 'UserAgreement',
    //   component: () => import('@/views/legal/UserAgreement.vue'),
    //   meta: { title: '用户协议', icon: 'ri-file-list-3-line', layout: { iconRail: true, iconRailWidth: 48 } },
    // },
    // {
    //   path: '/legal/privacy-policy',
    //   name: 'PrivacyPolicy',
    //   component: () => import('@/views/legal/PrivacyPolicy.vue'),
    //   meta: { title: '隐私政策', icon: 'ri-lock-line', layout: { iconRail: true, iconRailWidth: 48 } },
    // },
    ...(localTestPage ? [{
      path: '/test',
      name: 'Test',
      component: localTestPage,
      meta: { title: '组件测试', icon: 'ri-test-tube-line', layout: { iconRail: true, iconRailWidth: 52 } },
    }] : []),
    {
      path: '/wechat-bridge',
      name: 'WeChatBridge',
      component: () => import('@/views/wechat-bridge/index.vue'),
      redirect: '/wechat-bridge/connection',
      meta: { get title() { return t('wechat.title') }, icon: 'ri-wechat-line', layout: { iconRail: true, iconRailWidth: 52 } },
      children: [
        { path: 'connection', name: 'WeChatBridgeConnection', component: () => import('@/views/wechat-bridge/tabs/ConnectionTab.vue'), meta: { get title() { return t('wechat.tabs.connection.0') } } },
        { path: 'agent', name: 'WeChatBridgeAgent', component: () => import('@/views/wechat-bridge/tabs/AgentTab.vue'), meta: { get title() { return t('wechat.tabs.agent.0') } } },
        { path: 'memory', name: 'WeChatBridgeMemory', component: () => import('@/views/wechat-bridge/tabs/MemoryTab.vue'), meta: { get title() { return t('wechat.tabs.memory.0') } } },
        { path: 'files', name: 'WeChatBridgeFiles', component: () => import('@/views/wechat-bridge/tabs/FileTab.vue'), meta: { get title() { return t('wechat.tabs.files.0') } } },
        { path: 'reminder', name: 'WeChatBridgeReminder', component: () => import('@/views/wechat-bridge/tabs/ReminderTab.vue'), meta: { get title() { return t('wechat.tabs.reminder.0') } } },
        { path: 'log', name: 'WeChatBridgeLog', component: () => import('@/views/wechat-bridge/tabs/MessageLogTab.vue'), meta: { get title() { return t('wechat.tabs.log.0') } } },
        { path: 'help', name: 'WeChatBridgeHelp', component: () => import('@/views/wechat-bridge/tabs/HelpTab.vue'), meta: { get title() { return t('wechat.tabs.help.0') } } },
      ],
    },
  ],
})

const routeLoadStarts = new WeakMap()
router.beforeEach((to) => {
  if (to.meta.settingsSection) to.meta = { ...to.meta, get title() { return to.matched.at(-1).meta.title } }
  if (import.meta.env.DEV) routeLoadStarts.set(to, performance.now())
})

router.beforeResolve(async (to) => {
  const dataStarted = performance.now()
  try {
    await ensureRouteResources(to.path)
  } catch (error) {
    console.error('[Router] Failed to load page resources:', error)
  } finally {
    if (import.meta.env.DEV) {
      const started = routeLoadStarts.get(to) ?? dataStarted
      const timing = {
        path: to.path,
        moduleMs: Math.round(dataStarted - started),
        dataMs: Math.round(performance.now() - dataStarted),
      }
      console.info(`[dev:route] ${timing.path}；组件/依赖准备（含 CSS）${timing.moduleMs}ms；共享数据等待 ${timing.dataMs}ms`)
      import.meta.hot?.send('reviva:route-load', timing)
      routeLoadStarts.delete(to)
    }
  }
})

export default router
