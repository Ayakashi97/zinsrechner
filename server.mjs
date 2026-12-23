// Zinsrechner server: serves dist/, stores state in $DATA_DIR/state.json, one admin password,
// read-only share links per loan. No dependencies.
import { createServer } from 'node:http'
import { copyFile, readFile, readdir, rename, rm, mkdir, writeFile } from 'node:fs/promises'
import { constants, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHmac, randomBytes, timingSafeEqual, createHash } from 'node:crypto'
import { join, normalize, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), 'dist')
const DATA_DIR = process.env.DATA_DIR ?? './data'
const FILE = join(DATA_DIR, 'state.json')
const BACKUPS = join(DATA_DIR, 'backups')
const KEEP_BACKUPS = 30
const PORT = +(process.env.PORT ?? 8099)
const MAX_BODY = 1024 * 1024
const SESSION_DAYS = 30

// Home Assistant writes the add-on options to /data/options.json; env vars win for local use.
let options = {}
try {
  options = JSON.parse(readFileSync(join(DATA_DIR, 'options.json'), 'utf8'))
} catch {}
const PASSWORD = process.env.ADMIN_PASSWORD ?? options.password ?? ''
let PUBLIC_URL = (process.env.PUBLIC_URL || options.public_url || '').trim().replace(/\/+$/, '')
if (PUBLIC_URL && !/^https?:\/\/[^\s/]+/.test(PUBLIC_URL)) {
  console.warn(`WARNUNG: public_url "${PUBLIC_URL}" ist keine gültige Adresse (erwartet z. B. https://zins.example.com) und wird ignoriert.`)
  PUBLIC_URL = ''
}

mkdirSync(DATA_DIR, { recursive: true })
let secret
try {
  secret = readFileSync(join(DATA_DIR, 'secret'), 'utf8').trim()
} catch {
  secret = randomBytes(32).toString('hex')
  writeFileSync(join(DATA_DIR, 'secret'), secret, { mode: 0o600 })
}
// Signing key includes the password, so changing it signs everyone out.
const KEY = createHmac('sha256', secret).update(PASSWORD).digest()

const sha = (s) => createHash('sha256').update(String(s)).digest()
const sign = (exp) => createHmac('sha256', KEY).update(String(exp)).digest('base64url')
const makeSession = () => {
  const exp = Date.now() + SESSION_DAYS * 86400000
  return `${exp}.${sign(exp)}`
}
const validSession = (req) => {
  const m = /(?:^|;\s*)zr_session=([^;]+)/.exec(req.headers.cookie ?? '')
  if (!m || !PASSWORD) return false
  const [exp, sig] = m[1].split('.')
  if (!exp || !sig || +exp < Date.now()) return false
  const want = Buffer.from(sign(exp))
  const got = Buffer.from(sig)
  return got.length === want.length && timingSafeEqual(got, want)
}
const isHttps = (req) => req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https'
const cookie = (req, value, maxAge) =>
  `zr_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`

// Login throttle: at most 10 failures per 15 minutes, globally (behind a tunnel all IPs look the same).
// shortcut: anyone with the URL can keep the admin locked out by failing on purpose; upgrade to per-IP limits (CF-Connecting-IP) if that ever happens.
let failures = []
const throttled = () => {
  failures = failures.filter((t) => t > Date.now() - 15 * 60000)
  return failures.length >= 10
}

const SEC_HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex', // a share link posted somewhere must not end up in search results
  'content-security-policy': "frame-ancestors 'self'",
}
const json = (res, code, body, extra = {}) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...SEC_HEADERS, ...extra })
  res.end(JSON.stringify(body))
}
/** Sends text, gzipped when the client takes it. */
async function sendText(req, res, headers, body) {
  const zip = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')
  const data = zip ? await promisify(gzip)(body) : body
  res.writeHead(200, { ...headers, vary: 'accept-encoding', ...(zip && { 'content-encoding': 'gzip' }), ...SEC_HEADERS })
  res.end(data)
}
async function readBody(req) {
  if (!req.headers['content-type']?.includes('application/json')) throw Object.assign(new Error('JSON erwartet'), { code: 415 })
  let size = 0
  const chunks = []
  for await (const c of req) {
    size += c.length
    if (size > MAX_BODY) throw Object.assign(new Error('zu groß'), { code: 413 })
    chunks.push(c)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw Object.assign(new Error('kein gültiges JSON'), { code: 400 })
  }
}
let writeQueue = Promise.resolve()
/** Read-only view of a loan: no notes, no token. */
const publicLoan = ({ name, settings, events }) => ({ id: 'share', name, settings, events: events.map(({ note: _n, ...e }) => e) })

/**
 * The whole share page in one response: JS, CSS, icon and the loan data inlined, so it works
 * even when a proxy in front only lets the exact /shared/ path through.
 */
async function sharePage(req, res, loan) {
  const read = (rel) => readFile(join(ROOT, rel), 'utf8')
  let html = await read('index.html')
  const js = /<script[^>]*src="\.\/([^"]+)"[^>]*><\/script>/.exec(html)
  const css = /<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/.exec(html)
  // Function replacers: the bundle contains "$" sequences that a string replacement would expand.
  if (js) {
    const code = (await read(js[1])).replace(/<\/script/gi, '<\\/script')
    html = html.replace(js[0], () => `<script type="module">${code}</script>`)
  }
  if (css) {
    const style = await read(css[1])
    html = html.replace(css[0], () => `<style>${style}</style>`)
  }
  const icon = Buffer.from(await read('favicon.svg')).toString('base64')
  html = html.replace('href="./favicon.svg"', () => `href="data:image/svg+xml;base64,${icon}"`)
  const data = JSON.stringify(publicLoan(loan)).replace(/</g, '\\u003c')
  html = html.replace('</head>', () => `<script id="share-data" type="application/json">${data}</script></head>`)
  await sendText(req, res, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }, html)
}

/** The loan behind a share token, or null. */
async function findShared(t) {
  if (typeof t !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(t)) return null
  return (await readState())?.loans?.find((l) => l.shareToken === t) ?? null
}
/** Content of state.json, or null before the first save. */
async function readRaw() {
  try {
    return await readFile(FILE, 'utf8')
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
}
const readState = async () => JSON.parse((await readRaw()) ?? 'null')
/** Identifies a saved state, so a client with an outdated copy can be told apart. */
const revOf = (raw) => (raw === null ? '' : sha(raw).toString('hex'))

/** Before the first change of a day, keep a copy of the state as it was. */
async function backupToday() {
  await mkdir(BACKUPS, { recursive: true })
  try {
    await copyFile(FILE, join(BACKUPS, `${new Date().toISOString().slice(0, 10)}.json`), constants.COPYFILE_EXCL)
  } catch (e) {
    if (e.code === 'EEXIST' || e.code === 'ENOENT') return // already done today, or nothing saved yet
    throw e
  }
  for (const old of (await backupDates()).slice(KEEP_BACKUPS)) await rm(join(BACKUPS, `${old}.json`))
}
/** Dates (YYYY-MM-DD) with a copy, newest first. */
async function backupDates() {
  const files = await readdir(BACKUPS).catch(() => [])
  return files.filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 10)).sort().reverse()
}

async function api(req, res, path, url) {
  if (path === '/api/login' && req.method === 'POST') {
    if (!PASSWORD) return json(res, 503, { error: 'nopassword' })
    if (throttled()) return json(res, 429, { error: 'Zu viele Versuche. Bitte in 15 Minuten erneut versuchen.' })
    // Count the attempt before any await, so parallel requests can't all slip past the check.
    const attempt = Date.now() + Math.random()
    failures.push(attempt)
    const { password } = await readBody(req)
    if (typeof password === 'string' && timingSafeEqual(sha(password), sha(PASSWORD))) {
      failures = []
      return json(res, 200, { ok: true }, { 'set-cookie': cookie(req, makeSession(), SESSION_DAYS * 86400) })
    }
    await new Promise((r) => setTimeout(r, 500))
    return json(res, 401, { error: 'Falsches Passwort.' })
  }

  if (path === '/api/logout' && req.method === 'POST') return json(res, 200, { ok: true }, { 'set-cookie': cookie(req, '', 0) })

  if (path === '/api/share' && req.method === 'GET') {
    const loan = await findShared(url.searchParams.get('t'))
    if (!loan) return json(res, 404, { error: 'Dieser Link ist nicht (mehr) gültig.' })
    return json(res, 200, { loan: publicLoan(loan) })
  }

  if (path === '/api/state') {
    if (!PASSWORD) return json(res, 503, { error: 'nopassword' })
    if (!validSession(req)) return json(res, 401, { error: 'login' })
    if (req.method === 'GET') {
      const raw = await readRaw()
      return json(res, 200, { state: JSON.parse(raw ?? 'null'), rev: revOf(raw), publicUrl: PUBLIC_URL })
    }
    if (req.method === 'PUT') {
      const body = await readBody(req)
      if (!body || typeof body !== 'object' || !body.state || !Array.isArray(body.state.loans)) return json(res, 400, { error: 'erwartet { state: { loans } }' })
      // Writes run one after another (overlapping saves would interleave in the tmp file),
      // and atomically, so a power cut never leaves a half-written state.json.
      const next = JSON.stringify(body.state, null, 2)
      const run = writeQueue.then(async () => {
        const raw = await readRaw()
        if (raw === next) return // a retry after a lost reply: already saved
        if (body.rev !== revOf(raw)) throw Object.assign(new Error('veralteter Stand'), { code: 409 })
        await backupToday().catch((e) => console.error('Tageskopie fehlgeschlagen:', e)) // must not block saving
        await writeFile(`${FILE}.tmp`, next)
        await rename(`${FILE}.tmp`, FILE)
      })
      writeQueue = run.catch(() => {})
      await run
      return json(res, 200, { rev: revOf(next) })
    }
  }

  if (path === '/api/backups' && req.method === 'GET') {
    if (!validSession(req)) return json(res, 401, { error: 'login' })
    const dates = await backupDates()
    const date = url.searchParams.get('d')
    if (!date) return json(res, 200, { dates })
    if (!dates.includes(date)) return json(res, 404, { error: 'unbekannt' })
    return json(res, 200, { state: JSON.parse(await readFile(join(BACKUPS, `${date}.json`), 'utf8')) })
  }
  json(res, 404, { error: 'unbekannt' })
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon' }
async function serveStatic(req, res, path) {
  const rel = normalize(path === '/' ? '/index.html' : path)
  const file = join(ROOT, rel)
  if (!file.startsWith(ROOT + '/')) return json(res, 403, { error: 'verboten' })
  try {
    const data = await readFile(file)
    const hashed = rel.startsWith('/assets/')
    await sendText(req, res, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache' }, data)
  } catch {
    notFound(res)
  }
}

// Self-contained error page (inline CSS, no assets: it must render under any path).
const ERRORS = {
  link: ['Link nicht gültig', 'Dieser Link ist abgelaufen oder wurde nie erstellt. Bitte die Person, die ihn dir geschickt hat, um einen neuen Link.'],
  page: ['Seite nicht gefunden', 'Unter dieser Adresse gibt es nichts. Prüfe, ob der Link vollständig ist.'],
}
const errorPage = (title, text) => `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex"><title>${title} · Zinsrechner</title>
<style>
:root{color-scheme:light dark;--bg:#f2f2f7;--card:#fff;--ink:#1d1d1f;--ink2:#6e6e73;--accent:#007aff;--tint:rgba(0,122,255,.12)}
@media (prefers-color-scheme:dark){:root{--bg:#000;--card:#1c1c1e;--ink:#f5f5f7;--ink2:#98989d;--accent:#0a84ff;--tint:rgba(10,132,255,.2)}}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--ink);
font:17px/1.4 -apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
main{width:100%;max-width:400px;background:var(--card);border-radius:20px;padding:40px 28px 32px;text-align:center}
.icon{width:64px;height:64px;margin:0 auto 20px;border-radius:50%;background:var(--tint);color:var(--accent);display:grid;place-items:center}
h1{margin:0;font-size:22px;font-weight:600;letter-spacing:-.01em}
p{margin:10px 0 0;font-size:15px;color:var(--ink2)}
small{display:block;margin-top:28px;font-size:13px;color:var(--ink2)}
</style></head>
<body><main>
<div class="icon"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
<path d="M9 17H7a5 5 0 0 1 0-10h2M15 7h2a5 5 0 0 1 4 8M8 12h3M3 3l18 18"/></svg></div>
<h1>${title}</h1><p>${text}</p><small>Zinsrechner</small>
</main></body></html>`

const notFound = (res, kind = 'page') => {
  res.writeHead(404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...SEC_HEADERS })
  res.end(errorPage(...ERRORS[kind]))
}

/**
 * Share links: /shared/?s=<token>. Only a valid token gets the page; besides that only the
 * page's own assets and the read-only share API are reachable. Everything else is a 404.
 */
async function shared(req, res, rest, url) {
  if (rest === '') {
    // "/shared?s=…" → "/shared/?s=…" so the page's relative asset paths resolve.
    res.writeHead(301, { location: `shared/${url.search}`, ...SEC_HEADERS })
    return res.end()
  }
  if (rest === '/') {
    const loan = await findShared(url.searchParams.get('s'))
    return loan ? sharePage(req, res, loan) : notFound(res, 'link')
  }
  if (rest === '/api/share') return api(req, res, rest, url)
  if (rest === '/favicon.svg' || /^\/assets\/[\w.-]+$/.test(rest)) return serveStatic(req, res, rest)
  notFound(res, 'link')
}

createServer((req, res) => {
  let url, path
  try {
    url = new URL(req.url, 'http://x')
    path = decodeURIComponent(url.pathname)
  } catch {
    return json(res, 400, { error: 'ungültige Adresse' })
  }
  ;(path === '/shared' || path.startsWith('/shared/') ? shared(req, res, path.slice('/shared'.length), url) : path.startsWith('/api/') ? api(req, res, path, url) : serveStatic(req, res, path)).catch((e) => {
    const known = typeof e.code === 'number'
    if (!known) console.error(e)
    if (!res.headersSent) json(res, known ? e.code : 500, { error: known ? e.message : 'Serverfehler' })
  })
}).listen(PORT, () => {
  console.log(`Zinsrechner läuft auf http://localhost:${PORT} (Daten: ${FILE})`)
  if (!PASSWORD) console.warn('WARNUNG: Kein Admin-Passwort gesetzt (ADMIN_PASSWORD bzw. Add-on-Option "password"). Die App bleibt gesperrt.')
})
