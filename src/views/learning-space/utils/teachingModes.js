export const teachingModes = [
  { value: 'balanced', label: '均衡引导', description: '先讲清概念，再用简短提问检查理解。' },
  { value: 'socratic', label: '苏格拉底引导', description: '通过问题和线索逐步推理，卡住时及时补讲。' },
  { value: 'feynman', label: '费曼复述', description: '用自己的话讲一遍，让导师帮你发现理解缺口。' },
]

export function teachingModeLabel(value) {
  return teachingModes.find(mode => mode.value === value)?.label || '均衡引导'
}
