import { useCallback, useMemo, useState, type PointerEvent } from 'react'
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

const HEIGHT = 260
const TOP = 8
const BASE = HEIGHT - 28 // y of the zero line; below it are the date labels

const ts = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))
const monthFmt = new Intl.DateTimeFormat('de-DE', { month: 'short', timeZone: 'UTC' })
const axisEur = (v: number) => `${v.toLocaleString('de-DE', { maximumFractionDigits: 0 })} €`
/** 0 plus three evenly spaced round values covering max with little empty space. */
const yTicks = (max: number) => {
  const raw = max / 3 || 1
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * mag).find((m) => m >= raw)!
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
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<Point | null>(null)
  const box = useCallback((el: HTMLDivElement) => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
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
  // Where today sits between start (0) and end (1).
  const split = Math.min(1, Math.max(0, (ts(today) - t0) / (t1 - t0 || 1)))
  const yearsSpan = (t1 - t0) / (365 * 86400000)
  // Ticks on 1 Jan (long spans) or the 1st of every month/quarter (short spans).
  const monthStep = yearsSpan > 2 ? 12 : yearsSpan > 1 ? 3 : 1
  const tickFmt = (t: number) => {
    const d = new Date(t)
    return monthStep === 12 ? String(d.getUTCFullYear()) : d.getUTCMonth() === 0 ? String(d.getUTCFullYear()) : monthFmt.format(d).replace('.', '')
  }
  const yt = yTicks(Math.max(0, ...data.map((p) => p.total)))
  const at = data.find((p) => p.date === stichtag) ?? data.at(-1)!
  const shownCredits = data.filter((p) => p.credit)
  const plotW = Math.max(0, width - Math.max(56, axisEur(yt[3]).length * 8 + 8)) // rest: amount labels
  const x = (t: number) => ((t - t0) / (t1 - t0 || 1)) * plotW
  const y = (v: number) => BASE - (v / yt[3]) * (BASE - TOP)
  const xTicks: { x: number; label: string }[] = []
  for (const p of data) {
    if (!p.date.endsWith('-01') || (+p.date.slice(5, 7) - 1) % monthStep !== 0) continue
    if (x(p.t) - (xTicks.at(-1)?.x ?? -Infinity) >= 56) xTicks.push({ x: x(p.t), label: tickFmt(p.t) })
  }
  /** Closed band between two stacked values. */
  const line = (v: (p: Point) => number, pts = data) => pts.map((p) => `${x(p.t).toFixed(1)},${y(v(p)).toFixed(1)}`)
  const band = (lo: (p: Point) => number, hi: (p: Point) => number) => `M${line(hi).join('L')}L${line(lo, [...data].reverse()).join('L')}Z`
  const paid = (p: Point) => p.eingezahlt
  const credited = (p: Point) => p.eingezahlt + p.gutgeschrieben
  const total = (p: Point) => p.total
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left
    setHover(data.reduce((a, b) => (Math.abs(x(b.t) - px) < Math.abs(x(a.t) - px) ? b : a)))
  }
  // Amount labels only where they fit (≥ 76 px apart), the next upcoming credit first; dots mark the rest.
  const next = shownCredits.find((p) => p.date > today)
  const labelledX: number[] = []
  const labelled = new Set<number>()
  for (const p of next ? [next, ...shownCredits.filter((c) => c !== next)] : shownCredits) {
    const px = x(p.t)
    if (px >= 30 && labelledX.every((lx) => Math.abs(lx - px) >= 76)) {
      labelled.add(p.t)
      labelledX.push(px)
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

      <div
        ref={box}
        className="relative mt-4 -mr-1 h-[260px] touch-pan-y"
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => setHover(null)}
      >
        {plotW > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`Diagramm: Gesamtwert von ${eur(data[0].total)} am ${datum(data[0].date)} bis ${eur(data.at(-1)!.total)} am ${datum(data.at(-1)!.date)}`}
            className="num block overflow-visible fill-ink2 text-foot"
          >
            {/* Everything right of today is projection and drawn paler. */}
            <defs>
              <clipPath id="past">
                <rect x={0} y={0} width={split * plotW} height={HEIGHT} />
              </clipPath>
              <clipPath id="future">
                <rect x={split * plotW} y={0} width={(1 - split) * plotW} height={HEIGHT} />
              </clipPath>
            </defs>
            {yt.map((v) => (
              <g key={v}>
                <line x1={0} x2={plotW} y1={y(v)} y2={y(v)} stroke="var(--c-sep)" />
                <text x={plotW + 8} y={y(v) + 4.5}>
                  {axisEur(v)}
                </text>
              </g>
            ))}
            {xTicks.map((t) => (
              <text key={t.x} x={t.x} y={HEIGHT - 6} textAnchor={t.x < 18 ? 'start' : 'middle'}>
                {t.label}
              </text>
            ))}
            {(['past', 'future'] as const).map((part) => (
              <g key={part} clipPath={`url(#${part})`} opacity={part === 'past' ? 1 : 0.5}>
                <path d={band(() => 0, paid)} fill="var(--c-accent)" fillOpacity={0.18} />
                <path d={band(paid, credited)} fill="var(--c-plus)" fillOpacity={0.34} />
                <path d={band(credited, total)} fill="var(--c-plus)" fillOpacity={0.14} />
                <polyline points={line(paid).join(' ')} fill="none" stroke="var(--c-accent)" strokeWidth={2} strokeLinejoin="round" />
                <polyline points={line(total).join(' ')} fill="none" stroke="var(--c-plus)" strokeWidth={2} strokeLinejoin="round" />
              </g>
            ))}
            {split > 0 && split < 1 && (
              <>
                <line x1={x(ts(today))} x2={x(ts(today))} y1={TOP} y2={BASE} stroke="var(--c-ink2)" strokeDasharray="3 3" />
                <text x={x(ts(today)) + 5} y={TOP + 14}>
                  Heute
                </text>
              </>
            )}
            {stichtag !== today && ts(stichtag) >= t0 && ts(stichtag) <= t1 && <line x1={x(ts(stichtag))} x2={x(ts(stichtag))} y1={TOP} y2={BASE} stroke="var(--c-accent)" strokeWidth={1.5} />}
            {shownCredits.map((p) => (
              <g key={p.t}>
                <line x1={x(p.t)} x2={x(p.t)} y1={TOP} y2={BASE} stroke="var(--c-plus)" strokeOpacity={0.45} strokeDasharray="2 3" />
                <circle cx={x(p.t)} cy={y(p.total)} r={4.5} fill="var(--c-plus)" stroke="var(--c-surface)" strokeWidth={2} />
                {labelled.has(p.t) && (
                  <text x={x(p.t)} y={y(p.total) - 12} textAnchor="middle" stroke="var(--c-surface)" strokeWidth={4} strokeLinejoin="round" paintOrder="stroke" className="fill-ink font-semibold">
                    {eurSigned(p.credit!)}
                  </text>
                )}
              </g>
            ))}
            {hover && (
              <>
                <line x1={x(hover.t)} x2={x(hover.t)} y1={TOP} y2={BASE} stroke="var(--c-ink2)" />
                <circle cx={x(hover.t)} cy={y(hover.total)} r={4.5} fill="var(--c-ink)" stroke="var(--c-surface)" strokeWidth={2} />
              </>
            )}
          </svg>
        )}
        {hover && <Tip p={hover} left={x(hover.t)} width={plotW} />}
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

/** Sits beside the crosshair, on whichever side has room. */
function Tip({ p, left, width }: { p: Point; left: number; width: number }) {
  return (
    <div
      className="num pointer-events-none absolute top-8 z-10 rounded-[10px] bg-surface px-3 py-2 text-foot whitespace-nowrap shadow-[0_4px_16px_rgba(0,0,0,0.14)]"
      style={left < width / 2 ? { left: left + 12 } : { right: `calc(100% - ${left - 12}px)` }}
    >
      <div className="text-ink2">{datum(p.date)}</div>
      <div className="font-semibold">{eur(p.total)}</div>
      {p.credit ? <div className="font-semibold text-plus">Zinsgutschrift {eurSigned(p.credit)}</div> : null}
      <div className="text-ink2">Eingezahlt {eur(p.eingezahlt)}</div>
      <div className="text-ink2">Gutgeschrieben {eur(p.gutgeschrieben)}</div>
      <div className="text-ink2">Im Zinstopf {eur(p.topf)}</div>
    </div>
  )
}
