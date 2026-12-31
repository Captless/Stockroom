export const MIN_FEEDBACK_MS = 300
export const PRESS_MS = 150

export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Short acknowledgement before instant UI state changes so taps feel deliberate.
// Keyboard activation (detail 0) stays immediate for assistive tech.
export function press(work: () => void, target?: HTMLElement | null, immediate = false): void {
  if (immediate || prefersReducedMotion()) { work(); return }
  if (target) target.classList.add('is-pressing')
  setTimeout(() => {
    if (target) target.classList.remove('is-pressing')
    work()
  }, PRESS_MS)
}

export function pressEvent(e: { detail: number; currentTarget: HTMLElement }, work: () => void): void {
  press(work, e.currentTarget, e.detail === 0)
}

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
