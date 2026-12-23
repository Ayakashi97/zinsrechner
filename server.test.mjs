import { spawn } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'

// Runs the real server against a temporary data folder. Needs dist/ (npm test builds it first).
const PORT = 18099
const B = `http://localhost:${PORT}`
const dir = mkdtempSync(join(tmpdir(), 'zins-'))
const TOKEN = 'abcdefghijklmnopqrstuv'
const loan = (name, extra = {}) => ({ id: name, name, settings: { startDate: '2026-01-01', startCapital: '1000', rate: '4' }, events: [], ...extra })
let proc, cookie

const req = (path, opts = {}) => fetch(B + path, { ...opts, headers: { cookie, 'content-type': 'application/json', ...opts.headers } })
const get = async () => (await req('/api/state')).json()
const put = (loans, rev) => req('/api/state', { method: 'PUT', body: JSON.stringify({ state: { loans }, rev }) })

beforeAll(async () => {
  mkdirSync(join(dir, 'backups'))
  for (let i = 1; i <= 31; i++) writeFileSync(join(dir, 'backups', `2020-01-${String(i).padStart(2, '0')}.json`), '{"loans":[]}')
  proc = spawn('node', ['server.mjs'], { env: { ...process.env, DATA_DIR: dir, PORT, ADMIN_PASSWORD: 'pw' } })
  await new Promise((ok, fail) => {
    proc.stdout.once('data', ok)
    proc.once('exit', () => fail(new Error('Server startet nicht')))
  })
  const res = await fetch(`${B}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"password":"pw"}' })
  cookie = res.headers.get('set-cookie').split(';')[0]
})
afterAll(() => {
  proc.kill()
  rmSync(dir, { recursive: true })
})

it('ohne Anmeldung gibt es weder Daten noch Tageskopien', async () => {
  for (const path of ['/api/state', '/api/backups', '/api/backups?d=2020-01-31']) expect((await fetch(B + path)).status).toBe(401)
})

it('ein veralteter Stand überschreibt nichts', async () => {
  const start = await get()
  const first = await (await put([loan('A')], start.rev)).json()
  expect((await put([loan('A'), loan('B')], first.rev)).status).toBe(200)
  expect((await put([loan('A'), loan('C')], first.rev)).status).toBe(409)
  expect((await put([loan('A'), loan('C')])).status).toBe(409) // an old client sends no rev
  expect((await get()).state.loans.map((l) => l.name)).toEqual(['A', 'B'])
  // Same content again (reply got lost, client retries) is fine even with the old rev.
  expect((await put([loan('A'), loan('B')], first.rev)).status).toBe(200)
})

it('von gleichzeitigen Speicherungen gewinnt genau eine', async () => {
  const { rev } = await get()
  const codes = await Promise.all(['D', 'E', 'F'].map(async (n) => (await put([loan(n)], rev)).status))
  expect(codes.sort()).toEqual([200, 409, 409])
})

it('hebt pro Tag eine Kopie auf und behält 30', async () => {
  const today = new Date().toISOString().slice(0, 10)
  const { dates } = await (await req('/api/backups')).json()
  expect(dates).toHaveLength(30)
  expect(dates[0]).toBe(today)
  expect(readdirSync(join(dir, 'backups'))).not.toContain('2020-01-01.json')
  expect((await (await req(`/api/backups?d=${today}`)).json()).state.loans.map((l) => l.name)).toEqual(['A'])
  expect((await req('/api/backups?d=../state')).status).toBe(404)
})

it('die Teilen-Seite zeigt nur das eine Guthaben, ohne Notizen, komprimiert und nicht für Suchmaschinen', async () => {
  const { rev } = await get()
  await put([loan('Anna', { shareToken: TOKEN, events: [{ id: 'e', date: '2026-02-01', type: 'AUFSTOCKUNG', amount: '5', note: 'GEHEIM' }] }), loan('FREMD')], rev)
  const res = await fetch(`${B}/shared/?s=${TOKEN}`, { headers: { 'accept-encoding': 'gzip' } })
  const html = await res.text()
  expect(res.status).toBe(200)
  expect(res.headers.get('content-encoding')).toBe('gzip')
  expect(res.headers.get('x-robots-tag')).toBe('noindex')
  expect(html).toContain('"name":"Anna"')
  expect(html).not.toMatch(/GEHEIM|FREMD|abcdefghijklmnopqrstuv/)
  // One response is all a proxy lets through: nothing may be loaded separately.
  expect(html).not.toMatch(/<(?:script|link)[^>]*(?:src|href)="\./)
  for (const path of ['/shared/', '/shared/?s=falschfalschfalsch', '/shared/xyz', '/shared/api/state', '/shared/api/share', '/shared/index.html']) expect((await fetch(B + path)).status).toBe(404)
})
