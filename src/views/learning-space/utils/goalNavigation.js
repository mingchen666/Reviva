export const goalStatuses = [
  { value: 'active', label: '进行中' },
  { value: 'paused', label: '已暂停' },
  { value: 'completed', label: '已完成' },
]

export function goalLocation(goalId, isDemo, name = 'LearningGoalDetail') {
  return { name, params: { goalId }, query: isDemo ? { example: '1' } : {} }
}
