import crypto from 'node:crypto'

export function createLearningSpaceTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS learning_goals (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      prior_knowledge TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','completed')),
      learning_mode TEXT NOT NULL DEFAULT 'learning' CHECK (learning_mode IN ('learning','review')),
      web_search_policy TEXT NOT NULL DEFAULT 'on_demand' CHECK (web_search_policy IN ('sources_only','on_demand')),
      default_agent_id TEXT DEFAULT '',
      teaching_mode TEXT NOT NULL DEFAULT 'balanced' CHECK (teaching_mode IN ('balanced','socratic','feynman')),
      conversation_id TEXT DEFAULT '',
      sources_json TEXT DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      completed_at TEXT DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_learning_goals_status ON learning_goals(status, updated_at DESC);
    CREATE TABLE IF NOT EXISTS learning_nodes (
      id TEXT PRIMARY KEY,
      goal_id TEXT NOT NULL,
      concept_id TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      summary TEXT DEFAULT '',
      lecture TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','in_progress','completed')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_branch INTEGER NOT NULL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (goal_id) REFERENCES learning_goals(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_learning_nodes_goal ON learning_nodes(goal_id, sort_order, created_at);
    CREATE TABLE IF NOT EXISTS learning_edges (
      goal_id TEXT NOT NULL,
      from_node_id TEXT NOT NULL,
      to_node_id TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (goal_id, from_node_id, to_node_id),
      FOREIGN KEY (goal_id) REFERENCES learning_goals(id) ON DELETE CASCADE,
      FOREIGN KEY (from_node_id) REFERENCES learning_nodes(id) ON DELETE CASCADE,
      FOREIGN KEY (to_node_id) REFERENCES learning_nodes(id) ON DELETE CASCADE,
      CHECK (from_node_id <> to_node_id)
    );
    CREATE INDEX IF NOT EXISTS idx_learning_edges_goal ON learning_edges(goal_id);
    CREATE TABLE IF NOT EXISTS learning_node_notes (
      id TEXT PRIMARY KEY,
      node_id TEXT NOT NULL,
      note_id TEXT NOT NULL DEFAULT '',
      title TEXT DEFAULT '',
      content TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (node_id) REFERENCES learning_nodes(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_learning_node_notes_node ON learning_node_notes(node_id, updated_at DESC);
    CREATE TABLE IF NOT EXISTS learning_quizzes (
      id TEXT PRIMARY KEY,
      goal_id TEXT NOT NULL,
      node_id TEXT NOT NULL,
      questions_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (goal_id) REFERENCES learning_goals(id) ON DELETE CASCADE,
      FOREIGN KEY (node_id) REFERENCES learning_nodes(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS learning_quiz_attempts (
      id TEXT PRIMARY KEY,
      quiz_id TEXT NOT NULL,
      goal_id TEXT NOT NULL,
      node_id TEXT NOT NULL,
      answers_json TEXT NOT NULL DEFAULT '{}',
      score REAL NOT NULL DEFAULT 0,
      total INTEGER NOT NULL DEFAULT 0,
      feedback TEXT DEFAULT '',
      conversation_id TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (quiz_id) REFERENCES learning_quizzes(id) ON DELETE CASCADE,
      FOREIGN KEY (goal_id) REFERENCES learning_goals(id) ON DELETE CASCADE,
      FOREIGN KEY (node_id) REFERENCES learning_nodes(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_learning_attempts_node ON learning_quiz_attempts(node_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS learning_evidence (
      id TEXT PRIMARY KEY,
      goal_id TEXT NOT NULL,
      node_id TEXT,
      kind TEXT NOT NULL,
      source TEXT DEFAULT '',
      detail_json TEXT DEFAULT '{}',
      conversation_id TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (goal_id) REFERENCES learning_goals(id) ON DELETE CASCADE,
      FOREIGN KEY (node_id) REFERENCES learning_nodes(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_learning_evidence_goal ON learning_evidence(goal_id, created_at DESC);
  `)
  createLearningTutorSessionTables(db)
  createLearningReviewTables(db)
  createLearningAttachmentTables(db)
  createLearningConceptTables(db)
  createLearningDocumentTables(db)
}

export function createLearningDocumentTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS learning_documents (
      id TEXT PRIMARY KEY,
      created_goal_id TEXT NOT NULL DEFAULT '',
      created_node_id TEXT NOT NULL DEFAULT '',
      relative_path TEXT NOT NULL UNIQUE,
      format TEXT NOT NULL DEFAULT 'markdown' CHECK (format IN ('markdown')),
      content_hash TEXT NOT NULL DEFAULT '',
      revision_count INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','missing')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_learning_documents_status ON learning_documents(status, updated_at DESC);
    CREATE TABLE IF NOT EXISTS learning_document_uses (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL,
      goal_id TEXT NOT NULL,
      node_id TEXT NOT NULL,
      use_type TEXT NOT NULL DEFAULT 'primary_lecture' CHECK (use_type IN ('primary_lecture','supplement')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (goal_id, node_id, use_type),
      FOREIGN KEY (document_id) REFERENCES learning_documents(id) ON DELETE CASCADE,
      FOREIGN KEY (goal_id) REFERENCES learning_goals(id) ON DELETE CASCADE,
      FOREIGN KEY (node_id) REFERENCES learning_nodes(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_learning_document_uses_document ON learning_document_uses(document_id, goal_id);
    CREATE INDEX IF NOT EXISTS idx_learning_document_uses_node ON learning_document_uses(goal_id, node_id);
  `)
}

export function createLearningConceptTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS learning_concepts (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      domain TEXT NOT NULL DEFAULT '',
      aliases_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_learning_concepts_title ON learning_concepts(title COLLATE NOCASE);
    CREATE TABLE IF NOT EXISTS learning_concept_sources (
      id TEXT PRIMARY KEY,
      concept_id TEXT NOT NULL,
      source_type TEXT NOT NULL,
      goal_id TEXT NOT NULL DEFAULT '',
      node_id TEXT NOT NULL DEFAULT '',
      document_id TEXT NOT NULL DEFAULT '',
      source_ref_json TEXT NOT NULL DEFAULT '{}',
      anchor_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (concept_id) REFERENCES learning_concepts(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_learning_concept_sources_concept ON learning_concept_sources(concept_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_learning_concept_sources_node ON learning_concept_sources(goal_id, node_id, created_at DESC);
  `)
}

export function migrateLearningConceptIdentities(db) {
  const columns = new Set(db.prepare('PRAGMA table_info(learning_nodes)').all().map(item => item.name))
  if (!columns.has('concept_id')) db.exec("ALTER TABLE learning_nodes ADD COLUMN concept_id TEXT NOT NULL DEFAULT ''")
  createLearningConceptTables(db)
  db.exec('CREATE INDEX IF NOT EXISTS idx_learning_nodes_concept ON learning_nodes(concept_id, goal_id)')
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS uq_learning_nodes_goal_concept ON learning_nodes(goal_id, concept_id) WHERE concept_id <> \'\'')

  const rows = db.prepare(`SELECT id, goal_id, title, summary, created_at FROM learning_nodes WHERE concept_id = '' OR concept_id IS NULL ORDER BY goal_id, created_at, id`).all()
  const insertConcept = db.prepare(`INSERT OR IGNORE INTO learning_concepts (id,title,summary,created_at,updated_at) VALUES (?,?,?,?,?)`)
  const attachConcept = db.prepare('UPDATE learning_nodes SET concept_id = ? WHERE id = ? AND (concept_id = \'\' OR concept_id IS NULL)')
  const insertSource = db.prepare(`INSERT OR IGNORE INTO learning_concept_sources
    (id,concept_id,source_type,goal_id,node_id,source_ref_json,anchor_json,created_at)
    VALUES (?,?,?,?,?,?,?,?)`)
  const migrateRow = db.transaction(row => {
    const conceptId = `concept_${crypto.randomUUID()}`
    insertConcept.run(conceptId, String(row.title || '未命名概念'), String(row.summary || ''), row.created_at || new Date().toISOString(), row.created_at || new Date().toISOString())
    attachConcept.run(conceptId, row.id)
    insertSource.run(`source_legacy_${row.id}`, conceptId, 'legacy', row.goal_id, row.id, JSON.stringify({ kind: 'legacy_node', nodeId: row.id }), '{}', row.created_at || new Date().toISOString())
  })
  for (const row of rows) migrateRow(row)
}

export function migrateLearningDocumentIndexes(db) {
  createLearningDocumentTables(db)
}

export function migrateLearningNoteLinks(db) {
  const columns = new Set(db.prepare('PRAGMA table_info(learning_node_notes)').all().map(item => item.name))
  if (!columns.has('note_id')) db.exec("ALTER TABLE learning_node_notes ADD COLUMN note_id TEXT NOT NULL DEFAULT ''")
}

export function createLearningReviewTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS learning_review_items (
      id TEXT PRIMARY KEY,
      goal_id TEXT NOT NULL,
      node_id TEXT NOT NULL,
      quiz_id TEXT NOT NULL,
      question_index INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','cleared')),
      uncertain INTEGER NOT NULL DEFAULT 0 CHECK (uncertain IN (0,1)),
      last_attempt_id TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (quiz_id, question_index),
      FOREIGN KEY (goal_id) REFERENCES learning_goals(id) ON DELETE CASCADE,
      FOREIGN KEY (node_id) REFERENCES learning_nodes(id) ON DELETE CASCADE,
      FOREIGN KEY (quiz_id) REFERENCES learning_quizzes(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_learning_review_goal_status ON learning_review_items(goal_id, status, updated_at DESC);
    CREATE TABLE IF NOT EXISTS learning_review_lists (
      id TEXT PRIMARY KEY,
      goal_id TEXT NOT NULL,
      scope_text TEXT NOT NULL DEFAULT '',
      items_json TEXT NOT NULL DEFAULT '[]',
      confirmed_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (goal_id) REFERENCES learning_goals(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_learning_review_lists_goal ON learning_review_lists(goal_id, confirmed_at DESC);
  `)
}

export function createLearningAttachmentTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS learning_attachments (
      id TEXT PRIMARY KEY,
      goal_id TEXT NOT NULL,
      conversation_id TEXT NOT NULL,
      message_id TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '图片',
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (goal_id) REFERENCES learning_goals(id) ON DELETE CASCADE,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_learning_attachments_message ON learning_attachments(message_id);
  `)
}

export function migrateLearningReviewModes(db) {
  const columns = new Set(db.prepare('PRAGMA table_info(learning_goals)').all().map(item => item.name))
  if (!columns.has('learning_mode')) db.exec("ALTER TABLE learning_goals ADD COLUMN learning_mode TEXT NOT NULL DEFAULT 'learning' CHECK (learning_mode IN ('learning','review'))")
  if (!columns.has('web_search_policy')) db.exec("ALTER TABLE learning_goals ADD COLUMN web_search_policy TEXT NOT NULL DEFAULT 'on_demand' CHECK (web_search_policy IN ('sources_only','on_demand'))")
  createLearningReviewTables(db)
  createLearningAttachmentTables(db)
}

export function createLearningTutorSessionTables(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS learning_tutor_sessions (
    conversation_id TEXT PRIMARY KEY,
    goal_id TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '新对话',
    archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (goal_id) REFERENCES learning_goals(id) ON DELETE CASCADE,
    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_learning_tutor_sessions_goal ON learning_tutor_sessions(goal_id, archived, updated_at DESC);`)
}

export function migrateLearningTutorSessions(db) {
  createLearningTutorSessionTables(db)
  db.exec(`INSERT OR IGNORE INTO learning_tutor_sessions (conversation_id, goal_id, title, created_at, updated_at)
    SELECT g.conversation_id, g.id, COALESCE(NULLIF(c.title,''), '原有对话'), COALESCE(g.created_at, datetime('now')), COALESCE(g.updated_at, datetime('now'))
    FROM learning_goals g JOIN conversations c ON c.id = g.conversation_id
    WHERE g.conversation_id != '';`)
}
