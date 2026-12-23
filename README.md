# Zinsrechner

Verwaltet private Guthaben mit Zinsen: Tageszins (Actual/Actual), Zinstopf mit Gutschrift am 1.1., Aufstockungen, Rückzahlungen, Zinsänderungen, Endabrechnung. Mehrere Guthaben, ein Admin-Login, schreibgeschützte Teilen-Links pro Guthaben. Dazu eine druckbare Jahresübersicht. Regeln zu Rechnung, Speichern und Gestaltung: [PLAN.md](PLAN.md).

## Lokal entwickeln

```bash
npm install
```

```bash
cp .env.example .env
```

In `.env` ein eigenes `ADMIN_PASSWORD` setzen. Dann in zwei Terminals:

```bash
npm run server
```

```bash
npm run dev
```

Vite leitet `/api` und `/shared` an den Server auf Port 8099 weiter. Tests (laufen auch bei jedem Push auf GitHub):

```bash
npm test
```

## Installation auf Home Assistant OS (Add-on)

1. In HA: **Einstellungen → Add-ons → Add-on Store → ⋮ → Repositories**, dort `https://github.com/Ayakashi97/zinsrechner` hinzufügen.
2. „Zinsrechner“ erscheint im Store. Dort auf **Installieren** klicken (HA baut den Container auf dem Gerät).
3. Im Reiter **Konfiguration** ein langes **Admin-Passwort** setzen. Optional die **Öffentliche Adresse** (`public_url`) eintragen (siehe unten). Dann **Starten**.
4. Öffnen unter `http://homeassistant.local:8099`. Auf Wunsch kannst du im Reiter „Info“ „In Seitenleiste anzeigen“ einschalten.

Die Daten liegen in `/data` des Add-ons und sind in jedem HA-Backup enthalten.

Vor der ersten Änderung eines Tages legt der Server eine Kopie des Stands ab und behält die letzten 30. Zurückholen: in der App unter **Einstellungen → Früheren Stand laden**.

**Neue Version veröffentlichen:** In `addon/config.yaml` die `version` erhöhen, dann `npm run addon` ausführen. Das baut die App und kopiert den Build nach `addon/dist`, dieser Ordner wird mit eingecheckt, weil HA nur den Ordner `addon/` baut. Danach committen und pushen. HA zeigt das Update dann im Add-on an.

## Teilen-Links von außen erreichbar machen

Ein Teilen-Link funktioniert nur dort, wo die App erreichbar ist. Damit die Person den Link auch außerhalb deines Heimnetzes öffnen kann, braucht der Container eine öffentliche HTTPS-Adresse, z. B. über das **Cloudflared-Add-on** (Cloudflare Tunnel, Ziel `http://homeassistant.local:8099` bzw. die interne Adresse des Add-ons). Diese Adresse trägst du dann als `public_url` ein, z. B. `https://zins.example.com`.

⚠️ Die App ist dann aus dem Internet erreichbar:
- Ohne Login kommt man nur an einzelne Guthaben über deren Teilen-Link, alles andere ist durch das Admin-Passwort geschützt. Nimm ein langes Passwort.
- Port 8099 **nicht** direkt im Router freigeben, weil die Verbindung dann unverschlüsselt (HTTP) wäre. Nimm einen Tunnel oder Reverse-Proxy mit HTTPS.
- Wer einen Link nicht mehr haben soll: in der App unter Teilen „Neuen Link erzeugen“ oder „Teilen beenden“.

## Ohne Home Assistant OS (Docker)

```bash
npm run addon
```

```bash
ADMIN_PASSWORD='langes-passwort' docker compose up -d --build
```

Die Daten liegen dann in `./data`.
