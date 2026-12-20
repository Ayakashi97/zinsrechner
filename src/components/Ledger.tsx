import type { Entry, LoanEvent } from '../lib/zins'
import { datum, eur, eurSigned, pct } from '../lib/format'
import { Group, Icon, Row } from './ui'

const title = (e: Entry) =>
  ({
    START: 'Darlehen vergeben',
    AUFSTOCKUNG: 'Aufstockung',
    RUECKZAHLUNG: 'Rückzahlung',
    ZINSAENDERUNG: `Zinssatz ${pct(e.rate)}`,
    ENDABRECHNUNG: 'Endabrechnung',
    GUTSCHRIFT: `Zinsgutschrift ${e.year}`,
    ZINSAUSZAHLUNG: 'Zinsauszahlung',
  })[e.kind]

export function Ledger({ entries, today, onEdit }: { entries: Entry[]; today: string; onEdit?: (e: LoanEvent) => void }) {
  const byYear = new Map<string, Entry[]>()
  for (const e of [...entries].reverse()) {
    const y = e.date.slice(0, 4)
    byYear.set(y, [...(byYear.get(y) ?? []), e])
  }

  return (
    <section aria-labelledby="buchungen">
      <h2 id="buchungen" className="mb-3 text-title font-semibold">
        Buchungen
      </h2>
      {[...byYear].map(([year, list]) => (
        <Group key={year} title={<span className="text-body font-semibold text-ink">{year}</span>}>
          {list.map((e) => (
            <LedgerRow key={e.key} e={e} future={e.date > today} onEdit={onEdit} />
          ))}
        </Group>
      ))}
    </section>
  )
}

function LedgerRow({ e, future, onEdit }: { e: Entry; future: boolean; onEdit?: (e: LoanEvent) => void }) {
  const auto = e.kind === 'GUTSCHRIFT' || e.kind === 'ZINSAUSZAHLUNG'
  const editable = !!e.event && !!onEdit
  const detail =
    e.kind === 'ENDABRECHNUNG'
      ? `${eur(e.capitalPart!)} Kapital + ${eur(e.interestPart!)} Zinsen`
      : e.kind === 'ZINSAUSZAHLUNG'
        ? 'Zinstopf mit der Rückzahlung abgerechnet'
        : `Tageszins danach ${eurSigned(e.dailyAfter)}/Tag`
  const meta = [datum(e.date), auto && 'automatisch', future && 'geplant', e.event?.note].filter(Boolean).join(' · ')

  const body = (
    <>
      <div className="flex-1">
        <div className={`flex items-center gap-1.5 ${auto ? 'text-ink2' : ''}`}>
          {auto && <Icon name="lock" className="size-3.5 shrink-0" />}
          <span className="truncate">{title(e)}</span>
        </div>
        <div className="truncate text-sub text-ink2">{meta}</div>
        <div className="num text-foot text-ink2">{detail}</div>
        {e.warning && <div className="text-foot text-danger">{e.warning}</div>}
      </div>
      <div className={`num shrink-0 text-right ${e.amount.gt(0) ? 'text-plus' : ''} ${future ? 'opacity-60' : ''}`}>
        {e.kind === 'ZINSAENDERUNG' ? '' : eurSigned(e.amount)}
      </div>
      {editable && <Icon name="chevron" className="size-4 shrink-0 text-ink2 opacity-60" />}
    </>
  )

  return (
    <Row className="py-0! pr-0!">
      {editable ? (
        <button type="button" onClick={() => onEdit?.(e.event!)} className="flex w-full items-center gap-3 py-2.5 pr-4 text-left active:bg-fill" aria-label={`${title(e)} am ${datum(e.date)} bearbeiten`}>
          {body}
        </button>
      ) : (
        <div className="flex w-full items-center gap-3 py-2.5 pr-4">{body}</div>
      )}
    </Row>
  )
}
