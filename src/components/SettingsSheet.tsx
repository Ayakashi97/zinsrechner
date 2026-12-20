import { useRef, useState } from 'react'
import { sampleLoan, type Loan } from '../lib/zins'
import { heute, isISODate, num2, parseBetrag } from '../lib/format'
import { parseState, randomId, type AppState } from '../lib/storage'
import { Group, Row, Sheet } from './ui'

/** Text field that shows a German formatted number and commits on blur. */
function DecimalField({ id, value, onCommit, suffix }: { id: string; value: string; onCommit: (v: string) => void; suffix: string }) {
  const [text, setText] = useState<string | null>(null)
  const bad = text !== null && parseBetrag(text, true) === null
  return (
    <span className="flex items-baseline gap-1">
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        value={text ?? num2(value)}
        onFocus={() => setText(num2(value))}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const p = text === null ? null : parseBetrag(text, true)
          if (p !== null) onCommit(p)
          setText(null)
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        aria-invalid={bad}
        className={`num w-28 bg-transparent text-right outline-none ${bad ? 'text-danger' : 'text-ink2'}`}
      />
      <span className="text-ink2">{suffix}</span>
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
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [name, setName] = useState(loan?.name ?? '')

  const update = (patch: Partial<Loan>) => loan && setState({ loans: state.loans.map((l) => (l.id === loan.id ? { ...l, ...patch } : l)) })
  const setSettings = (patch: Partial<Loan['settings']>) => loan && update({ settings: { ...loan.settings, ...patch } })
  const earliest = loan?.events.reduce((m, e) => (e.date < m ? e.date : m), '9999-12-31') ?? '9999-12-31'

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
      if (!confirm(`Backup mit ${n} Darlehen laden? Alle aktuellen Daten werden dabei ersetzt.`)) return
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
          <Group title="Darlehen">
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
              <DecimalField id="s-cap" value={loan.settings.startCapital} suffix="€" onCommit={(v) => setSettings({ startCapital: v })} />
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
                  setMsg(null)
                  setSettings({ startDate: v })
                }}
                className="text-ink2"
              />
            </Row>
            <Row>
              <label htmlFor="s-rate" className="flex-1">
                Zinssatz
              </label>
              <DecimalField id="s-rate" value={loan.settings.rate} suffix="% p. a." onCommit={(v) => setSettings({ rate: v })} />
            </Row>
          </Group>
          <Group>
            {confirmDelete ? (
              <Row className="justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setState({ loans: state.loans.filter((l) => l.id !== loan.id) })
                    onClose()
                  }}
                  className="min-h-6 font-semibold text-danger"
                >
                  „{loan.name}“ endgültig löschen
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="min-h-6 text-accent">
                  Behalten
                </button>
              </Row>
            ) : (
              <Row>
                <button type="button" onClick={() => setConfirmDelete(true)} className="min-h-6 text-danger">
                  Darlehen löschen …
                </button>
              </Row>
            )}
          </Group>
        </>
      )}

      <Group title="Daten" footer="Das Backup enthält alle Darlehen. Gespeichert wird automatisch auf dem Server.">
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
            Beispiel-Darlehen hinzufügen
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
    </Sheet>
  )
}
