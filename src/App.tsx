import { useEffect, useRef, useState, type ReactNode } from 'react'
import { conflict, type Loan, type LoanEvent } from './lib/zins'
import { heute } from './lib/format'
import { adopt, isCurrent, load, login, logout, parseLoan, refresh, save, type AppState, type LoadResult } from './lib/storage'
import { Icon, IconButton } from './components/ui'
import { LoanView, Overview, dayAt } from './components/LoanView'
import { BookingSheet } from './components/BookingSheet'
import { SettingsSheet } from './components/SettingsSheet'
import { ShareSheet } from './components/ShareSheet'
import { InfoSheet } from './components/InfoSheet'
import { NewLoanSheet } from './components/NewLoanSheet'
import { StartSheet } from './components/StartSheet'

export default function App() {
  // The server puts the shared balance into the page (only after checking the link's key).
  const shared = document.getElementById('share-data')?.textContent
  return shared ? <ShareView data={shared} /> : <Admin />
}

/** Calls back whenever the tab or app comes to the front again. */
function useOnReturn(callback: () => void) {
  const latest = useRef(callback)
  useEffect(() => {
    latest.current = callback
  })
  useEffect(() => {
    const on = () => document.visibilityState === 'visible' && latest.current()
    document.addEventListener('visibilitychange', on)
    window.addEventListener('focus', on)
    return () => {
      document.removeEventListener('visibilitychange', on)
      window.removeEventListener('focus', on)
    }
  }, [])
}

/** Selected date. Without an explicit choice it follows today, also in a tab left open overnight. */
function useStichtag() {
  const [today, setToday] = useState(heute)
  const [picked, setPicked] = useState<string | null>(null)
  useOnReturn(() => setToday(heute()))
  return { today, stichtag: picked ?? today, setStichtag: (d: string) => setPicked(d === today ? null : d) }
}

function Shell({ left, right, children }: { left: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh pb-16">
      <header className="sticky top-0 z-20 border-b border-sep bg-bar backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-14 max-w-[880px] items-center gap-1 px-2 sm:px-4">
          <div className="flex flex-1 items-center pl-2">{left}</div>
          {right}
        </div>
      </header>
      <main className="mx-auto max-w-[880px] px-4 sm:px-6">{children}</main>
    </div>
  )
}

const Center = ({ children }: { children: ReactNode }) => <div className="grid min-h-dvh place-items-center p-6 text-center text-sub text-ink2">{children}</div>

/* ---------- read-only view behind a share link ---------- */

function ShareView({ data }: { data: string }) {
  const { today, stichtag, setStichtag } = useStichtag()
  const [info, setInfo] = useState(false)
  const [loan] = useState(() => {
    try {
      return parseLoan(JSON.parse(data), 'Guthaben')
    } catch {
      return null
    }
  })
  if (!loan) return <Center>Dieses Guthaben konnte nicht gelesen werden.</Center>
  const day = dayAt(loan, stichtag)
  return (
    <Shell
      left={
        <div>
          <h1 className="text-body leading-tight font-semibold">{loan.name}</h1>
          <p className="text-foot text-ink2">Guthaben · nur Ansicht</p>
        </div>
      }
    >
      <LoanView loan={loan} today={today} stichtag={stichtag} setStichtag={setStichtag} onInfo={() => setInfo(true)} />
      {info && <InfoSheet capital={day?.capital} rate={day?.rate} date={stichtag} onClose={() => setInfo(false)} />}
    </Shell>
  )
}

/* ---------- admin ---------- */

function Admin() {
  const [res, setRes] = useState<LoadResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = () =>
    load().then(
      (r) => {
        if (r.status === 'ok') adopt(r.rev)
        setRes(r)
      },
      (e: Error) => setError(e.message),
    )
  useEffect(() => {
    reload()
  }, [])

  if (error) return <Center>{error}</Center>
  if (!res) return <Center>Wird geladen …</Center>
  if (res.status === 'nopassword')
    return <Center>Es ist noch kein Admin-Passwort gesetzt. Bitte in der Add-on-Konfiguration „password“ eintragen (lokal: ADMIN_PASSWORD) und neu starten.</Center>
  if (res.status === 'login') return <Login onDone={reload} />
  return <AdminApp initial={res.state} publicUrl={res.publicUrl} />
}

function Login({ onDone, hint }: { onDone: () => void; hint?: string }) {
  const [pw, setPw] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!pw || busy) return
    setBusy(true)
    const err = await login(pw).catch(() => 'Server nicht erreichbar.')
    setBusy(false)
    if (err) setError(err)
    else onDone()
  }
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <form
        className="w-full max-w-xs text-center"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <img src="./favicon.svg" alt="" className="mx-auto size-16 rounded-[14px]" />
        <h1 className="mt-4 text-title font-semibold">Zinsrechner</h1>
        {hint && <p className="mt-2 text-sub text-ink2">{hint}</p>}
        <div className="mt-6 flex items-center rounded-xl bg-surface py-1 pr-1 pl-4">
          <label htmlFor="pw" className="sr-only">
            Passwort
          </label>
          <input id="pw" type="password" autoFocus autoComplete="current-password" placeholder="Passwort" value={pw} onChange={(e) => setPw(e.target.value)} className="min-h-11 flex-1 bg-transparent outline-none" />
          <button type="submit" aria-label="Anmelden" title="Anmelden" disabled={!pw || busy} className="grid size-9 place-items-center rounded-full bg-accent text-white disabled:opacity-35">
            <Icon name="arrow" className="size-5" />
          </button>
        </div>
        <p role="alert" className="mt-3 min-h-5 text-foot text-danger">
          {error}
        </p>
      </form>
    </div>
  )
}

type Modal = { kind: 'booking'; event?: LoanEvent } | { kind: 'settings' } | { kind: 'share' } | { kind: 'info' } | { kind: 'new' } | { kind: 'start' } | null
type View = 'all' | string // loan id

const withoutEvent = (l: Loan, id: string): Loan => ({ ...l, events: l.events.filter((e) => e.id !== id) })

function AdminApp({ initial, publicUrl }: { initial: AppState; publicUrl: string }) {
  const { today, stichtag, setStichtag } = useStichtag()
  const [state, setState] = useState(initial)
  const [view, setView] = useState<View>(initial.loans.length === 1 ? initial.loans[0].id : 'all')
  const [modal, setModal] = useState<Modal>(null)
  const [notice, setNotice] = useState<{ text: string; retry?: boolean } | null>(null)
  const [needLogin, setNeedLogin] = useState(false)

  const takeOver = (fresh: { state: AppState; rev: string }) => {
    adopt(fresh.rev)
    synced.current = fresh.state
    setState(fresh.state)
  }

  const persist = async (s: AppState) => {
    const r = await save(s)
    if (r.status === 'ok') return setNotice(null)
    if (r.status === 'login') return setNeedLogin(true)
    if (r.status === 'error') return setNotice({ text: `${r.message} Deine letzte Änderung ist noch nicht gespeichert.`, retry: true })
    // Another device saved in the meantime: take its state instead of overwriting it.
    const fresh = await load().catch(() => null)
    if (fresh?.status !== 'ok') return setNotice({ text: 'Der Stand wurde auf einem anderen Gerät geändert und konnte nicht geladen werden.', retry: true })
    takeOver(fresh)
    setModal(null)
    setNotice({ text: 'Auf einem anderen Gerät wurde inzwischen etwas geändert. Der neue Stand ist geladen. Bitte trage deine letzte Änderung noch einmal ein.' })
  }

  // Every change is a discrete commit (✓ or leaving a field), so save it right away; skip what came from the server.
  const synced = useRef(initial)
  const latest = useRef(state)
  useEffect(() => {
    latest.current = state
    if (state !== synced.current) persist(state)
  }, [state])

  // Back in front: show what other devices changed meanwhile. Never while something is being
  // entered or still unsaved; then the check on saving takes over.
  useOnReturn(async () => {
    if (modal || notice?.retry || needLogin) return
    const before = latest.current
    const fresh = await refresh().catch(() => null)
    if (fresh?.status === 'ok' && !isCurrent(fresh.rev) && latest.current === before) takeOver(fresh)
  })

  if (needLogin)
    return (
      <Login
        hint="Deine Sitzung ist abgelaufen. Nach dem Anmelden wird deine letzte Änderung gespeichert."
        onDone={() => {
          setNeedLogin(false)
          persist(state)
        }}
      />
    )

  const loan = state.loans.find((l) => l.id === view)
  const shown: View = loan ? loan.id : state.loans.length === 1 ? state.loans[0].id : 'all'
  const current = loan ?? (shown !== 'all' ? state.loans[0] : undefined)
  const close = () => setModal(null)
  const updateLoan = (l: Loan) => setState((s) => ({ loans: s.loans.map((x) => (x.id === l.id ? l : x)) }))
  const day = current ? dayAt(current, stichtag) : undefined

  return (
    <Shell
      left={<LoanSwitcher loans={state.loans} value={shown} onChange={setView} onNew={() => setModal({ kind: 'new' })} />}
      right={
        <>
          {current && <IconButton icon="share" label="Teilen" onClick={() => setModal({ kind: 'share' })} />}
          <IconButton icon="gear" label="Einstellungen" onClick={() => setModal({ kind: 'settings' })} />
          {current && <IconButton icon="plus" label="Neue Buchung" variant="filled" onClick={() => setModal({ kind: 'booking' })} />}
        </>
      }
    >
      {notice && (
        <div role="alert" className="sticky top-16 z-10 mt-4 flex items-center gap-3 rounded-xl bg-surface py-2 pr-2 pl-4 text-sub text-danger">
          <p className="flex-1">{notice.text}</p>
          {notice.retry ? (
            <button type="button" onClick={() => persist(state)} className="min-h-11 shrink-0 px-2 font-semibold text-accent">
              Erneut versuchen
            </button>
          ) : (
            <IconButton icon="xmark" label="Hinweis schließen" onClick={() => setNotice(null)} />
          )}
        </div>
      )}

      {state.loans.length === 0 ? (
        <div className="mx-auto max-w-sm pt-24 text-center">
          <h2 className="text-large leading-tight font-bold">Noch kein Guthaben</h2>
          <p className="mt-2 text-sub text-ink2">Lege für jede Person ein eigenes Guthaben an.</p>
          <button type="button" onClick={() => setModal({ kind: 'new' })} className="mt-8 inline-flex min-h-12 items-center gap-2 rounded-full bg-accent px-6 font-semibold text-white">
            <Icon name="plus" className="size-5" />
            Guthaben anlegen
          </button>
        </div>
      ) : current ? (
        <LoanView
          loan={current}
          today={today}
          stichtag={stichtag}
          setStichtag={setStichtag}
          onInfo={() => setModal({ kind: 'info' })}
          actions={{
            onEdit: (event) => setModal({ kind: 'booking', event }),
            onDelete: (id) => updateLoan(withoutEvent(current, id)),
            deleteWarning: (id) => conflict(current, withoutEvent(current, id)),
            onEditStart: () => setModal({ kind: 'start' }),
          }}
        />
      ) : (
        <Overview loans={state.loans} today={today} stichtag={stichtag} setStichtag={setStichtag} onInfo={() => setModal({ kind: 'info' })} onOpen={setView} />
      )}

      {modal?.kind === 'booking' && current && (
        <BookingSheet
          key={modal.event?.id ?? 'neu'}
          event={modal.event}
          state={current}
          today={today}
          onClose={close}
          onSave={(ev) => {
            updateLoan({ ...current, events: current.events.some((e) => e.id === ev.id) ? current.events.map((e) => (e.id === ev.id ? ev : e)) : [...current.events, ev] })
            close()
          }}
          onDelete={(id) => {
            updateLoan(withoutEvent(current, id))
            close()
          }}
        />
      )}
      {modal?.kind === 'settings' && (
        <SettingsSheet
          loan={current}
          state={state}
          setState={setState}
          onAdded={setView}
          onClose={close}
          onLogout={() => logout().finally(() => location.reload())}
        />
      )}
      {modal?.kind === 'start' && current && (
        <StartSheet
          loan={current}
          onClose={close}
          onSave={(settings) => {
            updateLoan({ ...current, settings })
            close()
          }}
        />
      )}
      {modal?.kind === 'share' && current && <ShareSheet loan={current} publicUrl={publicUrl} setToken={(t) => updateLoan({ ...current, shareToken: t })} onClose={close} />}
      {modal?.kind === 'info' && <InfoSheet capital={day?.capital} rate={day?.rate} date={stichtag} onClose={close} />}
      {modal?.kind === 'new' && (
        <NewLoanSheet
          today={today}
          onClose={close}
          onCreate={(l) => {
            setState((s) => ({ loans: [...s.loans, l] }))
            setView(l.id)
            close()
          }}
        />
      )}
    </Shell>
  )
}

/** Pill with the current loan's name; a native <select> on top gives the system picker. */
function LoanSwitcher({ loans, value, onChange, onNew }: { loans: Loan[]; value: View; onChange: (v: View) => void; onNew: () => void }) {
  if (loans.length === 0) return <h1 className="text-body font-semibold">Zinsrechner</h1>
  const label = value === 'all' ? 'Alle Guthaben' : (loans.find((l) => l.id === value)?.name ?? '')
  return (
    <span className="relative inline-flex">
      <span aria-hidden className="flex min-h-9 max-w-[52vw] items-center gap-1 rounded-full bg-fill px-3.5 font-semibold sm:max-w-xs">
        <span className="truncate">{label}</span>
        <Icon name="down" className="size-4 shrink-0 text-ink2" />
      </span>
      <select
        aria-label="Guthaben wählen"
        value={value}
        onChange={(e) => (e.target.value === '__new' ? onNew() : onChange(e.target.value))}
        className="absolute inset-0 cursor-pointer appearance-none opacity-0"
      >
        {loans.length > 1 && <option value="all">Alle Guthaben</option>}
        {loans.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
        <option value="__new">Neues Guthaben …</option>
      </select>
    </span>
  )
}
