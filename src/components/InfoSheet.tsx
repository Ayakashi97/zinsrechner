import Decimal from 'decimal.js'
import { eur, num2, pct } from '../lib/format'
import { Sheet } from './ui'

/** "Wie wird gerechnet?" with a worked example from the current loan (or 1.000 € / 4 %). */
export function InfoSheet({ capital, rate, year, onClose }: { capital?: Decimal; rate?: Decimal; year: number; onClose: () => void }) {
  const c = capital && capital.gt(0) ? capital : new Decimal(1000)
  const r = rate ?? new Decimal(4)
  const diy = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365
  const daily = c.mul(r).div(100).div(diy)

  return (
    <Sheet title="Wie wird gerechnet?" onClose={onClose}>
      <div className="space-y-4 text-sub leading-relaxed text-ink2">
        <p>Jeden Tag entstehen Zinsen auf das Kapital am Ende des Tages:</p>
        <p className="num rounded-xl bg-surface px-4 py-3 text-ink">
          {num2(c)} € × {pct(r)} ÷ {diy} Tage = <span className="font-semibold">{daily.toFixed(4).replace('.', ',')} € pro Tag</span>
        </p>
        <p>In normalen Jahren wird durch 365 geteilt, in Schaltjahren durch 366. So ergibt ein volles Jahr genau den vereinbarten Zinssatz, hier {eur(c.mul(r).div(100))}.</p>
        <p>
          Die Tageszinsen sammeln sich im <span className="text-ink">Zinstopf</span> und werden noch nicht mitverzinst. Am 1. Januar wird der Topf des Vorjahres als Zinsgutschrift zum Kapital addiert, auf den Cent
          abgerundet. Der Bruchteil-Cent bleibt im Topf.
        </p>
        <p>
          Eine Aufstockung wird schon am Tag der Einzahlung verzinst, eine Rückzahlung am Tag der Auszahlung nicht mehr. Wird alles zurückgezahlt oder abgerechnet, wird der Zinstopf sofort mit ausgezahlt.
        </p>
        <p>Gerechnet wird ohne Rundung, gerundet wird erst bei der Anzeige.</p>
      </div>
    </Sheet>
  )
}
