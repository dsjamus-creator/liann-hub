// Bound both the connection and response body. Aborting alone is not enough when
// a transport never settles, so the deadline also rejects the waiting caller.
export class RequestTimeoutError extends Error {}

export async function withDeadline(run, timeoutMs) {
  if (!timeoutMs) return run(undefined)
  const controller = new AbortController()
  let timer
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new RequestTimeoutError('Request timed out'))
      controller.abort()
    }, timeoutMs)
  })
  try { return await Promise.race([Promise.resolve().then(() => run(controller.signal)), deadline]) }
  finally { clearTimeout(timer) }
}
