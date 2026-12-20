import { useState } from 'react'
import type { Loan } from '../lib/zins'
import { randomId } from '../lib/storage'
import { Group, IconButton, Row, Sheet, useConfirm } from './ui'

/** Share link base: configured public URL, else the address the admin has open right now. */
const shareUrl = (publicUrl: string, token: string) => `${publicUrl || location.origin + location.pathname.replace(/\/[^/]*$/, '')}/shared/?s=${token}`

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // Clipboard API needs HTTPS; on the plain-HTTP LAN address fall back to a selected textarea.
    const t = Object.assign(document.createElement('textarea'), { value: text })
    document.querySelector('dialog[open]')?.append(t)
    t.select()
    document.execCommand('copy')
    t.remove()
  }
}

export function ShareSheet({ loan, publicUrl, setToken, onClose }: { loan: Loan; publicUrl: string; setToken: (t: string | undefined) => void; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const [confirmDialog, ask] = useConfirm()
  const url = loan.shareToken ? shareUrl(publicUrl, loan.shareToken) : ''
  const canShare = typeof navigator.share === 'function'

  return (
    <Sheet title="Teilen" onClose={onClose}>
      <p className="mb-5 px-4 text-sub text-ink2">
        Über den Link sieht {loan.name} dieses Guthaben: Stand, Verlauf und Buchungen. Nur lesen, ohne Notizen und ohne andere Guthaben.
      </p>
      {!loan.shareToken ? (
        <Group>
          <Row>
            <button type="button" onClick={() => setToken(randomId(16))} className="min-h-6 text-accent">
              Link erstellen
            </button>
          </Row>
        </Group>
      ) : (
        <>
          <Group
            footer={
              publicUrl
                ? undefined
                : 'Der Link nutzt die Adresse, unter der du die App gerade geöffnet hast. Damit er von außen funktioniert, in der Add-on-Konfiguration „public_url“ setzen.'
            }
          >
            <Row className="py-1!">
              <input readOnly value={url} aria-label="Teilen-Link" onFocus={(e) => e.currentTarget.select()} className="num flex-1 truncate bg-transparent text-sub text-ink2 outline-none" />
              <IconButton
                icon={copied ? 'check' : 'copy'}
                label={copied ? 'Kopiert' : 'Link kopieren'}
                onClick={async () => {
                  await copy(url)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1500)
                }}
              />
              {canShare && <IconButton icon="share" label="Link senden" onClick={() => navigator.share({ title: `Guthaben ${loan.name}`, url }).catch(() => {})} />}
            </Row>
          </Group>
          <Group footer="Ein neuer Link macht den alten ungültig.">
            <Row>
              <button
                type="button"
                onClick={async () => {
                  const ok = await ask({ title: 'Neuen Link erzeugen?', message: `Der bisherige Link funktioniert dann nicht mehr. ${loan.name} braucht den neuen.`, confirmLabel: 'Erzeugen' })
                  if (ok) setToken(randomId(16))
                }}
                className="min-h-6 text-accent"
              >
                Neuen Link erzeugen
              </button>
            </Row>
            <Row>
              <button
                type="button"
                onClick={async () => {
                  const ok = await ask({ title: 'Teilen beenden?', message: `Der Link funktioniert dann nicht mehr und ${loan.name} sieht das Guthaben nicht mehr.`, confirmLabel: 'Beenden', danger: true })
                  if (ok) setToken(undefined)
                }}
                className="min-h-6 text-danger"
              >
                Teilen beenden
              </button>
            </Row>
          </Group>
        </>
      )}
      {confirmDialog}
    </Sheet>
  )
}
