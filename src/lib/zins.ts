import Decimal from 'decimal.js'
import { addDays, datum } from './format'

export type EventType = 'AUFSTOCKUNG' | 'RUECKZAHLUNG' | 'ZINSAENDERUNG' | 'ENDABRECHNUNG'

export interface LoanEvent {
  id: string
  date: string // ISO
  type: EventType
  amount?: string // AUFSTOCKUNG / RUECKZAHLUNG
  rate?: string // ZINSAENDERUNG, % p.a.
  note?: string
}

export interface Loan {
  id: string
  name: string
  shareToken?: string // set = read-only share link is active
  settings: { startDate: string; startCapital: string; rate: string }
  events: LoanEvent[]
}
/** What the engine needs from a loan. */
export type LoanData = Pick<Loan, 'settings' | 'events'>

export interface Day {
  date: string
  capital: Decimal
  pot: Decimal
  total: Decimal
  principal: Decimal // net paid in (repayments reduce it first, never below 0)
  daily: Decimal
  rate: Decimal
}

export type EntryKind = EventType | 'START' | 'GUTSCHRIFT' | 'ZINSAUSZAHLUNG'

export interface Entry {
  key: string
  date: string
  kind: EntryKind
  /** Effect on the lender's balance: + money in, − money paid out. Zero for rate changes. */
  amount: Decimal
  capitalAfter: Decimal
  dailyAfter: Decimal
  rate: Decimal
  event?: LoanEvent // set for user bookings (editable)
  capitalPart?: Decimal // ENDABRECHNUNG
  interestPart?: Decimal // ENDABRECHNUNG
  year?: number // GUTSCHRIFT
  warning?: string
}

const ZERO = new Decimal(0)
// 365 × (4/365) sums to 39.999…9 at finite precision; snap before rounding or comparing.
const snap = (d: Decimal) => d.toDP(12)
const daysInYear = (iso: string) => {
  const y = +iso.slice(0, 4)
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365
}
const dailyFor = (capital: Decimal, rate: Decimal, iso: string) =>
  capital.gt(0) ? capital.mul(rate).div(100).div(daysInYear(iso)) : ZERO

/**
 * Recomputes the whole history day by day from the start date up to `until` (inclusive).
 * Order within a day: 1.1. credit → rate changes → bookings (in entry order) → that day's interest.
 */
export function compute(state: LoanData, until: string): { days: Day[]; ledger: Entry[] } {
  const { startDate } = state.settings
  const byDate = new Map<string, LoanEvent[]>()
  for (const e of state.events) byDate.set(e.date, [...(byDate.get(e.date) ?? []), e])

  let capital = new Decimal(state.settings.startCapital)
  let principal = capital
  let rate = new Decimal(state.settings.rate)
  let pot = ZERO
  const days: Day[] = []
  const ledger: Entry[] = []

  for (let d = startDate; d <= until; d = addDays(d, 1)) {
    const push = (kind: EntryKind, amount: Decimal, extra: Partial<Entry> = {}) =>
      ledger.push({
        key: extra.event?.id ?? `${kind}-${d}-${ledger.length}`,
        date: d,
        kind,
        amount,
        capitalAfter: capital,
        dailyAfter: dailyFor(capital, rate, d),
        rate,
        ...extra,
      })

    if (d === startDate) push('START', capital)

    if (d !== startDate && d.endsWith('-01-01')) {
      const credit = snap(pot).toDP(2, Decimal.ROUND_DOWN)
      if (credit.gt(0)) {
        capital = capital.add(credit)
        pot = pot.sub(credit) // sub-cent remainder stays in the pot
        push('GUTSCHRIFT', credit, { year: +d.slice(0, 4) - 1 })
      }
    }

    const todays = byDate.get(d) ?? []
    for (const ev of todays.filter((e) => e.type === 'ZINSAENDERUNG')) {
      rate = new Decimal(ev.rate ?? 0)
      push('ZINSAENDERUNG', ZERO, { event: ev })
    }
    for (const ev of todays.filter((e) => e.type !== 'ZINSAENDERUNG')) {
      if (ev.type === 'AUFSTOCKUNG') {
        const a = new Decimal(ev.amount ?? 0)
        capital = capital.add(a)
        principal = principal.add(a)
        push('AUFSTOCKUNG', a, { event: ev })
      } else if (ev.type === 'RUECKZAHLUNG') {
        const a = new Decimal(ev.amount ?? 0)
        capital = capital.sub(a)
        principal = Decimal.max(0, principal.sub(a))
        const negative = snap(capital).lt(0)
        push('RUECKZAHLUNG', a.neg(), {
          event: ev,
          warning: negative ? 'Rückzahlung ist höher als das Kapital an diesem Tag.' : undefined,
        })
        if (snap(capital).isZero()) {
          // Fully repaid: the running pot is settled and paid out right away.
          const interest = snap(pot).toDP(2)
          capital = ZERO
          pot = ZERO
          if (interest.gt(0)) push('ZINSAUSZAHLUNG', interest.neg())
        }
      } else {
        const interest = snap(pot).toDP(2)
        const capitalPart = Decimal.max(0, capital)
        const payout = capitalPart.add(interest)
        capital = ZERO
        pot = ZERO
        principal = ZERO
        push('ENDABRECHNUNG', payout.neg(), {
          event: ev,
          capitalPart,
          interestPart: interest,
          warning: payout.lte(0) ? 'Zu diesem Datum ist nichts mehr offen.' : undefined,
        })
      }
    }

    const daily = dailyFor(capital, rate, d)
    pot = pot.add(daily)
    days.push({ date: d, capital, pot, total: capital.add(pot), principal: Decimal.min(principal, Decimal.max(0, capital.add(pot))), daily, rate })
  }

  return { days, ledger }
}

export const lastDate = (l: LoanData) => l.events.reduce((m, e) => (e.date > m ? e.date : m), l.settings.startDate)

/** What a change would break: the first booking that is impossible after it but was fine before. */
export function conflict(before: LoanData, after: LoanData): string | undefined {
  const broken = (l: LoanData) => compute(l, lastDate(l)).ledger.filter((e) => e.warning)
  const known = new Set(broken(before).map((e) => e.key))
  const e = broken(after).find((x) => !known.has(x.key))
  if (!e) return undefined
  return e.kind === 'ENDABRECHNUNG'
    ? `Für die Endabrechnung vom ${datum(e.date)} wäre dann nichts mehr offen.`
    : `Die Rückzahlung vom ${datum(e.date)} wäre dann höher als das Kapital an diesem Tag.`
}

/** Sample data: 1.000 €, 4 % p.a., start 01.01.2026. */
export const sampleLoan = (id: string): Loan => ({
  id,
  name: 'Beispiel',
  settings: { startDate: '2026-01-01', startCapital: '1000', rate: '4' },
  events: [],
})
