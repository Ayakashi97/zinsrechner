import { useState } from 'react'
import { compute, conflict, type EventType, type Loan, type LoanEvent } from '../lib/zins'
import { randomId } from '../lib/storage'
import { datum, eur, eurSigned, num2, parseBetrag, parseRate, pct, rateStr } from '../lib/format'
import { Group, Row, Segmented, Sheet, useConfirm } from './ui'

const TYPE_NAMES: Record<EventType, string> = { AUFSTOCKUNG: 'Die Aufstockung', RUECKZAHLUNG: 'Die Rückzahlung', ZINSAENDERUNG: 'Die Zinsänderung', ENDABRECHNUNG: 'Die Endabrechnung' }

const TYPES: { value: EventType; label: string }[] = [
  { value: 'AUFSTOCKUNG', label: 'Aufstockung' },
  { value: 'RUECKZAHLUNG', label: 'Rückzahlung' },
  { value: 'ZINSAENDERUNG', label: 'Zinssatz' },
]

export function BookingSheet({
  event,
  state,
  today,
  onClose,
  onSave,
  onDelete,
}: {
  event?: LoanEvent
  state: Loan
  today: string
  onClose: () => void
  onSave: (e: LoanEvent) => void
  onDelete: (id: string) => void
}) {
  const [type, setType] = useState<EventType>(event?.type ?? 'AUFSTOCKUNG')
  const [date, setDate] = useState(event?.date ?? (today < state.settings.startDate ? state.settings.startDate : today))
  const [value, setValue] = useState(event?.amount ? num2(event.amount) : event?.rate ? rateStr(event.rate) : '')
  const [note, setNote] = useState(event?.note ?? '')
  const [confirmDialog, ask] = useConfirm()
  const [newId] = useState(() => randomId())

  const isRate = type === 'ZINSAENDERUNG'
  const isEnd = type === 'ENDABRECHNUNG'
  const parsed = isEnd ? '' : isRate ? parseRate(value) : parseBetrag(value)
  const beforeStart = date < state.settings.startDate

  let draft: LoanEvent | null = null
  if (date && !beforeStart && parsed !== null) {
    draft = { id: event?.id ?? newId, date, type, ...(note.trim() && { note: note.trim() }) }
    if (isRate) draft.rate = parsed
    else if (!isEnd) draft.amount = parsed
  }
  // Let the engine validate: preview the booking in the full recomputed history.
  const others = state.events.filter((e) => e.id !== event?.id)
  const after = draft && { ...state, events: [...others, draft] }
  const preview = after ? compute(after, date).ledger.find((e) => e.key === draft!.id) : undefined
  const blocked = preview?.warning ?? (after ? conflict(state, after) : undefined)

  const error = beforeStart
    ? `Das Datum liegt vor dem Start (${datum(state.settings.startDate)}).`
    : value && parsed === null && !isEnd
      ? isRate
        ? 'Bitte einen Zinssatz wie 3,5 eingeben.'
        : 'Bitte einen Betrag größer als 0 eingeben, z. B. 250,00.'
      : blocked
  const valid = !!draft && !!preview && !blocked

  return (
    <Sheet
      onClose={onClose}
      title={event ? 'Buchung bearbeiten' : 'Neue Buchung'}
      action={{ label: 'Sichern', disabled: !valid, onClick: () => draft && onSave(draft) }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (valid && draft) onSave(draft)
        }}
      >
        {isEnd ? (
          <div className="mt-2 text-center">
            <p className="text-large font-semibold">Endabrechnung</p>
            {!event && (
              <button type="button" onClick={() => setType('AUFSTOCKUNG')} className="mt-1 min-h-11 text-sub text-accent">
                Andere Buchungsart
              </button>
            )}
          </div>
        ) : (
          <Segmented label="Art der Buchung" options={TYPES} value={type} onChange={setType} />
        )}

        {!isEnd && (
          <label className="mt-6 flex items-baseline justify-center gap-2" htmlFor="b-value">
            <input
              id="b-value"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              data-autofocus={!event || undefined}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onBlur={() => parsed && setValue(isRate ? rateStr(parsed) : num2(parsed))}
              className="num w-full max-w-[260px] bg-transparent text-right text-large font-semibold tracking-[-0.01em] outline-none"
              aria-invalid={!!error}
              aria-describedby="b-msg"
            />
            <span className="text-large font-semibold text-ink2">{isRate ? '%' : '€'}</span>
          </label>
        )}

        <div className="mt-6">
          <Group>
            <Row>
              <label htmlFor="b-date" className="flex-1">
                {isRate ? 'Gültig ab' : 'Datum'}
              </label>
              <input id="b-date" type="date" value={date} min={state.settings.startDate} onChange={(e) => setDate(e.target.value)} className="text-accent" />
            </Row>
            <Row>
              <label htmlFor="b-note" className="sr-only">
                Notiz
              </label>
              <input id="b-note" placeholder="Notiz (optional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className="w-full bg-transparent outline-none" />
            </Row>
          </Group>
        </div>

        <p id="b-msg" className="num mt-3 min-h-10 px-4 text-sub" aria-live="polite">
          {error ? (
            <span className="text-danger">{error}</span>
          ) : preview ? (
            <span className="text-ink2">
              {isEnd ? (
                <>
                  {eur(preview.capitalPart!)} Kapital + {eur(preview.interestPart!)} Zinsen ={' '}
                  <span className="font-semibold text-ink">{eur(preview.amount.neg())} Auszahlung</span>
                </>
              ) : isRate ? (
                <>
                  Ab {datum(date)}: {pct(preview.rate)} · Tageszins {eurSigned(preview.dailyAfter)}/Tag
                </>
              ) : (
                <>
                  Neues Kapital {eur(preview.capitalAfter)} · Tageszins {eurSigned(preview.dailyAfter)}/Tag
                </>
              )}
            </span>
          ) : null}
        </p>

        {isEnd && <p className="px-4 text-foot text-ink2">Zahlt das gesamte Kapital und den laufenden Zinstopf aus. Danach steht alles auf 0,00 €.</p>}

        {!isEnd && !event && (
          <div className="mt-6">
            <Group footer="Zahlt Kapital und Zinstopf komplett aus und schließt das Guthaben ab.">
              <Row>
                <button type="button" onClick={() => setType('ENDABRECHNUNG')} className="min-h-6 w-full text-left text-accent">
                  Endabrechnung …
                </button>
              </Row>
            </Group>
          </div>
        )}

        {event && (
          <div className="mt-6">
            <Group>
              <Row>
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await ask({ title: 'Buchung löschen?', message: conflict(state, { ...state, events: others }) ?? `${TYPE_NAMES[event.type]} vom ${datum(event.date)} wird gelöscht. Die Zinsen werden neu berechnet.`, confirmLabel: 'Löschen', danger: true })
                    if (ok) onDelete(event.id)
                  }}
                  className="min-h-11 w-full text-center text-danger"
                >
                  Buchung löschen
                </button>
              </Row>
            </Group>
          </div>
        )}
        {confirmDialog}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
