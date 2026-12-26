import { describe, expect, it } from 'vitest'
import { formatDate, formatDateTime, formatTime } from './money'

describe('date formatters', () => {
  const ts = new Date(2026, 11, 24, 17, 30).getTime()

  it('formats dates as MM/DD/YY', () => {
    expect(formatDate(ts)).toBe('12/24/26')
  })

  it('formats timestamps as MM/DD/YY, h:mm AM/PM', () => {
    expect(formatDateTime(ts)).toBe('12/24/26, 5:30 PM')
  })

  it('formats times as h:mm AM/PM', () => {
    expect(formatTime(ts)).toBe('5:30 PM')
  })
})
