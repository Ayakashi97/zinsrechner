# Zinsrechner: Regeln

Was die App festlegt und warum. Der ursprüngliche Bauplan steht in der Git-Historie.

## Rechnung

Ein Tag läuft immer in dieser Reihenfolge ab (`src/lib/zins.ts`):

1. Am 1.1. wird der Zinstopf des Vorjahres dem Kapital gutgeschrieben, auf den Cent **abgerundet**. Der Rest bleibt im Topf und wird so nie negativ.
2. Zinsänderungen dieses Tages gelten.
3. Buchungen dieses Tages, in der Reihenfolge ihrer Eingabe.
4. Der Tageszins auf das Kapital **nach** den Buchungen fließt in den Topf: Kapital × Zinssatz ÷ Tage des Jahres (365 oder 366, damit ein volles Jahr genau den Zinssatz ergibt).

Daraus folgt:
- Der Tag einer Aufstockung wird schon verzinst, der Tag einer Rückzahlung nicht mehr.
- Der Stand an einem Stichtag ist der Stand am Ende dieses Tages.
- Bringt eine Rückzahlung das Kapital genau auf 0, wird der Topf mit ausgezahlt. Die **Endabrechnung** zahlt immer Kapital und Topf aus. Ihr Betrag wird nie gespeichert, sondern gerechnet.
- Zinsgutschriften werden nie gespeichert. Jede Änderung rechnet den ganzen Verlauf neu.
- Eine Änderung, die eine spätere Rückzahlung unmöglich macht, wird abgelehnt. Beim Löschen wird nur gewarnt.
- Projektion: keine weiteren Buchungen, der letzte Zinssatz gilt weiter.
- Gerechnet wird mit 40 Stellen (decimal.js), Geldbeträge sind Strings in ganzen Cent.

## Speichern

- Alles liegt in `/data/state.json`. Der Server schreibt atomar und der Reihe nach.
- Jedes Speichern nennt den Stand, auf dem es aufbaut. Ist der veraltet, antwortet der Server mit 409 und die App lädt neu, statt fremde Änderungen zu überschreiben.
- Vor der ersten Änderung eines Tages entsteht eine Kopie in `/data/backups`, die letzten 30 bleiben.
- Daten werden beim Laden, beim Import und vor dem Speichern geprüft (`src/lib/storage.ts`).

## Zugriff

| Methode | Pfad | Zugriff |
|---|---|---|
| POST | `/api/login`, `/api/logout` | öffentlich, 10 Fehlversuche in 15 Minuten |
| GET, PUT | `/api/state` | Admin |
| GET | `/api/backups`, `/api/backups?d=JJJJ-MM-TT` | Admin |
| GET | `/shared/?s=<Schlüssel>` | wer den Link hat, nur lesen |

- Ein Admin, ein Passwort aus der App-Konfiguration. Ohne Passwort bleibt die App gesperrt. Eine Einrichtung beim ersten Start gibt es bewusst nicht, damit niemand zuvorkommt.
- Der Sitzungs-Cookie ist mit dem Passwort signiert, ein neues Passwort meldet alle ab.
- Die Teilen-Seite kommt als **eine** Antwort mit Programm, Design und Daten. Ein Proxy muss also nur genau `/shared/` freigeben. Sie enthält keine Notizen und keine anderen Guthaben.

## Gestaltung

Vorbild sind Wallet, Aktien und Einstellungen von Apple.

- Hauptscreen: Hauptzahl, nächste Zinsgutschrift, Diagramm, Buchungen. Alles andere öffnet sich als Sheet.
- Farben und Schriftgrößen stehen in `src/index.css`, andere kommen nicht dazu. Blau ist Akzent, Grün steht für Zinsen und Plus. Schrift nie kleiner als 13 px.
- Buttons sind Icons mit Beschriftung für Screenreader. Listenzeilen behalten ihren Text.
- Rückfragen immer im eigenen Dialog, nie über den Browser.
- Hell und Dunkel folgen dem System.
- Nicht erwünscht: Verläufe, Emojis, Kachelraster, Karten-Schatten, Großbuchstaben-Überzeilen, Werbesprüche, Animation ohne Zweck, Web-Fonts, UI- oder Icon-Bibliotheken.
