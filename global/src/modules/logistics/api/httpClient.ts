export async function fetchJson<T>(url: string, fallback: T, timeoutMs = 8000): Promise<T> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    if (!response.ok) return cloneFallback(fallback)
    return await response.json()
  } catch {
    return cloneFallback(fallback)
  }
}

export async function requestJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`)
  }
  return response.json()
}

function cloneFallback<T>(fallback: T): T {
  if (fallback && typeof fallback === 'object') {
    return JSON.parse(JSON.stringify(fallback))
  }
  return fallback
}
