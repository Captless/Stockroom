import { afterEach, describe, expect, it, vi } from 'vitest'
import { MIN_FEEDBACK_MS, PRESS_MS, prefersReducedMotion, press, pressEvent, withFeedback } from './feedback'

const originalMatchMedia = window.matchMedia

function mockReducedMotion(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({ matches, media: query }) as MediaQueryList,
  })
}

afterEach(() => {
  vi.useRealTimers()
  if (originalMatchMedia) {
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: originalMatchMedia })
  } else {
    delete (window as { matchMedia?: unknown }).matchMedia
  }
})

describe('withFeedback', () => {
  it('holds a fast action for the minimum busy time', async () => {
    vi.useFakeTimers()
    mockReducedMotion(false)
    let settled = false
    const pending = withFeedback(async () => 'done').then(value => { settled = true; return value })

    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(MIN_FEEDBACK_MS - 1)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await expect(pending).resolves.toBe('done')
  })

  it('does not add time to work that already took longer', async () => {
    vi.useFakeTimers()
    mockReducedMotion(false)
    let settled = false
    const pending = withFeedback(() => new Promise(resolve => setTimeout(() => { settled = true; resolve('slow') }, MIN_FEEDBACK_MS + 100)))

    await vi.advanceTimersByTimeAsync(MIN_FEEDBACK_MS + 100)
    await expect(pending).resolves.toBe('slow')
    expect(settled).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('skips the floor when reduced motion is requested', async () => {
    vi.useFakeTimers()
    mockReducedMotion(true)
    expect(prefersReducedMotion()).toBe(true)

    await expect(withFeedback(async () => 'instant')).resolves.toBe('instant')
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('press', () => {
  it('holds the press state before running the action', () => {
    vi.useFakeTimers()
    mockReducedMotion(false)
    const work = vi.fn()
    const target = document.createElement('button')
    press(work, target)
    expect(work).not.toHaveBeenCalled()
    expect(target.classList.contains('is-pressing')).toBe(true)
    vi.advanceTimersByTime(PRESS_MS)
    expect(work).toHaveBeenCalledTimes(1)
    expect(target.classList.contains('is-pressing')).toBe(false)
  })

  it('runs immediately when reduced motion is requested', () => {
    vi.useFakeTimers()
    mockReducedMotion(true)
    const work = vi.fn()
    press(work)
    expect(work).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps keyboard activation immediate', () => {
    vi.useFakeTimers()
    mockReducedMotion(false)
    const work = vi.fn()
    pressEvent({ detail: 0, currentTarget: document.createElement('button') }, work)
    expect(work).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })
})
