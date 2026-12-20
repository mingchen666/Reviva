import { parseJSON } from '../../helpers.js'
import { BaseRepository } from '../../repositories/BaseRepository.js'
import { createMediaTables } from '../../../media/persistence/MediaSchema.js'
import { createModelProviderTables } from '../../schema/ModelProviderSchema.js'
import { ModelProviderRepository } from '../../repositories/ModelProviderRepository.js'
import { createImageProviderTables } from '../../schema/ImageProviderSchema.js'
import { ImageProviderRepository } from '../../repositories/ImageProviderRepository.js'
import { createSpeechProviderTables } from '../../schema/SpeechProviderSchema.js'
import { createLearningMemoryTables } from '../../../learning-memory/LearningMemorySchema.js'
import { createLearningRunResultTables } from '../LearningRunResultSchema.js'
import { createLearningSpaceTables, migrateLearningTutorSessions, migrateLearningReviewModes, migrateLearningNoteLinks, migrateLearningConceptIdentities, migrateLearningDocumentIndexes } from '../LearningSpaceSchema.js'

export class VersionedMigrationManager extends BaseRepository {
  _ensureSchemaMigrationsTable() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT DEFAULT (datetime('now'))
      )
    `)
  }

  _getVersionedMigrations() {
    return [
      {
        version: 1,
        name: 'replace_web_scrape_with_jina_mcp',
        up: db => {
          const replaceToolRefs = (value) => {
            const tools = parseJSON(value)
            if (!Array.isArray(tools)) return value
            let changed = false
            const next = []
            for (const toolId of tools) {
              if (toolId === 'web_scrape') {
                changed = true
                if (!next.includes('mcp:jina-mcp-server')) next.push('mcp:jina-mcp-server')
                continue
              }
              if (toolId && !next.includes(toolId)) next.push(toolId)
            }
            return changed ? JSON.stringify(next) : value
          }

          for (const table of ['agents', 'custom_sub_agents']) {
            const rows = db.prepare(`SELECT id, tools FROM ${table}`).all()
            const update = db.prepare(`UPDATE ${table} SET tools = ? WHERE id = ?`)
            for (const row of rows) {
              const nextTools = replaceToolRefs(row.tools)
              if (nextTools !== row.tools) update.run(nextTools, row.id)
            }
          }

          const settings = db.prepare("SELECT key, value FROM settings WHERE key IN ('toolEnabledMap', 'toolProviderConfigMap')").all()
          const updateSetting = db.prepare('UPDATE settings SET value = ? WHERE key = ?')
          for (const row of settings) {
            const parsed = parseJSON(row.value)
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
            if (!Object.prototype.hasOwnProperty.call(parsed, 'web_scrape')) continue
            delete parsed.web_scrape
            updateSetting.run(JSON.stringify(parsed), row.key)
          }
        },
      },
      {
        version: 2,
        name: 'document_read_default_route',
        up: db => {
          const normalizeTools = (value, { preserveBottomTools = false } = {}) => {
            const tools = parseJSON(value)
            if (!Array.isArray(tools)) return value
            let changed = false
            const next = []
            const push = (toolId) => {
              if (toolId && !next.includes(toolId)) next.push(toolId)
            }
            for (const toolId of tools) {
              if (toolId === 'office_read' || toolId === 'pdf_read') {
                if (!preserveBottomTools) {
                  changed = true
                  push('document_read')
                  continue
                }
              }
              push(toolId)
            }
            return changed ? JSON.stringify(next) : value
          }

          const agentRows = db.prepare('SELECT id, tools FROM agents WHERE builtin = 1').all()
          const updateAgent = db.prepare('UPDATE agents SET tools = ? WHERE id = ?')
          for (const row of agentRows) {
            const nextTools = normalizeTools(row.tools, { preserveBottomTools: false })
            if (nextTools !== row.tools) updateAgent.run(nextTools, row.id)
          }

          const subAgentRows = db.prepare('SELECT id, tools FROM custom_sub_agents WHERE builtin = 1').all()
          const updateSubAgent = db.prepare('UPDATE custom_sub_agents SET tools = ? WHERE id = ?')
          for (const row of subAgentRows) {
            const nextTools = normalizeTools(row.tools, { preserveBottomTools: false })
            if (nextTools !== row.tools) updateSubAgent.run(nextTools, row.id)
          }

          const toolRow = db.prepare("SELECT value FROM settings WHERE key = 'toolEnabledMap'").get()
          const toolEnabledMap = parseJSON(toolRow?.value)
          if (toolEnabledMap && typeof toolEnabledMap === 'object' && !Array.isArray(toolEnabledMap)) {
            let changed = false
            if (toolEnabledMap.document_read !== true) {
              toolEnabledMap.document_read = true
              changed = true
            }
            for (const id of ['office_read', 'pdf_read']) {
              if (toolEnabledMap[id] === true) {
                toolEnabledMap[id] = false
                changed = true
              }
            }
            if (toolEnabledMap.__document_read_default_route_migrated !== true) {
              toolEnabledMap.__document_read_default_route_migrated = true
              changed = true
            }
            if (changed) {
              db.prepare('UPDATE settings SET value = ? WHERE key = ?').run(JSON.stringify(toolEnabledMap), 'toolEnabledMap')
            }
          }
        },
      },
      {
        version: 3,
        name: 'create_web_import_jobs',
        up: db => {
          db.exec(`
            CREATE TABLE IF NOT EXISTS web_import_jobs (
              id TEXT PRIMARY KEY,
              target_type TEXT NOT NULL,
              target_ref TEXT NOT NULL,
              requested_url TEXT NOT NULL,
              final_url TEXT DEFAULT '',
              provider TEXT NOT NULL,
              formats_json TEXT DEFAULT '["markdown"]',
              status TEXT DEFAULT 'pending',
              stage TEXT DEFAULT 'queued',
              progress INTEGER DEFAULT 0,
              title TEXT DEFAULT '',
              result_paths_json TEXT DEFAULT '[]',
              source_id TEXT DEFAULT '',
              error_code TEXT DEFAULT '',
              error_message TEXT DEFAULT '',
              usage_json TEXT DEFAULT '{}',
              retry_of TEXT DEFAULT '',
              created_at TEXT DEFAULT (datetime('now')),
              started_at TEXT DEFAULT '',
              completed_at TEXT DEFAULT '',
              updated_at TEXT DEFAULT (datetime('now'))
            );
            CREATE INDEX IF NOT EXISTS idx_web_import_jobs_target
              ON web_import_jobs(target_type, target_ref, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_web_import_jobs_status
              ON web_import_jobs(status, updated_at);
          `)
        },
      },
      {
        version: 4,
        name: 'create_media_ingestion_tables',
        up: db => {
          createMediaTables(db)
        },
      },
      {
        version: 5,
        name: 'add_web_import_file_name',
        up: db => {
          const columns = new Set(db.prepare('PRAGMA table_info(web_import_jobs)').all().map(item => item.name))
          if (!columns.has('file_name')) db.exec("ALTER TABLE web_import_jobs ADD COLUMN file_name TEXT DEFAULT ''")
        },
      },
      {
        version: 6,
        name: 'migrate_llm_providers_to_profiles',
        up: db => {
          createModelProviderTables(db)
          const legacy = db.prepare("SELECT value FROM settings WHERE key = 'providers'").get()
          new ModelProviderRepository({ db }).migrateLegacyProviders(legacy?.value)
        },
      },
      {
        version: 7,
        name: 'create_speech_provider_profiles',
        up: db => {
          createSpeechProviderTables(db)
        },
      },
      {
        version: 8,
        name: 'create_quick_inputs',
        up: db => {
          db.exec(`
            CREATE TABLE IF NOT EXISTS quick_inputs (
              id TEXT PRIMARY KEY,
              title TEXT NOT NULL COLLATE NOCASE,
              type TEXT NOT NULL CHECK (type IN ('command', 'context', 'format')),
              content TEXT NOT NULL,
              description TEXT DEFAULT '',
              enabled INTEGER NOT NULL DEFAULT 1,
              sort_order INTEGER NOT NULL DEFAULT 0,
              created_at TEXT DEFAULT (datetime('now')),
              updated_at TEXT DEFAULT (datetime('now'))
            );
            CREATE UNIQUE INDEX IF NOT EXISTS uq_quick_inputs_title ON quick_inputs(title COLLATE NOCASE);
            CREATE INDEX IF NOT EXISTS idx_quick_inputs_enabled_sort ON quick_inputs(enabled, sort_order, updated_at DESC);
          `)
        },
      },
      {
        version: 10,
        name: 'reset_learning_memory_agent_tool_schema',
        up: db => {
          db.exec(`
            DROP TABLE IF EXISTS learning_extraction_jobs;
            DROP TABLE IF EXISTS learning_review_items;
            DROP TABLE IF EXISTS learning_preferences;
            DROP TABLE IF EXISTS learning_capability_states;
            DROP TABLE IF EXISTS learning_concept_states;
            DROP TABLE IF EXISTS learning_tracks;
            DROP TABLE IF EXISTS learning_events;
            DROP TABLE IF EXISTS learning_settings;
          `)
          createLearningMemoryTables(db)
        },
      },
      {
        version: 11,
        name: 'create_learning_run_results',
        up: db => createLearningRunResultTables(db),
      },
      {
        version: 12,
        name: 'create_image_provider_profiles',
        up: db => {
          createImageProviderTables(db)
          const legacy = db.prepare("SELECT value FROM settings WHERE key = 'imageModels'").get()
          new ImageProviderRepository({ db }).migrateLegacyImageProviders(legacy?.value)
        },
      },
      {
        version: 13,
        name: 'create_wechat_bot_reminders',
        up: db => {
          // 建表 + 索引：微信 Bot 自定义提醒专属表（拆离 KV）
          db.exec("CREATE TABLE IF NOT EXISTS wechat_bot_reminders (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', content TEXT NOT NULL DEFAULT '', time TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'daily', weekday INTEGER DEFAULT NULL, enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))); CREATE INDEX IF NOT EXISTS idx_wxbot_reminders_time ON wechat_bot_reminders(time);")
          // 一次性迁移旧 KV wechatBridgeReminders（JSON 数组）入表后删除该 KV
          const legacy = db.prepare("SELECT value FROM settings WHERE key = 'wechatBridgeReminders'").get()
          if (legacy && legacy.value != null) {
            const arr = parseJSON(legacy.value)
            if (Array.isArray(arr) && arr.length) {
              const insert = db.prepare("INSERT OR IGNORE INTO wechat_bot_reminders (id, name, content, time, type, weekday, enabled) VALUES (?, ?, ?, ?, ?, ?, ?)")
              for (const item of arr) {
                if (!item || !item.id) continue
                const weekday = item.weekday != null && item.weekday !== '' ? Number(item.weekday) : null
                const enabled = item.enabled === false ? 0 : 1
                insert.run(
                  String(item.id),
                  String(item.name || '提醒'),
                  String(item.content || ''),
                  String(item.time || '20:00'),
                  item.type === 'weekly' ? 'weekly' : 'daily',
                  Number.isFinite(weekday) ? weekday : null,
                  enabled,
                )
              }
            }
            db.prepare("DELETE FROM settings WHERE key = 'wechatBridgeReminders'").run()
          }
        },
      },
      {
        version: 14,
        name: 'add_wechat_bot_reminder_date_done',
        up: db => {
          // 一次性提醒需要 date（YYYY-MM-DD）与 done（触发后标记完成）两列
          try { db.exec("ALTER TABLE wechat_bot_reminders ADD COLUMN date TEXT DEFAULT NULL") } catch (e) {}
          try { db.exec("ALTER TABLE wechat_bot_reminders ADD COLUMN done INTEGER NOT NULL DEFAULT 0") } catch (e) {}
        },
      },
      {
        version: 15,
        name: 'create_wechat_bot_reminder_log',
        up: db => {
          // 提醒推送历史：每次到点推送（成功/失败/跳过）落一条，供前端"推送记录"查看
          db.exec("CREATE TABLE IF NOT EXISTS wechat_bot_reminder_log (id TEXT PRIMARY KEY, reminder_id TEXT, reminder_name TEXT NOT NULL DEFAULT '', content TEXT NOT NULL DEFAULT '', target_user_id TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', error TEXT, fired_at TEXT NOT NULL DEFAULT (datetime('now'))); CREATE INDEX IF NOT EXISTS idx_wxbot_reminder_log_fired_at ON wechat_bot_reminder_log(fired_at DESC);")
        },
      },
      {
        version: 16,
        name: 'create_learning_space',
        up: db => {
          createLearningSpaceTables(db)
          const columns = new Set(db.prepare('PRAGMA table_info(messages)').all().map(item => item.name))
          if (!columns.has('agent_id')) db.exec("ALTER TABLE messages ADD COLUMN agent_id TEXT DEFAULT ''")
        },
      },
      {
        version: 17,
        name: 'index_message_history_cursor',
        up: db => {
          // SQLite indexes include rowid as their final tie breaker, including
          // messages created in the same second. No history rewrite is needed.
          db.exec("CREATE INDEX IF NOT EXISTS idx_messages_history ON messages(conversation_id, COALESCE(created_at, ''))")
        },
      },
      {
        version: 18,
        name: 'learning_tutor_sessions',
        up: db => migrateLearningTutorSessions(db),
      },
      {
        version: 19,
        name: 'learning_review_modes_and_attachments',
        up: db => migrateLearningReviewModes(db),
      },
      {
        version: 20,
        name: 'learning_note_directory_links',
        up: db => migrateLearningNoteLinks(db),
      },
      {
        version: 21,
        name: 'learning_concept_identities',
        up: db => migrateLearningConceptIdentities(db),
      },
      {
        version: 22,
        name: 'learning_document_indexes',
        up: db => migrateLearningDocumentIndexes(db),
      },
    ]
  }

  _runVersionedMigrations() {
    this._ensureSchemaMigrationsTable()

    const migrations = [...this._getVersionedMigrations()].sort((a, b) => a.version - b.version)
    if (migrations.length === 0) return

    const appliedRows = this.db.prepare('SELECT version FROM schema_migrations').all()
    const appliedVersions = new Set(appliedRows.map(row => row.version))
    const insertApplied = this.db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)')

    for (const migration of migrations) {
      if (!Number.isInteger(migration.version) || migration.version < 1) {
        throw new Error(`[DB] Invalid migration version: ${migration.version}`)
      }
      if (!migration.name || typeof migration.up !== 'function') {
        throw new Error(`[DB] Invalid migration definition for version ${migration.version}`)
      }
      if (appliedVersions.has(migration.version)) continue

      const runMigration = this.db.transaction(() => {
        migration.up(this.db)
        insertApplied.run(migration.version, migration.name)
      })

      runMigration()
      appliedVersions.add(migration.version)
      console.log(`[DB] Migration ${migration.version} applied: ${migration.name}`)
    }
  }

}

