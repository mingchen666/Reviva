export const MAX_TUTOR_MESSAGE_LENGTH = 200000

export function tutorMessageLimitError(value) {
  const length = String(value ?? '').length
  if (length <= MAX_TUTOR_MESSAGE_LENGTH) return ''
  return '消息不能超过 ' + MAX_TUTOR_MESSAGE_LENGTH + ' 个字符，当前为 ' + length + ' 个字符。请缩短后再发送。'
}
