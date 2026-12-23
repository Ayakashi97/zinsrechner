import { useState } from 'react'
import type { Loan } from '../lib/zins'
import { isISODate, num2, parseBetrag, parseRate } from '../lib/format'
import { randomId } from '../lib/storage'
import { Group, Row, Sheet } from './ui'

export function NewLoanSheet({ today, onCreate, onClose }: { today: string; onCreate: (l: Loan) => void; onClose: () => void }) {
  const [name, setName] = useState('')
  const [capital, setCapital] = useState('')
  const [date, setDate] = useState(today)
  const [rate, setRate] = useState('4,00')
  const c = parseBetrag(capital)
  const r = parseRate(rate)
  const ok = !!name.trim() && c !== null && r !== null && isISODate(date)
  const create = () => ok && onCreate({ id: randomId(), name: name.trim(), settings: { startDate: date, startCapital: c, rate: r }, events: [] })

  return (
    <Sheet title="Neues Guthaben" onClose={onClose} action={{ label: 'Anlegen', onClick: create, disabled: !ok }}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          create()
        }}
      >
        <Group footer="Für wen das Guthaben ist, z. B. „Anna“.">
          <Row>
            <label htmlFor="n-name" className="sr-only">
              Name
            </label>
            <input id="n-name" data-autofocus placeholder="Name" autoComplete="off" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className="w-full bg-transparent outline-none" />
          </Row>
        </Group>
        <Group>
          <Row>
            <label htmlFor="n-cap" className="flex-1">
              Startkapital
            </label>
            <input id="n-cap" inputMode="decimal" autoComplete="off" placeholder="1.000,00" value={capital} onChange={(e) => setCapital(e.target.value)} onBlur={() => c && setCapital(num2(c))} className="num w-32 bg-transparent text-right outline-none" />
            <span className="text-ink2">€</span>
          </Row>
          <Row>
            <label htmlFor="n-date" className="flex-1">
              Startdatum
            </label>
            <input id="n-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Row>
          <Row>
            <label htmlFor="n-rate" className="flex-1">
              Zinssatz
            </label>
            <input id="n-rate" inputMode="decimal" autoComplete="off" value={rate} onChange={(e) => setRate(e.target.value)} className="num w-20 bg-transparent text-right outline-none" />
            <span className="text-ink2">% p. a.</span>
          </Row>
        </Group>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
