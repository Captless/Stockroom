const currency = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })
const date = new Intl.DateTimeFormat('en-US', { month: '2-digit', day: '2-digit', year: '2-digit' })
const dateTime = new Intl.DateTimeFormat('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', hour: 'numeric', minute: '2-digit', hour12: true })
const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
const month = new Intl.DateTimeFormat('en-PH', { year: 'numeric', month: 'long' })

export const formatMoney = (centavos: number) => currency.format(centavos / 100)
export const formatSignedMoney = (centavos: number) => `${centavos < 0 ? '-' : '+'}${formatMoney(Math.abs(centavos))}`
export const formatDate = (ts: number) => date.format(ts)
export const formatTime = (ts: number) => time.format(ts)
export const formatDateTime = (ts: number) => dateTime.format(ts)
export const formatMonth = (ts: number) => month.format(ts)

export function parseMoney(input: string): number | null {
  const cleaned = input.replace(/[^\d.]/g, '')
  if (!cleaned || !/^\d*\.?\d{0,2}$/.test(cleaned)) return null
  const value = Number(cleaned)
  if (!Number.isFinite(value) || value < 0) return null
  return Math.round(value * 100)
}

export const inputDate = (ts: number) => new Date(ts).toISOString().slice(0, 10)
export const fromInputDate = (value: string) => new Date(`${value}T12:00:00`).getTime()
