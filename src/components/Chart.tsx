import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Day } from '../lib/zins'
import { addDays, addYears, datum, eur, eurSigned } from '../lib/format'
import { Segmented } from './ui'

type Range = '1' | '3' | '5' | '10' | 'max'
const RANGES: { value: Range; label: string }[] = [
  { value: '1', label: '1 J' },
  { value: '3', label: '3 J' },
  { value: '5', label: '5 J' },
  { value: '10', label: '10 J' },
  { value: 'max', label: 'Max' },
]

const ts = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))
const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'short', timeZone: 'UTC' })
const axisEur = (v: number) => `${v.toLocaleString('de-DE', { maximumFractionDigits: 0 })} €`
/** 0 plus three evenly spaced round values (1/2/2.5/5 × 10^n) covering max. */
const yTicks = (max: number) => {
  const raw = max / 3 || 1
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((m) => m >= raw)!
  return [0, step, 2 * step, 3 * step]
}

interface Point {
  t: number
  date: string
  eingezahlt: number
  gutgeschrieben: number // interest already added to the capital
  topf: number // interest still waiting in the pot
  total: number
  credit?: number // interest credited on this day (1.1.)
}

export interface Credit {
  date: string
  amount: number
}

export function Chart({ days, credits, today, stichtag, startDate }: { days: Day[]; credits: Credit[]; today: string; stichtag: string; startDate: string }) {
  const [range, setRange] = useState<Range>('3')
  const [width, setWidth] = useState(600)
  // Max: everything since the start up to today, but at least one month so a fresh balance still draws.
  const minEnd = addDays(startDate, 30)
  const end = range === 'max' ? (today > minEnd ? today : minEnd) : addYears(today, +range)

  const data = useMemo(() => {
    const keep = new Set([today, stichtag, end])
    const pts: Point[] = []
    const creditOn = new Map(credits.map((c) => [c.date, c.amount]))
    const point = (d: Day): Point => {
      const total = d.total.toNumber()
      const eingezahlt = d.principal.toNumber()
      const gutgeschrieben = Math.max(0, d.capital.toNumber() - eingezahlt)
      return { t: ts(d.date), date: d.date, eingezahlt, gutgeschrieben, topf: Math.max(0, total - eingezahlt - gutgeschrieben), total, credit: creditOn.get(d.date) }
    }
    days.forEach((d, i) => {
      if (d.date > end) return
      const prev = days[i - 1]
      // Around a booking keep the day before too, so the step is drawn sharp instead of as a ramp.
      if (prev && !prev.capital.eq(d.capital)) {
        if (pts.at(-1)?.date !== prev.date) pts.push(point(prev))
        pts.push(point(d))
      } else if (d.date === startDate || d.date.endsWith('-01') || keep.has(d.date)) pts.push(point(d))
    })
    return pts
  }, [days, credits, today, stichtag, end, startDate])

  if (data.length < 2) return null
  const t0 = data[0].t
  const t1 = data.at(-1)!.t
  // Projection (right of today) is drawn paler via a gradient split at today's position.
  const split = Math.min(1, Math.max(0, (ts(today) - t0) / (t1 - t0 || 1)))
  const yearsSpan = (t1 - t0) / (365 * 86400000)
  // Ticks on 1 Jan (long spans) or the 1st of every month/quarter (short spans).
  const monthStep = yearsSpan > 2 ? 12 : yearsSpan > 1 ? 3 : 1
  const xTicks = data.filter((p) => p.date.endsWith('-01') && (+p.date.slice(5, 7) - 1) % monthStep === 0).map((p) => p.t)
  const tickFmt = (t: number) => {
    const d = new Date(t)
    return monthStep === 12 ? String(d.getUTCFullYear()) : d.getUTCMonth() === 0 ? String(d.getUTCFullYear()) : monthFmt.format(d).replace('.', '')
  }
  const yt = yTicks(Math.max(...data.map((p) => p.total)))
  const at = data.find((p) => p.date === stichtag) ?? data.at(-1)!
  const shownCredits = data.filter((p) => p.credit)
  const yWidth = Math.max(56, axisEur(yt[3]).length * 8 + 8)
  // Amount labels only where they fit (≥ 76 px apart), the next upcoming credit first; dots mark the rest.
  const xOf = (t: number) => ((t - t0) / (t1 - t0 || 1)) * (width - yWidth)
  const next = shownCredits.find((p) => p.date > today)
  const labelledX: number[] = []
  const labelled = new Set<number>()
  for (const p of next ? [next, ...shownCredits.filter((c) => c !== next)] : shownCredits) {
    const x = xOf(p.t)
    if (x >= 30 && labelledX.every((lx) => Math.abs(lx - x) >= 76)) {
      labelled.add(p.t)
      labelledX.push(x)
    }
  }

  return (
    <section aria-label="Verlauf und Projektion" className="rounded-xl bg-surface px-4 pt-4 pb-3 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <dl className="flex gap-5 text-foot">
          <Key color="var(--c-accent)" label="Eingezahlt" value={eur(at.eingezahlt)} />
          <Key color="var(--c-plus)" label="Gutgeschrieben" value={eur(at.gutgeschrieben)} />
          <Key color="var(--c-plus)" faint label="Zinstopf" value={eur(at.topf)} />
        </dl>
        <div className="w-full sm:w-80">
          <Segmented label="Zeitraum" options={RANGES} value={range} onChange={setRange} />
        </div>
      </div>

      <div className="mt-4 -mr-1 h-[260px]" role="img" aria-label={`Diagramm: Gesamtwert von ${eur(data[0].total)} am ${datum(data[0].date)} bis ${eur(data.at(-1)!.total)} am ${datum(data.at(-1)!.date)}`}>
        <ResponsiveContainer width="100%" height="100%" onResize={(w) => setWidth(w)}>
          <AreaChart data={data} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
            <defs>
              {(
                [
                  ['accent', 'accent', 0.18],
                  ['plus', 'plus', 0.34],
                  ['pot', 'plus', 0.14],
                ] as const
              ).map(([id, c, o]) => (
                <linearGradient key={id} id={`fill-${id}`} x1="0" x2="1" y1="0" y2="0">
                  <stop offset={split} stopColor={`var(--c-${c})`} stopOpacity={o} />
                  <stop offset={split} stopColor={`var(--c-${c})`} stopOpacity={o / 2} />
                </linearGradient>
              ))}
              {(['accent', 'plus'] as const).map((c) => (
                <linearGradient key={c} id={`line-${c}`} x1="0" x2="1" y1="0" y2="0">
                  <stop offset={split} stopColor={`var(--c-${c})`} stopOpacity={1} />
                  <stop offset={split} stopColor={`var(--c-${c})`} stopOpacity={0.5} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} stroke="var(--c-sep)" />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={[t0, t1]}
              ticks={xTicks}
              tickFormatter={tickFmt}
              tick={{ fill: 'var(--c-ink2)', fontSize: 13 }}
              axisLine={false}
              tickLine={false}
              minTickGap={28}
              tickMargin={8}
            />
            <YAxis
              orientation="right"
              tickFormatter={axisEur}
              tick={{ fill: 'var(--c-ink2)', fontSize: 13 }}
              axisLine={false}
              tickLine={false}
              ticks={yt}
              width={yWidth}
              domain={[0, yt[3]]}
            />
            <Tooltip content={<Tip />} cursor={{ stroke: 'var(--c-ink2)', strokeWidth: 1 }} isAnimationActive={false} />
            <Area type="linear" dataKey="eingezahlt" stackId="1" stroke="url(#line-accent)" strokeWidth={2} fill="url(#fill-accent)" isAnimationActive={false} />
            <Area type="linear" dataKey="gutgeschrieben" stackId="1" stroke="none" fill="url(#fill-plus)" isAnimationActive={false} />
            <Area type="linear" dataKey="topf" stackId="1" stroke="url(#line-plus)" strokeWidth={2} fill="url(#fill-pot)" isAnimationActive={false} />
            {shownCredits.map((p) => (
              <ReferenceLine key={`l${p.t}`} x={p.t} stroke="var(--c-plus)" strokeOpacity={0.45} strokeDasharray="2 3" />
            ))}
            {shownCredits.map((p) => (
              <ReferenceDot
                key={`d${p.t}`}
                x={p.t}
                y={p.total}
                r={4.5}
                fill="var(--c-plus)"
                stroke="var(--c-surface)"
                strokeWidth={2}
                label={labelled.has(p.t) ? { value: eurSigned(p.credit!), position: 'top', fill: 'var(--c-plus)', fontSize: 13, fontWeight: 600, offset: 10 } : undefined}
              />
            ))}
            {ts(today) > t0 && ts(today) < t1 && (
              <ReferenceLine x={ts(today)} stroke="var(--c-ink2)" strokeDasharray="3 3" label={{ value: 'Heute', position: 'insideTopLeft', fill: 'var(--c-ink2)', fontSize: 13 }} />
            )}
            {stichtag !== today && ts(stichtag) >= t0 && ts(stichtag) <= t1 && <ReferenceLine x={ts(stichtag)} stroke="var(--c-accent)" strokeWidth={1.5} />}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}

function Key({ color, label, value, faint }: { color: string; label: string; value: string; faint?: boolean }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-ink2">
        <span aria-hidden className={`h-0.5 w-3 rounded-full ${faint ? 'opacity-40' : ''}`} style={{ background: color }} />
        {label}
      </dt>
      <dd className="num mt-0.5 text-sub font-semibold text-ink">{value}</dd>
    </div>
  )
}

function Tip({ active, payload }: { active?: boolean; payload?: { payload: Point }[] }) {
  const p = active && payload?.[0]?.payload
  if (!p) return null
  return (
    <div className="num rounded-[10px] bg-surface px-3 py-2 text-foot shadow-[0_4px_16px_rgba(0,0,0,0.14)]">
      <div className="text-ink2">{datum(p.date)}</div>
      <div className="font-semibold">{eur(p.total)}</div>
      {p.credit ? <div className="font-semibold text-plus">Zinsgutschrift {eurSigned(p.credit)}</div> : null}
      <div className="text-ink2">Gutgeschrieben {eur(p.gutgeschrieben)}</div>
      <div className="text-ink2">Im Zinstopf {eur(p.topf)}</div>
    </div>
  )
}
