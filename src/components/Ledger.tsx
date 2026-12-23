import type { Entry, LoanEvent } from '../lib/zins'
import { datum, eur, eurSigned, pct } from '../lib/format'
import { Group, Icon, IconButton, Row, useConfirm, type ConfirmOptions } from './ui'

export const title = (e: Entry) =>
  ({
    START: 'Startbetrag',
    AUFSTOCKUNG: 'Aufstockung',
    RUECKZAHLUNG: 'Rückzahlung',
    ZINSAENDERUNG: `Zinssatz ${pct(e.rate)}`,
    ENDABRECHNUNG: 'Endabrechnung',
    GUTSCHRIFT: `Zinsgutschrift ${e.year}`,
    ZINSAUSZAHLUNG: 'Zinsauszahlung',
  })[e.kind]

/** Without actions the list is read-only (share view). */
export interface LedgerActions {
  onEdit: (e: LoanEvent) => void
  onDelete: (id: string) => void
  deleteWarning: (id: string) => string | undefined // what deleting it would break
  onEditStart: () => void
}

export function Ledger({ entries, today, actions, onYear }: { entries: Entry[]; today: string; actions?: LedgerActions; onYear?: () => void }) {
  const [confirmDialog, ask] = useConfirm()
  const byYear = new Map<string, Entry[]>()
  for (const e of [...entries].reverse()) {
    const y = e.date.slice(0, 4)
    byYear.set(y, [...(byYear.get(y) ?? []), e])
  }

  return (
    <section aria-labelledby="buchungen">
      <div className="mb-1 flex items-center justify-between">
        <h2 id="buchungen" className="text-title font-semibold">
          Buchungen
        </h2>
        {onYear && <IconButton icon="doc" label="Jahresübersicht" onClick={onYear} />}
      </div>
      {[...byYear].map(([year, list]) => (
        <Group key={year} title={<span className="text-body font-semibold text-ink">{year}</span>}>
          {list.map((e) => (
            <LedgerRow key={e.key} e={e} future={e.date > today} actions={actions} ask={ask} />
          ))}
        </Group>
      ))}
      {confirmDialog}
    </section>
  )
}

function LedgerRow({ e, future, actions, ask }: { e: Entry; future: boolean; actions?: LedgerActions; ask: (o: ConfirmOptions) => Promise<boolean> }) {
  const auto = e.kind === 'GUTSCHRIFT' || e.kind === 'ZINSAUSZAHLUNG'
  const edit = actions && (e.event ? () => actions.onEdit(e.event!) : e.kind === 'START' ? actions.onEditStart : undefined)
  const detail =
    e.kind === 'ENDABRECHNUNG'
      ? `${eur(e.capitalPart!)} Kapital + ${eur(e.interestPart!)} Zinsen`
      : e.kind === 'ZINSAUSZAHLUNG'
        ? 'Zinstopf mit der Rückzahlung abgerechnet'
        : `Tageszins danach ${eurSigned(e.dailyAfter)}/Tag`
  const meta = [datum(e.date), auto && 'automatisch', future && 'geplant', e.event?.note].filter(Boolean).join(' · ')
  const name = `${title(e)} am ${datum(e.date)}`

  const body = (
    <>
      <div className="flex-1">
        <div className={`flex items-center gap-1.5 ${auto ? 'text-ink2' : ''}`}>
          {auto && <Icon name="lock" className="size-3.5 shrink-0" />}
          <span className="truncate">{title(e)}</span>
        </div>
        <div className="truncate text-sub text-ink2">{meta}</div>
        <div className="num truncate text-foot text-ink2">{detail}</div>
        {e.warning && <div className="text-foot text-danger">{e.warning}</div>}
      </div>
      <div className={`num shrink-0 text-right ${e.amount.gt(0) ? 'text-plus' : ''} ${future ? 'opacity-60' : ''}`}>
        {e.kind === 'ZINSAENDERUNG' ? '' : eurSigned(e.amount)}
      </div>
    </>
  )

  return (
    <Row className="gap-0! py-0! pr-1!">
      {edit ? (
        <button type="button" onClick={edit} className="flex flex-1 items-center gap-3 py-2.5 pr-1 text-left" aria-label={`${name} bearbeiten`}>
          {body}
        </button>
      ) : (
        <div className="flex flex-1 items-center gap-3 py-2.5 pr-3">{body}</div>
      )}
      {edit && <IconButton icon="pencil" label={`${name} bearbeiten`} onClick={edit} />}
      {actions && e.event && (
        <IconButton
          icon="trash"
          label={`${name} löschen`}
          danger
          onClick={async () => {
            const ok = await ask({ title: `${title(e)} löschen?`, message: actions.deleteWarning(e.event!.id) ?? `Die Buchung vom ${datum(e.date)} wird gelöscht. Die Zinsen werden neu berechnet.`, confirmLabel: 'Löschen', danger: true })
            if (ok) actions.onDelete(e.event!.id)
          }}
        />
      )}
    </Row>
  )
}
