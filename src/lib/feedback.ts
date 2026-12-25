export const MIN_FEEDBACK_MS = 300

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Keep async busy states on screen long enough to register before acknowledging.
export async function withFeedback<T>(work: () => Promise<T>): Promise<T> {
  const started = Date.now()
  try {
    return await work()
  } finally {
    if (!prefersReducedMotion()) {
      const remaining = MIN_FEEDBACK_MS - (Date.now() - started)
      if (remaining > 0) await new Promise<void>(resolve => setTimeout(resolve, remaining))
    }
  }
}
