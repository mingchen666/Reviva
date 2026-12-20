export function quizOptions(question) {
  return question.options || ['true', 'false']
}

export function quizAnswerValue(question, option, index) {
  if (question.type === 'bool') return String(option).toLowerCase()
  const letter = String(option).trim().match(/^([A-Za-z])[.、]/)?.[1]
  return (letter || String.fromCharCode(65 + index)).toUpperCase()
}

export function isQuizAnswer(value, expected) {
  return String(value ?? '').toLowerCase() === String(expected).toLowerCase()
}

export function quizOptionLabel(question, option) {
  if (question.type !== 'bool') return String(option)
  return String(option).toLowerCase() === 'true' ? '正确' : '错误'
}

export function quizAnswerLabel(question, value) {
  const options = quizOptions(question)
  const index = options.findIndex((option, i) => isQuizAnswer(value, quizAnswerValue(question, option, i)))
  return index >= 0 ? quizOptionLabel(question, options[index]) : String(value ?? '') || '未作答'
}
