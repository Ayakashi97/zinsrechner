# Zinsrechner – Bauplan

Stand: 20.12.2026 · Status: **Plan, noch kein Code**

## 1. Getroffene Entscheidungen

| Thema | Entscheidung | Herkunft |
|---|---|---|
| Zinsberechnung | Jeden Tag: `Tageszins = Kapital × Satz/100 / Tage des Kalenderjahres` (Actual/Actual). In normalen Jahren wird durch 365 geteilt, in Schaltjahren durch 366. Ein volles Jahr bringt damit **genau** 4,00 %. | Dein Wunsch „tagesaktuell, Auszahlung 1.1.“; mit ÷365 wären es 2028 4,011 % |
| Gutschrift | **Jährlich am 1.1.** des Folgejahres: Eintrag „Zinsgutschrift 2026: +x,xx €“. Ab dem 1.1. wird der Betrag mitverzinst. Monatliche Gutschrift fällt weg. | Deine Antwort |
| Rundung der Gutschrift | Der Topf wird auf den Cent **abgerundet** gutgeschrieben. Der Bruchteil-Cent bleibt im Topf und wandert ins nächste Jahr. Abgerundet wird (nicht kaufmännisch), damit der Rest nie negativ wird. Die Buchungsliste summiert sich exakt zum Kapital.<br>Falle: 365 Tagesbeträge à 4/365 % summieren sich durch die begrenzte Rechengenauigkeit zu 39,9999…9 €. Deshalb wird der Topf vor dem Abrunden auf 12 Nachkommastellen geglättet (`pot.toDP(12).toDP(2, ROUND_DOWN)`), sonst stünde dort 39,99 € statt 40,00 €. Die gleiche Glättung gilt bei jedem Vergleich mit 0. | Deine Antwort |
| Endabrechnung | Eigener Buchungstyp **ENDABRECHNUNG** ohne Betragsfeld. Die App rechnet: Kapital + Zinstopf (kaufmännisch auf Cent gerundet) = Auszahlung. Danach stehen Kapital und Topf auf 0,00 €. Beispiel: „Endabrechnung: 1.000,00 € Kapital + 37,12 € Zinsen = 1.037,12 € ausgezahlt“. Der Betrag wird nicht gespeichert, daher bleibt die Endabrechnung auch bei rückwirkenden Änderungen korrekt. | Deine Antwort |
| Rückzahlung | Höchstens so viel wie das Kapital an diesem Tag (prüft der Dialog). Bringt eine Rückzahlung das Kapital genau auf 0, wird der Topf wie bei der Endabrechnung mit ausgezahlt. Wird eine spätere Rückzahlung durch eine rückwirkende Änderung zu groß, wird sie in der Liste rot markiert. | Spezifikation |
| Zinsänderung | Dritter Buchungstyp „Zinsänderung“: Der neue Satz gilt ab diesem Datum (einschließlich). | Spezifikation |
| Betrieb | **Docker-Container auf dem HA-Gerät.** Auf Home Assistant OS heißt ein selbst betriebener Container „lokales Add-on“, technisch ist es derselbe Docker-Container. Aufruf direkt über `http://homeassistant.local:8099`, ein Eintrag in der Seitenleiste ist nicht nötig (lässt sich aber per Schalter einblenden). Die Daten liegen zentral in `/data/state.json`, sind auf allen Geräten gleich und landen im HA-Backup. Lokal läuft die App mit `npm run dev`. | Deine Antwort |
| Übersicht | **Eine große Hauptzahl** (Gesamtwert), darunter drei kleine Kennzahlen: Kapital, Zinstopf, Tageszins. Das ersetzt die vier gleichen Karten. | Deine Antwort |
| Geräte | Handy und Rechner gleichwertig: auf dem Handy eine Spalte, ab 1024 px zwei Spalten. | Deine Antwort |
| Buchungsliste | Neueste oben, nach Jahren gruppiert. | Deine Antwort |
| Design | Apple-Stil nach den Human Interface Guidelines, Details in Abschnitt 2. | Deine Vorgabe |

### Ablauf an einem Tag D (die Reihenfolge ist entscheidend)
1. Ist D der 1.1., wird die Zinsgutschrift des Vorjahres gebucht (abgerundet, der Rest bleibt im Topf).
2. Zinsänderungen mit Datum D.
3. Buchungen mit Datum D, in der Reihenfolge, in der sie angelegt wurden (Aufstockung, Rückzahlung, Endabrechnung).
4. Der Tageszins auf das Kapital **nach** diesen Buchungen fließt in den Topf.

Daraus folgt:
- Ein Einzahlungstag wird schon verzinst, ein Rückzahlungstag nicht mehr. Das entspricht „ab diesem Tag läuft der Zins auf das neue Kapital“.
- Der **Stichtag-Wert ist der Stand am Ende des Tages**, einschließlich des Tageszinses dieses Tages.
- Probe: Bei 1.000 €, 4 % und Start heute zeigt die App 0,11 € im Topf und `+0,11 €/Tag` ✓

### Weitere Festlegungen
- Startkapital, Startdatum und Startzins stehen in den Einstellungen und sind keine löschbare Buchung. Buchungen vor dem Startdatum lehnt die App ab, Beträge müssen größer als 0 sein.
- Automatische Einträge (Zinsgutschrift, Zinsauszahlung) werden **nie gespeichert**. Die App erzeugt sie bei jeder Änderung neu aus dem Rechenkern. Dadurch ist nach jeder rückwirkenden Buchung, Bearbeitung oder Löschung automatisch alles neu berechnet.
- Die Projektion geht davon aus, dass keine weiteren Buchungen kommen und der zuletzt gültige Zinssatz weiter gilt.
- Die Buchungsliste zeigt alles bis heute bzw. bis zur letzten eingetragenen Buchung. Was nach heute liegt, steht dort mit dem Hinweis „geplant“.
- Diagramm-Aufteilung:
  - „Eingezahlt“ = Einzahlungen minus Rückzahlungen. Rückzahlungen mindern zuerst das eingezahlte Geld, nie unter 0.
  - „Zinsen“ = Gesamtwert minus „Eingezahlt“.
- Beispieldaten: 1.000,00 €, 4,00 % p. a., Start 01.01.2026, keine Buchungen.
- **Betragseingabe auf Deutsch:** `1.000,50`, `1000,5` und `1000.50` werden alle verstanden. Komma ist das Dezimalzeichen, Punkte sind Tausendertrennzeichen. Eine Ausnahme: Ein einzelner Punkt mit genau einer oder zwei Ziffern dahinter gilt als Dezimalzeichen. Beim Verlassen des Feldes wird der Betrag schön formatiert. Auf dem Handy erscheint die Zahlentastatur (`inputmode="decimal"`).
- **Löschen:** Nur aus dem Bearbeiten-Sheet heraus, mit rotem Button „Buchung löschen“ und einer Rückfrage (iOS-Muster).
- **Import überschreibt alles:** Vorher kommt eine Rückfrage mit der Anzahl der Buchungen in der Datei.
- **Erster Start ohne Daten:** Ein gestalteter Leerzustand statt leerer Zahlen, siehe Abschnitt 2.6.

## 2. Design – Apple-Stil, kein KI-Einheitslook

Maßstab sind die Apple-Apps Wallet, Aktien und Einstellungen. Ruhige graue Fläche, weiße gruppierte Inhaltsblöcke, eine Akzentfarbe, große Zahlen und viel Luft. Ihren Charakter bekommt die Seite durch Typografie und Abstände, nicht durch Effekte.

### 2.1 Was ausdrücklich NICHT vorkommt (Anti-Slop-Liste)
- keine Farbverläufe (lila/blau oder sonst wie), kein Glow und keine Neon-Farben
- keine Emojis und keine Icons in bunten Kreisen
- keine vier gleichen Kacheln mit Icon, Schatten und farbigem Rand
- keine `shadow-xl`-Karten und kein Hochspringen beim Überfahren mit der Maus
- keine Großbuchstaben-Überzeilen mit Sperrsatz („ÜBERSICHT“) und keine Nummerierung 01/02/03
- kein farbig hervorgehobenes Wort in Überschriften und keine Werbesprüche („Behalte deine Finanzen im Blick ✨“)
- kein Theme-Umschalter: Hell und Dunkel folgen automatisch dem System
- keine Animationen um ihrer selbst willen, also keine hochzählenden Zahlen und kein Konfetti
- keine fremde Schrift aus dem Netz und keine Icon-Bibliothek. Die etwa 6 nötigen Symbole werden als schlanke Inline-SVGs im Stil von SF Symbols gezeichnet.

### 2.2 Farben (Apple-Systemfarben, als CSS-Variablen in Tailwinds `@theme`)

| Rolle | Hell | Dunkel |
|---|---|---|
| Hintergrund (gruppiert) | `#f2f2f7` | `#000000` |
| Fläche (Gruppen, Sheets) | `#ffffff` | `#1c1c1e` |
| Text | `#1d1d1f` | `#f5f5f7` |
| Text sekundär | `#6e6e73` | `#98989d` |
| Trennlinie | `rgba(60,60,67,.18)` | `rgba(84,84,88,.6)` |
| Akzent (Buttons, Links, Auswahl) | `#007aff` | `#0a84ff` |
| Zinsen / Plusbeträge | `#248a3d` | `#30d158` |
| Löschen / Warnung | `#d70015` | `#ff453a` |
| Segment-Hintergrund | `rgba(118,118,128,.12)` | `rgba(118,118,128,.24)` |

Diagramm: „Eingezahlt“ als Akzentblau mit 18 % Deckkraft und blauer Linie, „Zinsen“ als Grün mit 25 % Deckkraft und grüner Linie. Mehr Farben gibt es nicht.

### 2.3 Schrift
- Systemschrift: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif`. Auf Apple-Geräten ist das echtes SF Pro, und es wird nichts nachgeladen.
- Alle Zahlen mit `tabular-nums`, damit Beträge sauber untereinanderstehen.

| Einsatz | Größe / Gewicht |
|---|---|
| Hauptzahl Gesamtwert | 56 px (Handy 44 px), semibold, Laufweite −0,02 em |
| Seitentitel „Zinsrechner“ | 34 px bold (iOS „Large Title“) |
| Abschnittstitel | 22 px semibold |
| Fließtext, Listenzeilen | 17 px regular |
| Sekundärzeilen | 15 px, Farbe sekundär |
| Fußnoten, Achsenbeschriftung | 13 px (kleiner nie) |

### 2.4 Raster, Formen, Bewegung
- Abstände im 8-px-Raster, Seitenrand mindestens 16 px (Handy) bzw. 24 px.
- Ecken: Gruppen 12 px, Sheets 14 px (oben), Buttons komplett rund (Pillenform), Eingabefelder ohne Rahmen in gruppierten Zeilen.
- Schatten nur beim Sheet. Gruppen heben sich allein durch Weiß auf Grau ab.
- Kopfleiste fixiert und durchscheinend: `backdrop-blur` mit 72 % Flächenfarbe und Haarlinie unten, wie die iOS-Navigationsleiste.
- Bewegung: Das Sheet fährt in 250 ms von unten ein (ease-out), die Segment-Pille gleitet zur Auswahl. Bei `prefers-reduced-motion` ist alles aus.
- Tippflächen mindestens 44 × 44 px, sichtbarer Fokusring (2 px Akzent) für die Tastatur.

### 2.5 Aufbau der Seite

```
┌ Kopfleiste (fix, durchscheinend) ───────────────────────────┐
│ Zinsrechner                         [⚙︎]  [ + Buchung ]     │
└──────────────────────────────────────────────────────────────┘
  Stand am  ( Heute ▾ )                        ← Stichtag-Pille
  1.037,12 €                                    ← Hauptzahl
  Kapital 1.000,00 €  ·  Zinstopf 37,12 €  ·  +0,11 €/Tag
  ┌──────────────────────────────────────────────────────────┐
  │  Diagramm (volle Breite, ~280 px hoch)                   │
  │  [ Verlauf | 1 J | 3 J | 5 J | 10 J ]  ← Segment-Control  │
  └──────────────────────────────────────────────────────────┘
  ≥1024 px:  [ Buchungen (2/3) ]  [ Einstellungen + Info (1/3) ]
  Handy:     Buchungen, dann Einstellungen, dann Info untereinander
```
- Maximale Inhaltsbreite 1080 px, zentriert.
- **Stichtag:** Die Pille zeigt „Heute“ oder das gewählte Datum. Tippen öffnet die Datumsauswahl des Systems. Ist ein anderer Tag als heute gewählt, erscheint daneben „Zurück zu heute“. Hauptzahl und Kennzahlen zeigen immer den Stichtag, und im Diagramm markiert eine senkrechte Linie, wo der Stichtag liegt.
- **Kennzahlen:** Auf dem Handy umbrechen sie in drei kleine Spalten (Wert oben, Bezeichnung darunter in 13 px sekundär).
- **Diagramm** (Recharts), im Stil der Aktien-App:
  - Keine senkrechten Gitterlinien, waagrecht nur 3 Haarlinien. Die Achse zeigt Jahre bzw. Monate in 13 px sekundär, Beträge rechts gekürzt („1,2 T€“).
  - Eine gestrichelte senkrechte Linie markiert „heute“, rechts davon ist die Projektion blasser (60 % Deckkraft).
  - Beim Darüberfahren bzw. Antippen erscheint eine schmale Pille mit Datum, Gesamtwert und Zinsanteil. Keine Legende im Kasten, die Bezeichnungen „Eingezahlt“ und „Zinsen“ stehen direkt an den Flächen.
- **Buchungsliste:** gruppierte Liste nach iOS-Art mit Jahresüberschriften (17 px semibold, nicht in Großbuchstaben).
  - Jede Zeile hat links Titel und Notiz bzw. Datum (sekundär), rechts den Betrag. Darunter klein: „Tageszins danach +0,11 €/Tag“.
  - Pluswerte erscheinen grün, Minuswerte in normaler Textfarbe (wie in Wallet).
  - Automatische Einträge haben einen sekundären Titel, ein kleines Schloss-Symbol und den Zusatz „automatisch“. Sie lassen sich nicht antippen.
  - Eine eigene Buchung antippen öffnet das Bearbeiten-Sheet, ein Chevron › zeigt das an.
- **Buchungs-Sheet** (natives `<dialog>`, auf dem Handy von unten, am Rechner mittig mit 480 px Breite):
  - Kopf: „Abbrechen“ links, Titel in der Mitte, „Sichern“ rechts (fett, blau, deaktiviert solange ungültig).
  - Segment-Control: Aufstockung | Rückzahlung | Zinssatz | Endabrechnung.
  - Großes Betragsfeld (34 px) mit €. Darunter gruppierte Zeilen für Datum und Notiz.
  - Live-Vorschau in einer Zeile, z. B. „Neues Kapital 1.500,00 € · Tageszins +0,16 €/Tag“, bei der Endabrechnung die Rechnung „Kapital + Zinsen = Auszahlung“.
  - Fehler erscheinen als roter Hinweis direkt unter dem Feld, nicht als Popup.
- **Einstellungen:** gruppierte Zeilen wie in der Einstellungen-App, Bezeichnung links, Wert rechts zum Bearbeiten (Startkapital, Startdatum, Startzins). Darunter eine eigene Gruppe mit blauen Text-Buttons: „Backup exportieren“, „Backup importieren …“, „Beispieldaten laden …“.
- **„Wie wird gerechnet?“:** aufklappbare Gruppe (`<details>`) mit 4–5 kurzen Sätzen und einem Rechenbeispiel aus den echten Daten, Formel in Klartext ohne Monospace-Block.

### 2.6 Leerzustand (erster Start)
Mittig auf grauem Grund steht eine weiße Gruppe mit dem Titel „Neues Darlehen“ und drei Zeilen: Startkapital, Startdatum (vorausgefüllt mit heute), Zinssatz (vorausgefüllt mit 4,00 %). Darunter folgen ein blauer Pillen-Button „Loslegen“ und darunter der Text-Link „Beispieldaten laden“.

### 2.7 Sprache der Oberfläche
Kurz und sachlich wie bei Apple, ohne direkte Anrede, wo es geht („Buchung hinzufügen“, nicht „Füge eine Buchung hinzu!“). Keine Ausrufezeichen, keine Füllsätze, Beschriftungen in normaler Groß-/Kleinschreibung.

### 2.8 So wird das sichergestellt (Design-Abnahme)
Vor der Übergabe mache ich Screenshots im eingebauten Browser in **vier Varianten**: 390 px und 1280 px, jeweils hell und dunkel. Ich prüfe jede gegen diese Liste und behebe gefundene Punkte, bevor ich mich melde:
- [ ] Kein Punkt aus der Anti-Slop-Liste (2.1)
- [ ] Nur die Farben aus 2.2 und nur die Schriftgrößen aus 2.3
- [ ] Hauptzahl ist das Erste, was ins Auge fällt, die Seite scrollt auf 390 px nicht seitlich
- [ ] Beträge stehen bündig (`tabular-nums`), überall `1.234,56 €` und `TT.MM.JJJJ`
- [ ] Dunkelmodus ist lesbar, die Trennlinien sind sichtbar, aber zart
- [ ] Sheet, Segment-Control und Liste sehen aus wie iOS und nicht wie ein Bootstrap-Formular
- [ ] Tastatur: Alle Bedienelemente sind erreichbar, der Fokus ist sichtbar, Esc schließt das Sheet

## 3. Technik

- **Vite + React + TypeScript + Tailwind v4** (`@tailwindcss/vite`), Vite mit `base: './'` (damit die App auch unter einem Unterpfad läuft)
- **decimal.js** für alle Geldwerte: Sie werden als String gespeichert und laufen nie über JS-`number`. Gerechnet wird mit 40 Stellen, gerundet erst bei der Anzeige bzw. bei der Gutschrift.
- **Recharts** für das Diagramm, **Vitest** für den Rechenkern
- Bewusst nicht dabei: Datums-Bibliothek, Router, State-Library, UI-Kit, Icon-Bibliothek, Web-Fonts
- Datum:
  - Intern ISO `YYYY-MM-DD`, angezeigt als `TT.MM.JJJJ`.
  - „Heute“ kommt aus der **lokalen** Uhrzeit (`getFullYear/Month/Date`), nicht aus `toISOString()`. Das liefert UTC und kann abends einen falschen Tag ergeben.
  - Tagesrechnung mit `Date.UTC`, damit die Sommerzeit keinen Tag verschluckt.
  - Hinweis: Die Datumsauswahl des Systems (`<input type="date">`) zeigt TT.MM.JJJJ, wenn Gerät bzw. Browser auf Deutsch stehen. Daneben zeigt die App das Datum immer selbst formatiert an.
- Euro: `Intl.NumberFormat('de-DE', {style:'currency', currency:'EUR'})`

## 4. Datenmodell

```ts
type State = {
  settings: { startDate: string; startCapital: string; rate: string };  // rate in % p.a., z. B. "4"
  events: Array<{
    id: string;
    date: string;                                   // ISO
    type: 'AUFSTOCKUNG' | 'RUECKZAHLUNG' | 'ZINSAENDERUNG' | 'ENDABRECHNUNG';
    amount?: string;                                // Aufstockung/Rückzahlung
    rate?: string;                                  // Zinsänderung
    note?: string;
  }>;
};
```
Die Funktion `parseState(unknown): State` prüft die Form, die Datumswerte und die Dezimal-Strings. Sie läuft bei **jedem** Laden: beim JSON-Import, vom Server und aus localStorage. Ungültige Daten werden mit einer Fehlermeldung abgelehnt, der bisherige Stand bleibt erhalten.

## 5. Rechenkern `src/lib/zins.ts` (reine Funktion)

```ts
compute(state, until: string) => {
  days: Day[];        // pro Tag: capital, pot, total, principal, dailyInterest, rate
  ledger: Entry[];    // eigene + automatische Einträge mit capitalAfter, dailyInterestAfter, warning?
}
```
- Die Funktion geht Tag für Tag vom Start bis `max(heute + 10 J, Stichtag, letzte Buchung)`. Das sind rund 4.000 Schleifendurchläufe, in `useMemo` problemlos.
- Hauptzahl und Kennzahlen lesen `days[Stichtag]`. Das Diagramm nimmt einen Punkt pro Monat plus heute und den Stichtag.

## 6. Dateien

```
src/index.css            Tailwind + @theme mit den Farben/Größen aus Abschnitt 2
src/lib/zins.ts          Rechenkern
src/lib/zins.test.ts     Tests (s. u.)
src/lib/format.ts        eur(), datum(), heute(), parseBetrag()
src/lib/storage.ts       parseState, load/save (Server, sonst localStorage)
src/App.tsx              State, Kopfleiste, Hauptzahl + Stichtag, Layout, Leerzustand
src/components/ui.tsx    Segmented, Sheet, Group/Row, Icon (die wenigen Bausteine)
src/components/Chart.tsx       Verlauf + Projektion
src/components/Ledger.tsx      Buchungsliste
src/components/BookingSheet.tsx  Neu/Bearbeiten/Löschen, Endabrechnung
src/components/Settings.tsx    Startdaten, Backup, Beispieldaten
src/components/Info.tsx        „Wie wird gerechnet?“
server.mjs               Mini-Server ohne Abhängigkeiten (node:http)
Dockerfile, addon/       Container + HA-Add-on-Rahmen
```

## 7. Speicherung & Server

- `storage.ts` fragt zuerst `GET api/state` ab (relativer Pfad). Drei Schutzregeln gegen Datenverlust:
  - **Server-Modus nur bei echter Server-Antwort:** Der Server antwortet mit `{ "state": … | null }`, und nur diese Form zählt. Das ist nötig, weil `npm run dev` jede URL mit `index.html` und Status 200 beantwortet.
  - **Kein Speichern vor dem Laden:** Das automatische Speichern (sofort nach jeder Änderung, der Reihe nach) startet erst, wenn das Laden fertig ist. Sonst würde ein leerer Anfangszustand die `state.json` überschreiben.
  - **Modus einmal festlegen:** Die Wahl zwischen Server und localStorage fällt beim Start und wechselt danach nicht mehr. Scheitert ein Server-Aufruf, zeigt die App einen Fehler und fällt **nicht** stillschweigend auf localStorage zurück.
- Ohne Server (`npm run dev` allein) wird localStorage verwendet.
- `server.mjs` (~50 Zeilen):
  - liefert `dist/` aus
  - `GET /api/state` liest `$DATA_DIR/state.json`
  - `PUT /api/state` prüft das JSON (max. 1 MB) und schreibt atomar (erst eine tmp-Datei, dann `rename`)
  - Schutz gegen `../` bei den statischen Dateien
- Gleichzeitiges Bearbeiten auf zwei Geräten: Wer zuletzt speichert, gewinnt. Für eine Person reicht das.

## 8. Betrieb auf dem Home-Assistant-Gerät

**Was „Container dort hosten“ konkret heißt:** Auf Home Assistant OS kann man keine beliebigen Docker-Container direkt starten. Der offizielle Weg ist ein **lokales Add-on**, und das ist genau ein Docker-Container, den HA verwaltet: Er startet automatisch mit, steckt im Backup und lässt sich in der Add-on-Seite starten und stoppen. Ein Eintrag in der Seitenleiste ist optional.

- Aufruf: `http://homeassistant.local:8099` (Port 8099 wird in `config.yaml` freigegeben). Optional zusätzlich Ingress, also der Seitenleisten-Eintrag mit HA-Login, per Schalter „In Seitenleiste anzeigen“. Die App funktioniert dank relativer Pfade auf beiden Wegen.
- ⚠️ Der direkte Port hat **keinen Login**: Jeder im Heimnetz kann die Seite öffnen. Port 8099 deshalb nie im Router nach außen freigeben. Wer unterwegs zugreifen will, nimmt den Ingress-Weg (läuft über HA-Login bzw. Nabu Casa).
- Gebaut wird auf dem Mac (`npm run build`). In den Container kommen nur `dist/` und `server.mjs`, auf dem HA-Gerät läuft also kein npm.
- Installation: Ordner `addon/` nach `/addons/zinsrechner` kopieren (Samba-Share- oder SSH-Add-on). Dann in HA: Einstellungen → Add-ons → Add-on Store → ⋮ → „Nach Updates suchen“ → Lokale Add-ons → Zinsrechner → Installieren → Starten. Für ein Update die Version in `config.yaml` erhöhen und den Ordner neu kopieren.
- Falls dein HA doch „Container“ oder „Core“ ist (dann gibt es keine Add-ons): Dasselbe `Dockerfile` läuft per `docker compose` direkt auf dem Host, mit einem Volume für `/data`.
- Geprüft gegen die HA-Doku (contributors.home-assistant.io/apps, 20.12.2026): Pflicht sind `name`, `version`, `slug`, `description`, `arch` (`aarch64`, `amd64`). Basis ist `node:26-alpine` mit festem `FROM` (`BUILD_FROM` wird seit Supervisor 2026.04 nicht mehr übergeben, `build.yaml` ist veraltet). Ohne s6-overlay bleibt `init` auf dem Standard `true`. Die Optionen stehen in `/data/options.json`, und `/data` ist in jedem Backup enthalten.

## 9. Tests (Vitest, `zins.test.ts`)

1. 1.000 € ab 01.01.2027 mit 4 %: Gutschrift am 01.01.2028 = **40,00 €**
2. Das Schaltjahr 2028 komplett ergibt ebenfalls 40,00 € (÷ 366)
3. Start 20.12.2026: Am 01.01.2027 werden 12 Tage = 1,3150… € als **1,31 €** gutgeschrieben, 0,0050… € bleiben im Topf
4. Aufstockung am 15.: wird ab dem 15. verzinst, der bisherige Topf bleibt unverändert
5. Endabrechnung: Auszahlung = Kapital + Topf (gerundet), danach steht alles auf 0, keine weiteren Zinsen
6. Rückzahlung genau auf 0: Der Topf wird mit ausgezahlt
7. Rückwirkende Aufstockung: Die spätere Gutschrift ändert sich
8. Zinsänderung zur Jahresmitte: Der Tageszins wechselt ab diesem Datum
9. Heute-Check: Start 20.12.2026, Stand am 20.12.2026: Topf 0,11 €, +0,11 €/Tag
10. `parseBetrag`: `1.000,50` / `1000,5` / `1000.50` ergeben 1000,50; `abc` und `-5` werden abgelehnt

## 10. Bau-Reihenfolge

1. Gerüst: `npm create vite` (react-ts), Tailwind, decimal.js, Recharts, Vitest
2. `format.ts` + `zins.ts` + Tests, bis alle Tests bestehen
3. `index.css` mit Design-Tokens + `ui.tsx` (Segmented, Sheet, Gruppen)
4. `storage.ts` + App mit Kopfleiste, Hauptzahl, Stichtag und Leerzustand
5. Buchungsliste + Sheet (Neu/Bearbeiten/Löschen, Endabrechnung)
6. Diagramm
7. Einstellungen, Backup, Beispieldaten, Info
8. **Design-Abnahme nach 2.8**: 4 Screenshots, Checkliste abhaken, Mängel beheben
9. `server.mjs` + Dockerfile/Add-on, Add-on-Felder gegen die HA-Doku prüfen, lokal im Container testen
10. Installation in HA: Das Kopieren übernimmst du, ich schreibe die Schritte als kurze Anleitung in die README

## 11. Nachtrag: mehrere Darlehen, Admin-Login, Teilen-Links (Stand 20.12.2026)

### Entscheidungen
| Thema | Entscheidung |
|---|---|
| Mehrere Personen | Pro Person ein **Darlehen** mit Name, eigenen Startdaten, Buchungen und Zinssatz. Oben links ein Umschalter (Pille „Anna ▾“) mit „Alle Darlehen“, den einzelnen Darlehen und „Neues Darlehen …“. „Alle Darlehen“ zeigt die Summe als Hauptzahl und darunter eine Liste aller Darlehen. Der Rechenkern bleibt unverändert und rechnet jedes Darlehen einzeln. |
| Login | **Ein Admin, ein Passwort**, ohne Benutzerkonten. Das Passwort steht in der Add-on-Konfiguration (Feld `password`) bzw. lokal in der Umgebungsvariable `ADMIN_PASSWORD`. Ohne Passwort zeigt die App nur einen Hinweis. Eine Einrichtung beim ersten Start gibt es bewusst nicht, damit niemand die App vor dir in Besitz nehmen kann. |
| Teilen | Pro Darlehen ein **Teilen-Link** (`…/shared/?s=<Zufallsschlüssel>`), der nur lesen kann. Die Person sieht Hauptzahl, Diagramm, Buchungen und „Wie wird gerechnet?“ für **nur dieses** Darlehen. Sie sieht keine Notizen, keine anderen Darlehen und keine Einstellungen. Den Link kannst du jederzeit neu erzeugen (der alte ist dann ungültig) oder abschalten. |
| Öffentliche Adresse | Damit der Link von außen funktioniert, muss der Container aus dem Internet erreichbar sein, z. B. über das Cloudflared-Add-on. Die Adresse trägst du in der Add-on-Konfiguration ein (`public_url`), und die App baut die Teilen-Links damit. Ohne diese Adresse nimmt sie die Adresse, unter der du sie gerade geöffnet hast. |
| localStorage | Entfällt. Die Daten liegen nur noch auf dem Server, weil Login und Teilen-Links das brauchen. Zum Entwickeln laufen `npm run server` und `npm run dev` nebeneinander. |
| Buttons | **Nur Icons** (mit unsichtbarer Beschriftung für Screenreader und Tooltip): ＋ Buchung, Teilen, Einstellungen, Zurück zu heute, Kopieren. Im Sheet ✕ für Abbrechen und ✓ für Sichern, wie in iOS 26. Listenzeilen in den Einstellungen behalten ihren Text, weil sie Menüpunkte sind. |

### Sicherheit (die App wird öffentlich erreichbar)
- Das Passwort wird zeitkonstant verglichen. Nach 10 Fehlversuchen in 15 Minuten ist der Login gesperrt, und jeder Fehlversuch wartet zusätzlich 0,5 s.
- Die Sitzung liegt in einem Cookie (`HttpOnly`, `SameSite=Strict`, über HTTPS mit `Secure`) und ist 30 Tage gültig. Der Cookie ist mit einem Geheimnis aus `/data/secret` und dem Passwort signiert: Eine Passwortänderung meldet also alle Sitzungen ab.
- Schreiben geht nur mit gültiger Sitzung und mit JSON-Body. Formulare fremder Seiten können kein JSON senden, das schützt gegen CSRF.
- Der Teilen-Schlüssel hat 128 Bit Zufall (`crypto.getRandomValues`). Der Endpunkt `GET /api/share?t=…` gibt nur dieses eine Darlehen zurück, ohne Notizen.
- Header: `Referrer-Policy: no-referrer` (damit der Link nicht weiterwandert), `X-Content-Type-Options: nosniff`, `frame-ancestors 'self'` (erlaubt die HA-Seitenleiste).

### API
| Methode | Pfad | Zugriff |
|---|---|---|
| POST | `/api/login` `{password}` | öffentlich, gedrosselt |
| POST | `/api/logout` | – |
| GET / PUT | `/api/state` `{state:{loans}}` | nur Admin |
| GET | `/api/share?t=<Schlüssel>` | öffentlich, nur Lesen |

### Datenmodell v2
```ts
type State = { loans: Loan[] }
type Loan = { id: string; name: string; shareToken?: string; settings: {...}; events: LoanEvent[] }
```
Ein altes Backup (v1 mit `settings`/`events` direkt oben) wird beim Import automatisch zu einem Darlehen „Darlehen“.

### Aufgeräumter Hauptscreen (Nachtrag)
Auf dem Hauptscreen stehen nur noch **Hauptzahl mit Kennzahlen, Diagramm und Buchungsliste**, in einer Spalte mit max. 880 px. Alles andere öffnet sich als Modal (Sheet), jeweils über ein Icon:
- ⚙︎ **Einstellungen**: Name und Startdaten des Darlehens, Backup, Beispieldaten, Darlehen löschen, Abmelden
- ＋ **Neue Buchung** (wie bisher)
- Teilen-Icon: **Teilen-Link** mit Kopieren, Neu erzeugen und Abschalten
- ⓘ neben „Stand am“: **Wie wird gerechnet?**
