export {}

declare global {
  interface OcrProviderSettings {
    id?: string
    type: 'mineru' | 'paddleocr'
    base_url: string
    api_key_ref: string
    config?: Record<string, unknown>
  }
  type UiLanguage = 'en' | 'zh-CN'
  interface UiLocaleState {
    uiLocale: 'system' | UiLanguage
    systemLocale: UiLanguage
    resolvedLocale: UiLanguage
  }
  interface LearningPreparationToken { id: string; version: number; revision: number }
  interface LearningPreparationSource {
    type: string; id?: string; path?: string; wikiId?: string; kbId?: string; name: string
    learningScope?: { format: 'pdf' | 'docx'; mode: 'all' | 'chapters' | 'range'; stamp: string; ranges: { title: string; start: number; end: number }[]; directory?: { start: number; end: number; offset: number } }
  }
  interface LearningPreparationDraft {
    outcome: string; priorKnowledge: string; topic: string; exclusions: string; depth: string; exercises: string; sourceRoles: string; notes: string
    sources: LearningPreparationSource[]
    timeRanges: Record<string, { startMs: number; endMs: number }>
    webSearchPolicy: 'sources_only' | 'on_demand'
    provenance: Record<string, 'user' | 'goal' | 'suggestion'>
  }
  interface LearningPreparationQuestion {
    id: string; field: Exclude<keyof LearningPreparationDraft, 'provenance'>
    kind: 'single' | 'multiple' | 'text' | 'source' | 'chapter_scope' | 'page_range' | 'time_range'
    label: string; description: string; options: { value: string; label: string }[]
    value: unknown; required: boolean; source: 'user' | 'goal' | 'suggestion'; sourceKey?: string; conflict?: boolean
  }
  interface LearningPreparationModel {
    providerId?: string; apiKey?: string; baseUrl?: string; model?: string; apiFormat?: string
    modelHasVision?: boolean
    visionModel?: { modelHasVision: boolean; providerId: string; apiKey: string; baseUrl: string; model: string; apiFormat: string } | null
  }
  interface LearningPreparationRequest extends LearningPreparationModel {
    goalId: string; flowId?: string; requestId?: string; request?: string; answer?: string; draft?: Partial<LearningPreparationDraft>; answered?: string[]; manual?: boolean
  }
  interface LearningPreparationRecord extends LearningPreparationToken {
    goalId: string; status: 'questions' | 'review' | 'confirmed' | 'running'
    draft: LearningPreparationDraft; questions: LearningPreparationQuestion[]; request: string; action: string; warnings: string[]
  }
  interface Window {
    __REVIVA_WORKSPACE_ID__?: string
    electronAPI: {
      openDirectory: () => Promise<string | null>
      openFile: (options?: any) => Promise<string[]>
      saveTextFile: (options: any, content: string) => Promise<{ success: boolean; path?: string; canceled?: boolean; error?: string }>
      saveMarkdownDocx: (options: any, markdown: string) => Promise<{ success: boolean; path?: string; canceled?: boolean; error?: string }>
      readFile: (filePath: string, options?: any) => Promise<{ success: boolean; data?: string; error?: string }>
      writeFile: (filePath: string, content: string, options?: any) => Promise<{ success: boolean; error?: string }>
      listDir: (dirPath: string, options?: any) => Promise<{ success: boolean; data?: any[]; error?: string }>
      rename: (oldPath: string, newPath: string) => Promise<{ success: boolean; error?: string }>
      deleteFile: (filePath: string) => Promise<{ success: boolean; error?: string }>
      exists: (filePath: string) => Promise<boolean>
      stat: (filePath: string) => Promise<{ success: boolean; data?: any; error?: string }>
      openPath: (filePath: string) => Promise<{ success: boolean; error?: string }>
      showItemInFolder: (filePath: string) => Promise<{ success: boolean; error?: string }>
      getVersion: () => Promise<string>
      getUiLocale: () => Promise<UiLocaleState>
      setUiLocale: (preference: UiLocaleState['uiLocale'], preparedLocale: UiLanguage) => Promise<UiLocaleState>
      getLogoVariant: () => Promise<{ success: boolean; logoVariant?: string }>
      setLogoVariant: (logoVariant: string) => Promise<{ success: boolean; logoVariant?: string; error?: string }>
      setBrandingIcons: (logoVariant: string, mode: 'light' | 'dark') => Promise<{ success: boolean; error?: string }>
      getPath: (name: string) => Promise<string>
      genTasks: {
        create: (request: Record<string, unknown>) => Promise<{ success: boolean; task?: Record<string, unknown>; error?: string }>
        cancel: (taskId: string) => Promise<{ success: boolean; status?: string }>
        pollCloud: (taskId: string) => Promise<{ success: boolean; error?: string }>
        onProgress: (callback: (data: { taskId: string; progress: number; message: string }) => void) => void
        onCompleted: (callback: (data: { taskId: string; artifactId: string; artifactIds?: string[]; groupId: string }) => void) => void
        onFailed: (callback: (data: { taskId: string; error: string }) => void) => void
        onCancelled: (callback: (data: { taskId: string; error: string }) => void) => void
        removeListeners: () => void
      }
      dataTransfer?: {
        getCategories: () => Promise<{ success: boolean; data?: any[]; error?: string }>
        getSummary: () => Promise<{ success: boolean; data?: Record<string, any>; error?: string }>
        export: (options: { categories: string[]; includeCredentials?: boolean }) => Promise<{ success: boolean; canceled?: boolean; data?: any; error?: string }>
      }
      media?: {
        transcribeAudio: (audio: ArrayBuffer, options: { requestId: string; ref: string; audioFormat: string; durationMs?: number; streaming?: boolean }) => Promise<{ success: boolean; text?: string; message?: string; warnings?: string[] }>
        cancelTranscription: (requestId: string) => Promise<{ success: boolean }>
        onTranscriptionPartial: (callback: (data: { requestId: string; text: string }) => void) => () => void
        [key: string]: any
      }
      realtimeASR?: {
        start: (config: { sessionId: string; workspaceId: string; apiKey: string; model: string; region?: string; language?: string; customParams?: Record<string, any>; format?: string; sampleRate?: number }) => Promise<{ ok: boolean; error?: string; taskId?: string }>
        sendAudio: (audio: ArrayBuffer, sessionId: string) => void
        stop: (sessionId: string) => Promise<{ ok: boolean; text?: string; error?: string }>
        cancel: (sessionId: string) => Promise<{ ok: boolean }>
        onStarted: (callback: (data: any) => void) => () => void
        onPartial: (callback: (data: any) => void) => () => void
        onComplete: (callback: (data: any) => void) => () => void
        onError: (callback: (data: any) => void) => () => void
        onClosed: (callback: (data: any) => void) => () => void
      }
      theme?: {
        list: () => Promise<any>
        readCss: (id: string) => Promise<any>
        import: () => Promise<any>
        remove: (id: string) => Promise<any>
        openDirectory: () => Promise<any>
        readCustomCss: () => Promise<any>
        stageCustomCss: (css: string) => Promise<any>
        commitCustomCss: () => Promise<any>
        discardPendingCustomCss: () => Promise<any>
        resetCustomCss: () => Promise<any>
      }
      openExternal?: (url: string) => Promise<{ success: boolean; error?: string }>
      quit?: () => Promise<{ success: boolean; error?: string }>
      setStartup?: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>
      setMinimizeToTray?: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>
      setTrayIcon?: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>
      setTrayMenu?: (items: any[]) => Promise<{ ok: boolean; error?: string; items?: any[] }>
      onTrayNavigate?: (callback: (route: string) => void) => any
      removeTrayNavigateListener?: (handler: any) => void
      setSingleInstance?: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>
      workdir?: {
        init: (rootPath: string) => Promise<{ rootPath?: string; docsPath?: string; notesPath?: string; error?: string }>
        selectRoot: () => Promise<{ rootPath?: string; docsPath?: string; notesPath?: string; error?: string } | null>
        selectDir: () => Promise<{ path?: string; error?: string } | null>
        getStatus: () => Promise<{ initialized: boolean; rootPath?: string | null; docsPath?: string | null; notesPath?: string | null }>
      }
      workspace?: {
        list: () => Promise<any>
        getBootstrapState: () => Promise<any>
        selectDirectory: (options?: { title?: string; defaultPath?: string }) => Promise<{ path?: string; canceled?: boolean; error?: string; errorCode?: string }>
        create: (data: { rootPath: string; name?: string }) => Promise<any>
        open: (data: { rootPath: string }) => Promise<any>
        setPending: (id: string) => Promise<any>
        cancelPending: () => Promise<any>
        rename: (data: { id: string; name: string }) => Promise<any>
        remove: (id: string) => Promise<any>
        migrate: (data: { targetRoot: string; name?: string }) => Promise<any>
        cleanupFailedMigration: (targetRoot: string) => Promise<any>
        onMigrationProgress: (callback: (progress: any) => void) => any
        removeMigrationProgressListener: (handler: any) => void
      }
      skill?: {
        install: (skillId: string, data: any) => Promise<any>
        update: (skillId: string, data: any) => Promise<any>
        create: (skillId: string, data: any) => Promise<any>
        save: (skillId: string, data: any) => Promise<any>
        delete: (skillId: string, options?: any) => Promise<any>
        uninstall: (skillId: string) => Promise<any>
        listFiles: (skillId: string) => Promise<any>
        readFile: (skillId: string, relativePath: string) => Promise<any>
        writeFile: (skillId: string, relativePath: string, content: string) => Promise<any>
        pickImportSource: (type: 'zip' | 'folder' | 'skill') => Promise<any>
        importSource: (sessionId: string, options: any) => Promise<any>
        isInstalled: (skillId: string) => Promise<any>
        listBuiltin: () => Promise<any>
      }
      wiki?: {
        list: () => Promise<any>
        get: (id: string) => Promise<any>
        create: (data: any) => Promise<any>
        delete: (id: string) => Promise<any>
        listPages: (id: string) => Promise<any>
        readPage: (id: string, pagePath: string) => Promise<any>
        listSources: (id: string) => Promise<any>
        addSource: (id: string, data: any) => Promise<any>
        addNoteSource: (id: string, noteId: string) => Promise<any>
        reparseSource: (id: string, sourceId: string) => Promise<any>
        deleteSource: (id: string, sourceId: string) => Promise<any>
        listOcrProviders: () => Promise<any>
        setActiveOcrProvider: (provider: OcrProviderSettings | null) => Promise<{
          success: boolean
          data?: Array<OcrProviderSettings & { id: string; enabled: boolean; name: string }>
          error?: string
        }>
        createOcrProvider: (data: any) => Promise<any>
        updateOcrProvider: (providerId: string, data: any) => Promise<any>
        deleteOcrProvider: (providerId: string) => Promise<any>
        listOcrJobs: (id: string, sourceId?: string) => Promise<any>
        runOcr: (id: string, sourceId: string, providerId?: string) => Promise<any>
        getJobs: (id: string) => Promise<any>
        updateAgentConfig: (id: string, patch: any) => Promise<any>
        agentDraft: (req: any) => Promise<any>
        agentRun: (req: any) => Promise<any>
        wikiTool: (req: any) => Promise<any>
      }
      webImport?: {
        getSettings: () => Promise<any>
        saveSettings: (patch: any) => Promise<any>
        createJob: (data: any) => Promise<any>
        listJobs: (filters: any) => Promise<any>
        getJob: (id: string) => Promise<any>
        retryJob: (id: string) => Promise<any>
        deleteJob: (id: string) => Promise<any>
        clearFinishedJobs: (filters: any) => Promise<any>
        onJobUpdated: (callback: (job: any) => void) => any
        onNotification: (callback: (job: any) => void) => any
        removeJobUpdatedListener: (handler: any) => void
        removeNotificationListener: (handler: any) => void
      }
      learningMemory?: {
        getSettings: () => Promise<{ success: boolean; data?: any; error?: string }>
        updateSettings: (patch: any) => Promise<{ success: boolean; data?: any; error?: string }>
        getOverview: () => Promise<{ success: boolean; data?: any; error?: string }>
        getRuntimeStatus: () => Promise<{ success: boolean; data?: any; error?: string }>
        retractEvent: (traceId: string) => Promise<{ success: boolean; data?: any; error?: string }>
        clearAll: () => Promise<{ success: boolean; data?: any; error?: string }>
        onUpdated: (callback: (payload: any) => void) => (() => void)
        removeUpdatedListeners: () => void
      }
      learningSpace?: {
        list: () => Promise<any[]>
        get: (goalId: string) => Promise<any>
        getMessages: (goalId: string, options?: { conversationId?: string; beforeId?: string; limit?: number }) => Promise<{ messages: any[]; hasMore: boolean; beforeId: string }>
        createSession: (goalId: string, title?: string) => Promise<any>
        switchSession: (goalId: string, conversationId: string) => Promise<any>
        renameSession: (goalId: string, conversationId: string, title: string) => Promise<any>
        archiveSession: (goalId: string, conversationId: string, archived: boolean) => Promise<any>
        sourceStatus: (goalId: string) => Promise<any[]>
        listKnowledgeBases: (sourceId: string) => Promise<{ id: string; name: string }[]>
        readSource: (goalId: string, request: any) => Promise<any>
        createGoal: (data: any) => Promise<any>
        updateGoal: (goalId: string, patch: any) => Promise<any>
        deleteGoal: (goalId: string) => Promise<any>
        searchConcepts: (goalId: string, query?: string, limit?: number) => Promise<Array<{
          id: string; title: string; summary: string; domain: string; aliases: string[];
          currentNodeId: string; usages: Array<{ node_id: string; goal_id: string; goal_name: string; node_title: string; status: string }>;
          sources: any[]
        }>>
        getDocument: (documentId: string) => Promise<{ id: string; relative_path: string; content: string; content_hash: string; status: 'available' | 'missing'; usages: any[] }>
        getDocumentAsset: (goalId: string, documentId: string, source: string) => Promise<string>
        listDocuments: (goalId: string) => Promise<Array<{ id: string; relative_path: string; node_id: string; node_title: string; content: string; content_hash: string; status: string }>>
        listDocumentAssets: (goalId: string, nodeId: string, documentId: string) => Promise<Array<{ fileName: string; markdownPath: string; sizeBytes: number; referenced: boolean }>>
        removeDocumentAsset: (goalId: string, nodeId: string, documentId: string, assetName: string) => Promise<{ success: boolean; markdownPath: string }>
        saveDocument: (goalId: string, nodeId: string, documentId: string, content: string, expectedHash: string) => Promise<any>
        importDocumentClipboardImages: (goalId: string, nodeId: string, documentId: string, images: Array<{ fileName: string; mimeType: string; bytes: Uint8Array }>) => Promise<{ assets: Array<{ fileName: string; markdownPath: string; sizeBytes: number }>; errors: Array<{ fileName: string; message: string }> }>
        importDocumentAsset: (goalId: string, nodeId: string, documentId: string) => Promise<{ canceled?: boolean; assets?: Array<{ fileName: string; markdownPath: string; sizeBytes: number }>; errors?: Array<{ fileName: string; message: string }> }>
        linkDocument: (goalId: string, nodeId: string, documentId: string) => Promise<any>
        createNode: (goalId: string, data: any) => Promise<any>
        savePathDraft: (goalId: string, nodes: any[], confirmation: LearningPreparationToken) => Promise<any[]>
        updateNode: (goalId: string, nodeId: string, patch: any) => Promise<any>
        deleteNode: (goalId: string, nodeId: string) => Promise<any>
        reorderNodes: (goalId: string, ids: string[]) => Promise<any>
        addEdge: (goalId: string, from: string, to: string) => Promise<any>
        removeEdge: (goalId: string, from: string, to: string) => Promise<any>
        listNotes: (goalId: string, nodeId: string) => Promise<any[]>
    listNoteFolders: (goalId: string) => Promise<Array<{ id: string; parent_id: string; name: string; path: string }>>
    createNoteFolder: (goalId: string, data: { parentId?: string; name: string }) => Promise<{ id: string; parent_id: string; name: string; path: string }>
        saveNote: (goalId: string, nodeId: string, data: any) => Promise<any>
        createQuiz: (goalId: string, nodeId: string, questions: any[]) => Promise<any>
        submitQuiz: (input: any) => Promise<any>
        listAttempts: (goalId: string, nodeId: string) => Promise<any[]>
        listReviewItems: (goalId: string, options?: any) => Promise<any[]>
        updateReviewItem: (goalId: string, itemId: string, patch: any) => Promise<any>
        confirmReviewList: (goalId: string, input: any) => Promise<any>
        readAttachment: (goalId: string, attachmentId: string) => Promise<any>
        pickImages: () => Promise<any[]>
        updateUserMessage: (goalId: string, messageId: string, content: string) => Promise<any>
        deleteMessage: (goalId: string, messageId: string) => Promise<any>
        listAgents: () => Promise<any[]>
        listSourceOptions: () => Promise<any[]>
        sourceChapters: (source: { type: 'document' | 'local_document'; id?: string; path?: string }, request?: any) => Promise<any>
        importSourceDocuments: (remaining: number) => Promise<{ documents: any[], errors: { name: string, message: string }[] }>
        recordEvidence: (goalId: string, nodeId: string, input: any) => Promise<any>
        chat: (input: any) => Promise<any>
        preparePath: (input: LearningPreparationRequest) => Promise<LearningPreparationRecord | { cancelled: true }>
        cancelPreparation: (requestId: string) => Promise<boolean>
        confirmPath: (input: LearningPreparationToken & { goalId: string }) => Promise<LearningPreparationRecord>
        generatePath: (input: LearningPreparationModel & { goalId: string; requestId?: string; agentId?: string; confirmation: LearningPreparationToken }) => Promise<any>
        cancelPath: (requestId: string) => Promise<boolean>
        onPathProgress: (callback: (progress: {
          requestId: string, goalId: string, phase: 'sources' | 'draft' | 'review' | 'revise' | 'verify',
          sourceCount: number, sourcesDone: number, sourcesRead: number
        }) => void) => () => void
        generateQuiz: (input: any) => Promise<any>
      }
      db?: {
        msgs: {
          list: (convId: string) => Promise<any[]>
          get: (id: string) => Promise<any>
          getPreviousUser: (convId: string, assistantMsgId: string) => Promise<any>
          listPaginated: (convId: string, limit: number, offset: number) => Promise<any[]>
          count: (convId: string) => Promise<number>
          clear: (convId: string) => Promise<{ deletedCount: number }>
          previewRetry: (convId: string, targetId: string, edit?: { content: string; inputDocument?: any[]; resolvedContent?: string }) => Promise<{
            user: any; prefixCount: number; version: string; deleteCount: number; hasAnswer: boolean; hasLater: boolean
          }>
          create: (data: any) => Promise<any>
          update: (id: string, data: any) => Promise<any>
          delete: (id: string) => Promise<any>
        }
        noteFolders: any
        agents?: any
        skills?: any
        notes: {
          list: (folderId?: string) => Promise<any[]>
          get: (id: string) => Promise<any>
          create: (data: any) => Promise<any>
          update: (id: string, data: any) => Promise<any>
          delete: (id: string) => Promise<any>
        }
        settings?: any
      }
      recycleBin?: any
      translate?: {
        run: (req: {
          providerId?: string
          apiFormat?: string
          apiKey: string
          baseUrl: string
          modelId: string
          temperature?: number
          system?: string
          userMessage: string
        }) => Promise<{ success: boolean; text?: string; error?: string }>
      }
      checkEnv: (keys?: string[]) => Promise<{ success: boolean; data?: Record<string, any> }>
      installPythonPdfLibs: () => Promise<any>
      installPythonOfficeLibs: () => Promise<any>
      installPythonMathVizLibs: () => Promise<any>
      getPythonStatus: () => Promise<{ success: boolean; data?: any }>
      ensureVenv: () => Promise<any>
      rebuildVenv: () => Promise<any>
 deleteVenv: () => Promise<{ success: boolean; removed?: boolean; venvPath?: string; error?: string }>
      setVenvPath: (p: string) => Promise<{ success: boolean; error?: string }>
      setInterpreterSource: (source: 'builtin' | 'system') => Promise<{ success: boolean; error?: string }>
      detectSystemPython: () => Promise<{ success: boolean; data?: any }>
      installPackages: (opts: { packages: string[]; checkScript?: string; label?: string }) => Promise<any>
      listPackages: () => Promise<{ success: boolean; packages?: any[]; error?: string }>
      uninstallPackage: (name: string) => Promise<any>
      getPackageInfo: (name: string) => Promise<any>
      onMainProcessMessage: (callback: (...args: any[]) => void) => void
      onRevivaSettingsChanged?: (callback: (data: { keys: string[] }) => void) => any
      removeRevivaSettingsChangedListener?: (handler: any) => void
    }
  }
}
