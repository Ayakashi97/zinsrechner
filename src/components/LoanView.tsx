import { useMemo, useRef, useState } from 'react'
import Decimal from 'decimal.js'
import { compute, lastDate, type Loan } from '../lib/zins'
import { addYears, datum, daysBetween, eur, eurSigned } from '../lib/format'
import { Chart } from './Chart'
import { Ledger, type LedgerActions } from './Ledger'
import { YearSheet } from './YearSheet'
import { Group, Icon, IconButton, Row } from './ui'

const ZERO = new Decimal(0)
const maxDate = (...d: string[]) => d.reduce((a, b) => (a > b ? a : b))

/** Day values at the given date, or undefined before the start. */
export function dayAt(loan: Loan, date: string) {
  const idx = daysBetween(loan.settings.startDate, date)
  return idx >= 0 ? compute(loan, date).days[idx] : undefined
}

interface Common {
  today: string
  stichtag: string
  setStichtag: (d: string) => void
  onInfo: () => void
}

export function LoanView({ loan, today, stichtag, setStichtag, onInfo, actions }: Common & { loan: Loan; actions?: LedgerActions }) {
  const [yearOpen, setYearOpen] = useState(false)
  const last = lastDate(loan)
  const until = maxDate(addYears(today, 10), addYears(stichtag, 1), last)
  const { days, ledger } = useMemo(() => compute(loan, until), [loan, until])
  const idx = daysBetween(loan.settings.startDate, stichtag)
  const day = idx >= 0 ? days[idx] : undefined
  const cutoff = maxDate(today, last, stichtag)
  const credits = useMemo(() => ledger.filter((e) => e.kind === 'GUTSCHRIFT').map((e) => ({ date: e.date, amount: e.amount.toNumber() })), [ledger])
  const nextJan1 = `${+stichtag.slice(0, 4) + 1}-01-01`
  const next = day && credits.find((c) => c.date === nextJan1)

  return (
    <>
      <Hero
        {...{ today, stichtag, setStichtag, onInfo }}
        total={day?.total ?? ZERO}
        capital={day?.capital ?? ZERO}
        pot={day?.pot ?? ZERO}
        daily={day?.daily ?? ZERO}
        caption={day ? 'Gesamtwert' : `Vor dem Start am ${datum(loan.settings.startDate)}`}
      />
      {next && day && <NextCredit date={next.date} amount={next.amount} pot={day.pot.toNumber()} daysLeft={daysBetween(stichtag, next.date)} />}
      <Chart days={days} credits={credits} today={today} stichtag={stichtag} startDate={loan.settings.startDate} />
      <div className="mt-10">
        <Ledger entries={ledger.filter((e) => e.date <= cutoff)} today={today} actions={actions} onYear={loan.settings.startDate <= today ? () => setYearOpen(true) : undefined} />
      </div>
      {yearOpen && <YearSheet loan={loan} today={today} onClose={() => setYearOpen(false)} />}
    </>
  )
}

export function Overview({ loans, today, stichtag, setStichtag, onInfo, onOpen }: Common & { loans: Loan[]; onOpen: (id: string) => void }) {
  const rows = useMemo(() => loans.map((l) => ({ loan: l, day: dayAt(l, stichtag) })), [loans, stichtag])
  const sum = (k: 'total' | 'capital' | 'pot' | 'daily') => rows.reduce((s, r) => s.add(r.day?.[k] ?? 0), ZERO)
  return (
    <>
      <Hero {...{ today, stichtag, setStichtag, onInfo }} total={sum('total')} capital={sum('capital')} pot={sum('pot')} daily={sum('daily')} caption={`Gesamtwert aller ${loans.length} Guthaben`} />
      <Group>
        {rows.map(({ loan, day }) => (
          <Row key={loan.id} className="py-0! pr-0!">
            <button type="button" onClick={() => onOpen(loan.id)} className="flex w-full items-center gap-3 py-3 pr-4 text-left active:bg-fill">
              <div className="flex-1">
                <div className="truncate font-medium">{loan.name}</div>
                <div className="num truncate text-sub text-ink2">
                  Kapital {eur(day?.capital ?? 0)}
                </div>
              </div>
              <div className="num font-semibold">{eur(day?.total ?? 0)}</div>
              <Icon name="chevron" className="size-4 shrink-0 text-ink2 opacity-60" />
            </button>
          </Row>
        ))}
      </Group>
    </>
  )
}

function Hero({
  today,
  stichtag,
  setStichtag,
  onInfo,
  total,
  capital,
  pot,
  daily,
  caption,
}: Common & { total: Decimal; capital: Decimal; pot: Decimal; daily: Decimal; caption: string }) {
  return (
    <section aria-label="Stand" className="pt-6 pb-6 sm:pt-10">
      <div className="flex items-center gap-1">
        <Stichtag value={stichtag} today={today} onChange={setStichtag} />
        <span className="flex-1" />
        <IconButton icon="info" label="Wie wird gerechnet?" onClick={onInfo} />
      </div>
      <p className="num mt-1 text-hero-sm leading-[1.05] font-semibold tracking-[-0.02em] sm:text-hero">{eur(total)}</p>
      <p className="mt-1 text-sub text-ink2">{caption}</p>
      <dl className="mt-6 grid max-w-xl grid-cols-3 gap-4">
        <Figure label="Kapital" value={eur(capital)} />
        <Figure label="Zinstopf" value={eur(pot)} />
        <Figure label="Tageszins" value={`${eurSigned(daily)}/Tag`} plus />
      </dl>
    </section>
  )
}

/** When the pot is credited next, how much, and how full it already is. */
function NextCredit({ date, amount, pot, daysLeft }: { date: string; amount: number; pot: number; daysLeft: number }) {
  const pct = Math.min(100, Math.max(0, (pot / amount) * 100))
  return (
    <section aria-label="Nächste Zinsgutschrift" className="mb-4 rounded-xl bg-surface px-4 py-3.5 sm:px-5">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <p className="text-foot text-ink2">Nächste Zinsgutschrift</p>
          <p className="num font-semibold">{datum(date)}</p>
        </div>
        <p className="num text-right text-body font-semibold text-plus">
          <span className="sr-only">voraussichtlich </span>≈ {eurSigned(amount)}
        </p>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-fill" role="progressbar" aria-label="Zinstopf" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-plus" style={{ width: `${pct}%` }} />
      </div>
      <p className="num mt-2 text-foot text-ink2">
        Im Zinstopf {eur(pot)} · {daysLeft === 1 ? 'morgen' : `noch ${daysLeft} Tage`}
      </p>
    </section>
  )
}

function Figure({ label, value, plus }: { label: string; value: string; plus?: boolean }) {
  return (
    <div>
      <dd className={`num text-body font-semibold ${plus ? 'text-plus' : ''}`}>{value}</dd>
      <dt className="mt-0.5 text-foot text-ink2">{label}</dt>
    </div>
  )
}

function Stichtag({ value, today, onChange }: { value: string; today: string; onChange: (d: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div className="flex items-center gap-1 text-sub text-ink2">
      <span className="mr-1">Stand am</span>
      <span className="relative">
        <button
          type="button"
          aria-label={`Stichtag: ${value === today ? 'heute' : datum(value)}. Ändern`}
          onClick={() => {
            try {
              ref.current?.showPicker()
            } catch {
              ref.current?.focus()
            }
          }}
          className="flex min-h-8 items-center gap-1 rounded-full bg-fill px-3 font-medium text-ink"
        >
          {value === today ? 'Heute' : datum(value)}
          <Icon name="down" className="size-3.5 text-ink2" />
        </button>
        <input
          ref={ref}
          type="date"
          aria-hidden
          tabIndex={-1}
          value={value}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          className="pointer-events-none absolute inset-0 opacity-0"
        />
      </span>
      {value !== today && <IconButton icon="back" label="Zurück zu heute" onClick={() => onChange(today)} />}
    </div>
  )
}
