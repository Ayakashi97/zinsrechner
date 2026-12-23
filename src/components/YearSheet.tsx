import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { yearSummary, type Loan } from '../lib/zins'
import { datum, eur, eurSigned, pct } from '../lib/format'
import { title } from './Ledger'
import { Group, Icon, Row, Sheet } from './ui'

/** One calendar year of a balance, on screen and as a printable page (also "Als PDF sichern"). */
export function YearSheet({ loan, today, onClose }: { loan: Loan; today: string; onClose: () => void }) {
  const first = +loan.settings.startDate.slice(0, 4)
  const now = +today.slice(0, 4)
  const [year, setYear] = useState(now)
  const years = Array.from({ length: now - first + 1 }, (_, i) => now - i)
  const y = yearSummary(loan, year, today)
  const pot = y.closing.sub(y.capital)
  const running = y.to === today && !today.endsWith('-12-31')

  const rows: { label: string; note?: string; value: ReactNode; strong?: boolean }[] = [
    ...(year > first ? [{ label: `Stand am ${datum(y.from)}`, value: eur(y.opening), strong: true }] : []),
    ...(year > first ? [{ label: 'Zinssatz', value: pct(y.rate) }] : []),
    ...y.entries.map((e) => ({
      label: title(e),
      note: [datum(e.date), e.kind === 'START' && pct(e.rate)].filter(Boolean).join(' · '), // no private notes: this page gets handed out
      value: e.kind === 'ZINSAENDERUNG' ? '' : eurSigned(e.amount),
    })),
    { label: `Zinsen ${year}`, note: running ? 'bis heute' : undefined, value: eurSigned(y.interest) },
    { label: `Stand am ${datum(y.to)}`, note: running ? 'vorläufig, das Jahr läuft noch' : pot.gt(0) ? `davon Zinsen, die am 01.01.${year + 1} gutgeschrieben werden: ${eur(pot)}` : undefined, value: eur(y.closing), strong: true },
  ]

  return (
    <Sheet title="Jahresübersicht" onClose={onClose}>
      <Group>
        <Row className="relative">
          <span className="flex-1">Jahr</span>
          <span aria-hidden className="num flex items-center gap-1 text-accent">
            {year}
            <Icon name="down" className="size-4" />
          </span>
          <select aria-label="Jahr" value={year} onChange={(e) => setYear(+e.target.value)} className="absolute inset-0 cursor-pointer appearance-none opacity-0">
            {years.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </Row>
      </Group>
      <Group>
        {rows.map((r, i) => (
          <Row key={i}>
            <div className="flex-1">
              <div className={r.strong ? 'font-semibold' : ''}>{r.label}</div>
              {r.note && <div className="num text-foot text-ink2">{r.note}</div>}
            </div>
            <div className={`num shrink-0 ${r.strong ? 'font-semibold' : ''}`}>{r.value}</div>
          </Row>
        ))}
      </Group>
      <Group>
        <Row>
          <button type="button" onClick={() => window.print()} className="flex min-h-6 w-full items-center gap-2 text-accent">
            <Icon name="print" className="size-5" />
            Drucken oder als PDF sichern
          </button>
        </Row>
      </Group>
      {createPortal(
        <div className="print-page">
          <h1>Jahresübersicht {year}</h1>
          <p>
            Guthaben „{loan.name}“ · {datum(y.from)} bis {datum(y.to)}
          </p>
          <table>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className={r.strong ? 'strong' : ''}>
                  <td>
                    {r.label}
                    {r.note && <small>{r.note}</small>}
                  </td>
                  <td>{r.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>Zinsen taggenau berechnet (Kapital × Zinssatz ÷ Tage des Jahres), Gutschrift jeweils am 1. Januar. Erstellt am {datum(today)}.</p>
        </div>,
        document.body,
      )}
    </Sheet>
  )
}
