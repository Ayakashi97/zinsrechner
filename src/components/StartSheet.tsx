import { useState } from 'react'
import { conflict, type Loan } from '../lib/zins'
import { datum, isISODate, num2, parseBetrag, parseRate, rateStr } from '../lib/format'
import { Group, Row, Sheet } from './ui'

/** Edit the starting point of a balance: amount, date and initial rate. */
export function StartSheet({ loan, onSave, onClose }: { loan: Loan; onSave: (s: Loan['settings']) => void; onClose: () => void }) {
  const [capital, setCapital] = useState(num2(loan.settings.startCapital))
  const [date, setDate] = useState(loan.settings.startDate)
  const [rate, setRate] = useState(rateStr(loan.settings.rate))
  const c = parseBetrag(capital, true)
  const r = parseRate(rate)
  const earliest = loan.events.reduce((m, e) => (e.date < m ? e.date : m), '9999-12-31')
  const error = !isISODate(date)
    ? 'Bitte ein Datum wählen.'
    : date > earliest
      ? `Der Start muss vor der ersten Buchung (${datum(earliest)}) liegen.`
      : c === null
        ? 'Bitte einen gültigen Betrag eingeben, z. B. 1.000,00.'
        : r === null
          ? 'Bitte einen Zinssatz wie 4,00 eingeben.'
          : (conflict(loan, { ...loan, settings: { startDate: date, startCapital: c, rate: r } }) ?? null)
  const save = () => !error && c !== null && r !== null && onSave({ startDate: date, startCapital: c, rate: r })

  return (
    <Sheet title="Startbetrag" onClose={onClose} action={{ label: 'Sichern', onClick: save, disabled: !!error }}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label className="mt-2 flex items-baseline justify-center gap-2" htmlFor="st-cap">
          <input
            id="st-cap"
            data-autofocus
            inputMode="decimal"
            autoComplete="off"
            value={capital}
            onChange={(e) => setCapital(e.target.value)}
            onBlur={() => c !== null && setCapital(num2(c))}
            className="num w-full max-w-[260px] bg-transparent text-right text-large font-semibold tracking-[-0.01em] outline-none"
          />
          <span className="text-large font-semibold text-ink2">€</span>
        </label>
        <div className="mt-6">
          <Group>
            <Row>
              <label htmlFor="st-date" className="flex-1">
                Startdatum
              </label>
              <input id="st-date" type="date" value={date} max={earliest === '9999-12-31' ? undefined : earliest} onChange={(e) => setDate(e.target.value)} className="text-accent" />
            </Row>
            <Row>
              <label htmlFor="st-rate" className="flex-1">
                Zinssatz ab Start
              </label>
              <input id="st-rate" inputMode="decimal" autoComplete="off" value={rate} onChange={(e) => setRate(e.target.value)} className="num w-20 bg-transparent text-right outline-none" />
              <span className="text-ink2">% p. a.</span>
            </Row>
          </Group>
        </div>
        <p className="mt-3 min-h-10 px-4 text-sub" aria-live="polite">
          {error ? <span className="text-danger">{error}</span> : <span className="text-ink2">Alle Zinsen werden ab dem neuen Start neu berechnet.</span>}
        </p>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
