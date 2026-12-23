import { useEffect, useRef, useState } from 'react'
import { conflict, sampleLoan, type Loan } from '../lib/zins'
import { datum, heute, isISODate, num2, parseBetrag, parseRate, rateStr } from '../lib/format'
import { backupDates, loadBackup, parseState, randomId, type AppState } from '../lib/storage'
import { Group, Row, Sheet, useConfirm } from './ui'

/** Text field for an amount or a rate; commits on blur, but only if the text was really changed. */
function DecimalField({ id, value, onCommit, rate }: { id: string; value: string; onCommit: (v: string) => void; rate?: boolean }) {
  const [text, setText] = useState<string | null>(null)
  const shown = rate ? rateStr(value) : num2(value)
  const parsed = text === null ? null : rate ? parseRate(text) : parseBetrag(text, true)
  const bad = text !== null && parsed === null
  return (
    <span className="flex items-baseline gap-1">
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={text ?? shown}
        onFocus={() => setText(shown)}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (parsed !== null && text !== shown) onCommit(parsed)
          setText(null)
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        aria-invalid={bad}
        className={`num w-28 bg-transparent text-right outline-none ${bad ? 'text-danger' : 'text-ink2'}`}
      />
      <span className="text-ink2">{rate ? '% p. a.' : '€'}</span>
    </span>
  )
}

export function SettingsSheet({
  loan,
  state,
  setState,
  onAdded,
  onLogout,
  onClose,
}: {
  loan?: Loan
  state: AppState
  setState: (s: AppState) => void
  onAdded: (id: string) => void
  onLogout: () => void
  onClose: () => void
}) {
  const file = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null)
  const [confirmDialog, ask] = useConfirm()
  const [name, setName] = useState(loan?.name ?? '')

  const update = (patch: Partial<Loan>) => loan && setState({ loans: state.loans.map((l) => (l.id === loan.id ? { ...l, ...patch } : l)) })
  const setSettings = (patch: Partial<Loan['settings']>) => {
    if (!loan) return
    const settings = { ...loan.settings, ...patch }
    const broken = conflict(loan, { ...loan, settings })
    setMsg(broken ? { text: `Nicht geändert. ${broken}`, bad: true } : null)
    if (!broken) update({ settings })
  }
  const earliest = loan?.events.reduce((m, e) => (e.date < m ? e.date : m), '9999-12-31') ?? '9999-12-31'

  const [dates, setDates] = useState<string[]>([])
  useEffect(() => {
    backupDates().then(setDates, () => {}) // no list, no row; everything else still works
  }, [])
  const restore = async (date: string) => {
    try {
      const next = await loadBackup(date)
      const ok = await ask({ title: `Stand vom ${datum(date)} laden?`, message: `${next.loans.length} Guthaben, Stand vor der ersten Änderung an diesem Tag, samt den Teilen-Links von damals. Alle aktuellen Daten werden ersetzt.`, confirmLabel: 'Ersetzen', danger: true })
      if (!ok) return
      setState(next)
      onClose()
    } catch (e) {
      setMsg({ text: (e as Error).message, bad: true })
    }
  }

  const exportJson = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: `zinsrechner-backup-${heute()}.json` }).click()
    URL.revokeObjectURL(url)
    setMsg({ text: 'Backup wurde heruntergeladen.' })
  }
  const importJson = async (f: File) => {
    try {
      const next = parseState(JSON.parse(await f.text()))
      const n = next.loans.length
      const ok = await ask({ title: 'Backup laden?', message: `Das Backup enthält ${n} Guthaben. Alle aktuellen Daten werden dabei ersetzt.`, confirmLabel: 'Ersetzen', danger: true })
      if (!ok) return
      setState(next)
      onClose()
    } catch (e) {
      setMsg({ text: e instanceof SyntaxError ? 'Die Datei ist kein gültiges JSON.' : (e as Error).message, bad: true })
    }
  }

  return (
    <Sheet title="Einstellungen" onClose={onClose}>
      {loan && (
        <>
          <Group title="Guthaben">
            <Row>
              <label htmlFor="s-name" className="flex-1">
                Name
              </label>
              <input
                id="s-name"
                value={name}
                maxLength={60}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => (name.trim() ? update({ name: name.trim() }) : setName(loan.name))}
                className="w-40 bg-transparent text-right text-ink2 outline-none"
              />
            </Row>
            <Row>
              <label htmlFor="s-cap" className="flex-1">
                Startkapital
              </label>
              <DecimalField id="s-cap" value={loan.settings.startCapital} onCommit={(v) => setSettings({ startCapital: v })} />
            </Row>
            <Row>
              <label htmlFor="s-date" className="flex-1">
                Startdatum
              </label>
              <input
                id="s-date"
                type="date"
                value={loan.settings.startDate}
                max={earliest === '9999-12-31' ? undefined : earliest}
                onChange={(e) => {
                  const v = e.target.value
                  if (!isISODate(v)) return
                  if (v > earliest) return setMsg({ text: 'Das Startdatum kann nicht nach der ersten Buchung liegen.', bad: true })
                  setSettings({ startDate: v })
                }}
                className="text-ink2"
              />
            </Row>
            <Row>
              <label htmlFor="s-rate" className="flex-1">
                Zinssatz
              </label>
              <DecimalField id="s-rate" rate value={loan.settings.rate} onCommit={(v) => setSettings({ rate: v })} />
            </Row>
          </Group>
          <Group>
            <Row>
              <button
                type="button"
                onClick={async () => {
                  const ok = await ask({ title: `„${loan.name}“ löschen?`, message: 'Das Guthaben mit allen Buchungen wird gelöscht, ein Teilen-Link funktioniert dann nicht mehr. Das lässt sich nicht rückgängig machen.', confirmLabel: 'Löschen', danger: true })
                  if (!ok) return
                  setState({ loans: state.loans.filter((l) => l.id !== loan.id) })
                  onClose()
                }}
                className="min-h-6 text-danger"
              >
                Guthaben löschen …
              </button>
            </Row>
          </Group>
        </>
      )}

      <Group title="Daten" footer="Das Backup enthält alle Guthaben. Gespeichert wird automatisch auf dem Server.">
        <Row>
          <button type="button" onClick={exportJson} className="min-h-6 text-accent">
            Backup exportieren
          </button>
        </Row>
        <Row>
          <button type="button" onClick={() => file.current?.click()} className="min-h-6 text-accent">
            Backup importieren …
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) importJson(f)
            }}
          />
        </Row>
        {dates.length > 0 && (
          <Row className="relative">
            <span aria-hidden className="text-accent">
              Früheren Stand laden …
            </span>
            <select aria-label="Früheren Stand laden" value="" onChange={(e) => restore(e.target.value)} className="absolute inset-0 cursor-pointer appearance-none opacity-0">
              <option value="" disabled>
                Tag wählen
              </option>
              {dates.map((d) => (
                <option key={d} value={d}>
                  {datum(d)}
                </option>
              ))}
            </select>
          </Row>
        )}
        <Row>
          <button
            type="button"
            onClick={() => {
              const l = sampleLoan(randomId())
              setState({ loans: [...state.loans, l] })
              onAdded(l.id)
              onClose()
            }}
            className="min-h-6 text-accent"
          >
            Beispiel-Guthaben hinzufügen
          </button>
        </Row>
      </Group>
      {msg && (
        <p role="status" className={`mt-2 px-4 text-foot ${msg.bad ? 'text-danger' : 'text-ink2'}`}>
          {msg.text}
        </p>
      )}

      <Group>
        <Row>
          <button type="button" onClick={onLogout} className="min-h-6 text-danger">
            Abmelden
          </button>
        </Row>
      </Group>
      {confirmDialog}
    </Sheet>
  )
}
