import Decimal from 'decimal.js'
import { isISODate } from './format'
import type { EventType, Loan, LoanEvent } from './zins'

export interface AppState {
  loans: Loan[]
}

const TYPES: EventType[] = ['AUFSTOCKUNG', 'RUECKZAHLUNG', 'ZINSAENDERUNG', 'ENDABRECHNUNG']

const isDec = (v: unknown, allowZero = false): v is string => {
  if (typeof v !== 'string' || !/^\d+(\.\d+)?$/.test(v)) return false
  const d = new Decimal(v)
  return allowZero ? d.gte(0) : d.gt(0)
}
const fail = (msg: string): never => {
  throw new Error(`Ungültige Daten: ${msg}`)
}

export function parseLoan(raw: unknown, where: string): Loan {
  if (!raw || typeof raw !== 'object') fail(where)
  const { id, name, shareToken, settings: s, events } = raw as Record<string, unknown>
  if (typeof id !== 'string' || !id) fail(`${where}: ID`)
  if (typeof name !== 'string' || !name.trim()) fail(`${where}: Name`)
  if (shareToken !== undefined && (typeof shareToken !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(shareToken))) fail(`${where}: Teilen-Link`)
  if (!s || typeof s !== 'object') fail(`${where}: Einstellungen`)
  const { startDate, startCapital, rate } = s as Record<string, unknown>
  if (!isISODate(startDate)) fail(`${where}: Startdatum`)
  if (!isDec(startCapital, true)) fail(`${where}: Startkapital`)
  if (!isDec(rate, true)) fail(`${where}: Zinssatz`)
  if (!Array.isArray(events)) fail(`${where}: Buchungen`)
  const ids = new Set<string>()
  const evs = (events as unknown[]).map((e, i): LoanEvent => {
    const w = `${where}, Buchung ${i + 1}`
    if (!e || typeof e !== 'object') fail(w)
    const { id: eid, date, type, amount, rate: r, note } = e as Record<string, unknown>
    if (typeof eid !== 'string' || !eid || ids.has(eid)) fail(`${w}: ID`)
    ids.add(eid as string)
    if (!isISODate(date) || (date as string) < (startDate as string)) fail(`${w}: Datum`)
    if (!TYPES.includes(type as EventType)) fail(`${w}: Typ`)
    if ((type === 'AUFSTOCKUNG' || type === 'RUECKZAHLUNG') && !isDec(amount)) fail(`${w}: Betrag`)
    if (type === 'ZINSAENDERUNG' && !isDec(r, true)) fail(`${w}: Zinssatz`)
    if (note !== undefined && typeof note !== 'string') fail(`${w}: Notiz`)
    return {
      id: eid as string,
      date: date as string,
      type: type as EventType,
      ...(typeof amount === 'string' && { amount }),
      ...(typeof r === 'string' && { rate: r }),
      ...(note ? { note: (note as string).slice(0, 500) } : {}),
    }
  })
  return {
    id: id as string,
    name: (name as string).trim().slice(0, 60),
    ...(shareToken ? { shareToken: shareToken as string } : {}),
    settings: { startDate: startDate as string, startCapital: startCapital as string, rate: rate as string },
    events: evs,
  }
}

/** Trust boundary for import and server data. Accepts v1 backups (one loan at top level). */
export function parseState(raw: unknown): AppState {
  if (!raw || typeof raw !== 'object') fail('kein Objekt')
  const r = raw as Record<string, unknown>
  if (!('loans' in r) && 'settings' in r) return { loans: [parseLoan({ id: 'v1', name: 'Guthaben', ...r }, 'Guthaben')] }
  if (!Array.isArray(r.loans)) fail('Guthaben fehlen')
  const loans = (r.loans as unknown[]).map((l, i) => parseLoan(l, `Guthaben ${i + 1}`))
  if (new Set(loans.map((l) => l.id)).size !== loans.length) fail('doppelte Guthaben-ID')
  return { loans }
}

/** Random id/token from getRandomValues (randomUUID needs HTTPS, the LAN address is plain HTTP). */
export const randomId = (bytes = 9) =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

export type LoadResult = { status: 'ok'; state: AppState; publicUrl: string } | { status: 'login' } | { status: 'nopassword' }

const jsonOrNull = async (res: Response) => (res.headers.get('content-type')?.includes('application/json') ? res.json() : null)

/** Revision of the state this tab last loaded or saved; the server rejects saves based on an older one. */
let rev = ''

export async function load(): Promise<LoadResult> {
  const res = await fetch('api/state', { cache: 'no-store' })
  const body = await jsonOrNull(res)
  if (res.status === 401) return { status: 'login' }
  if (res.status === 503) return { status: 'nopassword' }
  if (!res.ok || !body || !('state' in body)) throw new Error('Server nicht erreichbar. Läuft server.mjs?')
  rev = body.rev
  return { status: 'ok', state: body.state === null ? { loans: [] } : parseState(body.state), publicUrl: body.publicUrl ?? '' }
}

export type SaveResult = { status: 'ok' | 'login' | 'conflict' } | { status: 'error'; message: string }
let saving: Promise<unknown> = Promise.resolve()

/**
 * Saves right away, in order; keepalive lets the last save finish even if the tab is closed.
 * The same check as on load runs first: a value that could not be loaded again must never be stored.
 */
export function save(state: AppState): Promise<SaveResult> {
  const run = saving.then(async (): Promise<SaveResult> => {
    let body: string
    try {
      body = JSON.stringify({ state: parseState(state), rev })
    } catch (e) {
      return { status: 'error', message: (e as Error).message }
    }
    try {
      const res = await fetch('api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body, keepalive: body.length < 60000 })
      if (res.status === 401) return { status: 'login' }
      if (res.status === 409) return { status: 'conflict' }
      if (!res.ok) return { status: 'error', message: `Der Server meldet einen Fehler (${res.status}).` }
      rev = (await res.json()).rev
      return { status: 'ok' }
    } catch {
      return { status: 'error', message: 'Der Server ist gerade nicht erreichbar.' }
    }
  })
  saving = run
  return run
}

/** Days with a copy the server kept, newest first. */
export async function backupDates(): Promise<string[]> {
  const res = await fetch('api/backups', { cache: 'no-store' })
  return res.ok ? (await res.json()).dates : []
}

export async function loadBackup(date: string): Promise<AppState> {
  const res = await fetch(`api/backups?d=${date}`, { cache: 'no-store' })
  if (!res.ok) throw new Error(`Der Stand konnte nicht geladen werden (${res.status}).`)
  return parseState((await res.json()).state)
}

export async function login(password: string): Promise<string | null> {
  const res = await fetch('api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) })
  if (res.ok) return null
  const body = await jsonOrNull(res)
  return body?.error === 'nopassword' ? 'Kein Passwort konfiguriert.' : (body?.error ?? `Fehler ${res.status}`)
}

export const logout = () => fetch('api/logout', { method: 'POST' })

export async function loadShare(token: string): Promise<Loan> {
  const res = await fetch(`api/share?t=${encodeURIComponent(token)}`, { cache: 'no-store' })
  const body = await jsonOrNull(res)
  if (!res.ok) throw new Error(res.status === 404 ? 'Dieser Link wurde beendet oder durch einen neuen ersetzt. Bitte die Person, die ihn dir geschickt hat, um einen neuen Link.' : 'Das Guthaben konnte gerade nicht geladen werden. Bitte später erneut versuchen.')
  return parseLoan(body?.loan, 'Guthaben')
}
