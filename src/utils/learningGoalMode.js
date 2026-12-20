// A goal's purpose belongs to its creation context and existing learning data.
export function assertLearningModeUnchanged(goal, patch = {}) {
  const current = goal.learning_mode || 'learning'
  for (const key of ['learning_mode', 'learningMode']) {
    if (patch[key] === undefined) continue
    if (!['learning', 'review'].includes(patch[key])) throw new Error('学习用途无效')
    if (patch[key] !== current) throw new Error('目标用途在创建后不可更改。如需切换，请新建学习或复习目标。')
  }
}
