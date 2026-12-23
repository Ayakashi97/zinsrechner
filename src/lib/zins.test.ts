import { describe, expect, it } from 'vitest'
import { compute, conflict, yearSummary, type LoanEvent, type LoanData as State } from './zins'
import { parseBetrag, parseRate, rateStr } from './format'

const st = (startDate: string, events: Omit<LoanEvent, 'id'>[] = [], startCapital = '1000', rate = '4'): State => ({
  settings: { startDate, startCapital, rate },
  events: events.map((e, i) => ({ id: `e${i}`, ...e })),
})
const dayOf = (s: State, date: string) => compute(s, date).days.at(-1)!
const credits = (s: State, until: string) =>
  compute(s, until).ledger.filter((e) => e.kind === 'GUTSCHRIFT').map((e) => e.amount.toFixed(2))

describe('Zinsberechnung', () => {
  it('volles Jahr 2027: Gutschrift am 01.01.2028 = 40,00 €', () => {
    expect(credits(st('2027-01-01'), '2028-01-01')).toEqual(['40.00'])
    expect(dayOf(st('2027-01-01'), '2028-01-01').capital.toFixed(2)).toBe('1040.00')
  })

  it('Schaltjahr 2028: ebenfalls genau 40,00 € (÷ 366)', () => {
    expect(credits(st('2028-01-01'), '2029-01-01')).toEqual(['40.00'])
  })

  it('Start 20.12.2026: 12 Tage → 1,31 € gutgeschrieben, Rest bleibt im Topf', () => {
    const s = st('2026-12-20')
    expect(credits(s, '2027-01-01')).toEqual(['1.31'])
    const d = dayOf(s, '2026-12-31')
    expect(d.pot.toFixed(5)).toBe('1.31507')
    // on 01.01.2027 the pot holds the remainder (≈0.00507) plus that day's interest on 1001.31
    const jan1 = dayOf(s, '2027-01-01')
    expect(jan1.pot.sub(jan1.daily).toFixed(5)).toBe('0.00507')
    expect(jan1.capital.toFixed(2)).toBe('1001.31')
  })

  it('Heute-Check: Start und Stichtag 20.12.2026 → Topf 0,11 €, +0,11 €/Tag', () => {
    const d = dayOf(st('2026-12-20'), '2026-12-20')
    expect(d.pot.toFixed(2)).toBe('0.11')
    expect(d.daily.toFixed(2)).toBe('0.11')
    expect(d.total.toFixed(2)).toBe('1000.11')
  })

  it('Aufstockung am 15.: ab diesem Tag verzinst, Topf bleibt stehen', () => {
    const s = st('2027-03-01', [{ date: '2027-03-15', type: 'AUFSTOCKUNG', amount: '500' }])
    const before = dayOf(s, '2027-03-14')
    const on = dayOf(s, '2027-03-15')
    expect(on.capital.toFixed(2)).toBe('1500.00')
    expect(on.pot.sub(before.pot).toFixed(10)).toBe(on.daily.toFixed(10))
    expect(on.daily.toFixed(4)).toBe('0.1644') // 1500 × 4 % / 365
  })

  it('Endabrechnung: Kapital + Topf ausgezahlt, danach alles 0', () => {
    const s = st('2027-01-01', [{ date: '2027-07-01', type: 'ENDABRECHNUNG' }])
    const { ledger, days } = compute(s, '2027-12-31')
    const end = ledger.find((e) => e.kind === 'ENDABRECHNUNG')!
    // 181 Tage (1.1.–30.6.) × 1000 × 4 % / 365 = 19,84 €
    expect(end.interestPart!.toFixed(2)).toBe('19.84')
    expect(end.capitalPart!.toFixed(2)).toBe('1000.00')
    expect(end.amount.toFixed(2)).toBe('-1019.84')
    const last = days.at(-1)!
    expect(last.total.isZero()).toBe(true)
    expect(compute(s, '2028-01-01').ledger.some((e) => e.kind === 'GUTSCHRIFT')).toBe(false)
  })

  it('Rückzahlung genau auf 0 zahlt den Topf mit aus', () => {
    const s = st('2027-01-01', [{ date: '2027-07-01', type: 'RUECKZAHLUNG', amount: '1000' }])
    const { ledger, days } = compute(s, '2027-07-02')
    expect(ledger.map((e) => e.kind)).toEqual(['START', 'RUECKZAHLUNG', 'ZINSAUSZAHLUNG'])
    expect(ledger.at(-1)!.amount.toFixed(2)).toBe('-19.84')
    expect(days.at(-1)!.total.isZero()).toBe(true)
  })

  it('Rückzahlung über das Kapital hinaus wird markiert', () => {
    const s = st('2027-01-01', [{ date: '2027-02-01', type: 'RUECKZAHLUNG', amount: '2000' }])
    expect(compute(s, '2027-02-01').ledger.find((e) => e.kind === 'RUECKZAHLUNG')!.warning).toBeTruthy()
  })

  it('rückwirkende Aufstockung ändert die spätere Gutschrift', () => {
    const base = st('2027-01-01')
    const more = st('2027-01-01', [{ date: '2027-07-02', type: 'AUFSTOCKUNG', amount: '1000' }])
    expect(credits(base, '2028-01-01')).toEqual(['40.00'])
    // + 1000 × 4 % × 183/365 = 20,05 €
    expect(credits(more, '2028-01-01')).toEqual(['60.05'])
  })

  it('Zinsänderung gilt ab ihrem Datum', () => {
    const s = st('2027-01-01', [{ date: '2027-07-02', type: 'ZINSAENDERUNG', rate: '2' }])
    expect(dayOf(s, '2027-07-01').daily.toFixed(4)).toBe('0.1096')
    expect(dayOf(s, '2027-07-02').daily.toFixed(4)).toBe('0.0548')
    // 182 × 40/365 + 183 × 20/365 = 19,945… + 10,027… = 29,97 €
    expect(credits(s, '2028-01-01')).toEqual(['29.97'])
  })

  it('Gutschrift wird ab dem 1.1. mitverzinst', () => {
    const d = dayOf(st('2027-01-01'), '2028-01-01')
    expect(d.daily.mul(366).toFixed(2)).toBe('41.60') // 1040 × 4 %
  })
})

describe('parseBetrag', () => {
  it.each([
    ['1.000,50', '1000.5'],
    ['1000,5', '1000.5'],
    ['1000.50', '1000.5'],
    ['1.000', '1000'],
    ['4,25 %', '4.25'],
    ['1 234,56 €', '1234.56'],
  ])('%s → %s', (input, out) => expect(parseBetrag(input)).toBe(out))

  it.each(['abc', '-5', '0', '', '1,2,3', '10,005', '0,0000001'])('lehnt %s ab', (input) => expect(parseBetrag(input)).toBeNull())

  it('0 nur wenn erlaubt (Startkapital)', () => expect(parseBetrag('0', true)).toBe('0'))
})

import { parseState } from './storage'
describe('parseState', () => {
  it('macht aus einem v1-Backup ein Guthaben', () => {
    const s = parseState({ settings: { startDate: '2026-01-01', startCapital: '1000', rate: '4' }, events: [] })
    expect(s.loans).toHaveLength(1)
    expect(s.loans[0].name).toBe('Guthaben')
  })
  it('lehnt Buchungen vor dem Start ab', () => {
    expect(() =>
      parseState({ loans: [{ id: 'a', name: 'A', settings: { startDate: '2026-01-01', startCapital: '1', rate: '4' }, events: [{ id: 'e', date: '2025-01-01', type: 'AUFSTOCKUNG', amount: '5' }] }] }),
    ).toThrow(/Datum/)
  })
  it('lehnt kaputte Beträge ab', () => {
    expect(() => parseState({ loans: [{ id: 'a', name: 'A', settings: { startDate: '2026-01-01', startCapital: '-1', rate: '4' }, events: [] }] })).toThrow(/Startkapital/)
  })
})

describe('parseRate', () => {
  it.each([
    ['3,125', '3.125'],
    ['3.125', '3.125'],
    ['4,00 %', '4'],
    ['0', '0'],
  ])('%s → %s', (input, out) => expect(parseRate(input)).toBe(out))
  it.each(['', 'abc', '-1', '1.000,5', '4000'])('lehnt %s ab', (input) => expect(parseRate(input)).toBeNull())
  it('Anzeigen und wieder Einlesen verändert den Satz nicht', () => expect(parseRate(rateStr('3.125'))).toBe('3.125'))
})

describe('conflict', () => {
  const spaeter = { date: '2026-06-01', type: 'RUECKZAHLUNG', amount: '800' } as const
  it('meldet, wenn eine frühere Buchung eine spätere Rückzahlung unmöglich macht', () => {
    const before = st('2026-01-01', [spaeter])
    expect(conflict(before, st('2026-01-01', [spaeter, { date: '2026-03-01', type: 'RUECKZAHLUNG', amount: '500' }]))).toMatch(/01\.06\.2026/)
    expect(conflict(before, st('2026-01-01', [spaeter, { date: '2026-03-01', type: 'RUECKZAHLUNG', amount: '100' }]))).toBeUndefined()
    expect(conflict(before, st('2026-01-01', [spaeter], '500'))).toMatch(/01\.06\.2026/)
  })
  it('blockiert nicht wegen eines schon vorhandenen Fehlers', () => {
    const kaputt = st('2026-01-01', [spaeter], '500')
    expect(conflict(kaputt, st('2026-01-01', [spaeter, { date: '2026-07-01', type: 'AUFSTOCKUNG', amount: '10' }], '500'))).toBeUndefined()
  })
})

describe('yearSummary', () => {
  const s = st('2025-07-01', [
    { date: '2026-03-01', type: 'AUFSTOCKUNG', amount: '500' },
    { date: '2026-09-01', type: 'RUECKZAHLUNG', amount: '200' },
  ])
  it('erstes Jahr beginnt bei 0 mit dem Startbetrag', () => {
    const y = yearSummary(s, 2025, '2027-05-05')
    expect([y.from, y.to, y.opening.toFixed(2)]).toEqual(['2025-07-01', '2025-12-31', '0.00'])
    expect(y.entries.map((e) => e.kind)).toEqual(['START'])
    expect(y.interest.toFixed(2)).toBe('20.16') // 184 Tage × 1000 × 4 % / 365
  })
  it('Anfangsstand eines Jahres ist der Endstand des Vorjahres, die Gutschrift zählt nicht doppelt', () => {
    const [a, b] = [yearSummary(s, 2025, '2027-05-05'), yearSummary(s, 2026, '2027-05-05')]
    expect(b.opening.eq(a.closing)).toBe(true)
    expect(b.entries.map((e) => e.kind)).toEqual(['AUFSTOCKUNG', 'RUECKZAHLUNG'])
    expect(b.opening.add(300).add(b.interest).toFixed(2)).toBe(b.closing.toFixed(2))
    expect(b.interest.gt(50) && b.interest.lt(56)).toBe(true)
  })
  it('laufendes Jahr endet heute, spätere Buchungen fehlen', () => {
    const y = yearSummary(s, 2026, '2026-06-30')
    expect(y.to).toBe('2026-06-30')
    expect(y.entries.map((e) => e.kind)).toEqual(['AUFSTOCKUNG'])
  })
  it('nach der Endabrechnung bleibt 0, die Zinsen stimmen trotzdem', () => {
    const y = yearSummary(st('2027-01-01', [{ date: '2027-07-01', type: 'ENDABRECHNUNG' }]), 2027, '2028-01-01')
    expect([y.closing.toFixed(2), y.interest.toFixed(2)]).toEqual(['0.00', '19.84'])
  })
})
