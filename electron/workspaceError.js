export function workspaceError(errorCode, message, errorParams) {
  return Object.assign(new Error(message), { errorCode, errorParams })
}

export function workspaceFailure(error) {
  return {
    error: error.message,
    ...(error.errorCode && { errorCode: error.errorCode }),
    ...(error.errorParams && { errorParams: error.errorParams }),
  }
}
