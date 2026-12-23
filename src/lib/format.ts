import Decimal from 'decimal.js'

Decimal.set({ precision: 40 })

const eurFmt = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })
const numFmt = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const eur = (d: Decimal.Value) => eurFmt.format(new Decimal(d).toDP(2).toNumber())
export const eurSigned = (d: Decimal.Value) => {
  const x = new Decimal(d).toDP(2)
  return (x.gt(0) ? '+' : x.lt(0) ? '−' : '') + eurFmt.format(x.abs().toNumber())
}
export const num2 = (d: Decimal.Value) => numFmt.format(new Decimal(d).toDP(2).toNumber())
const rateFmt = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 10 })
/** Interest rates are never rounded for display: 3.125 → "3,125". */
export const rateStr = (d: Decimal.Value) => rateFmt.format(new Decimal(d).toNumber())
export const pct = (d: Decimal.Value) => rateStr(d) + ' %'

/** ISO YYYY-MM-DD → TT.MM.JJJJ */
export const datum = (iso: string) => iso.split('-').reverse().join('.')

const pad = (n: number) => String(n).padStart(2, '0')

/** Local calendar date (not UTC, which would be wrong late in the evening). */
export const heute = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Date arithmetic on ISO strings via UTC, so DST never swallows a day.
const toUTC = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))
const fromUTC = (ms: number) => {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}
export const addDays = (iso: string, n: number) => fromUTC(toUTC(iso) + n * 86400000)
export const addYears = (iso: string, n: number) => `${+iso.slice(0, 4) + n}${iso.slice(4)}`.replace(/-02-29$/, '-02-28')
export const daysBetween = (a: string, b: string) => Math.round((toUTC(b) - toUTC(a)) / 86400000)
export const isISODate = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromUTC(toUTC(s)) === s

/**
 * German money input: "1.000,50", "1000,5", "1000.50" → "1000.5".
 * Comma = decimal sign, dots = thousands; a single dot followed by 1–2 digits counts as decimal.
 * Returns null for anything that is not a positive amount in whole cents.
 */
export function parseBetrag(input: string, allowZero = false): string | null {
  let s = input.replace(/[\s€%]/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (!/^\d+\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  const d = new Decimal(s)
  return d.gt(0) || (allowZero && d.isZero()) ? d.toFixed() : null
}

/** Interest rate input: comma and dot both mean decimal sign ("3,125", "3.125" → "3.125"). Null if invalid. */
export function parseRate(input: string): string | null {
  const s = input.replace(/[\s%]/g, '').replace(',', '.')
  return /^\d{1,3}(\.\d{1,10})?$/.test(s) ? new Decimal(s).toFixed() : null
}
