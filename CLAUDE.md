# Straßenbahngalerie

## Zweck
Statische Bildergalerie der Verkehrsmittel in Wien und Umgebung zum Durchblättern und Ausdrucken: Bild des Tages, Rubriken, Druckliste. Live: https://70b185.github.io/Strassenbahngalerie/ (öffentliches Repo, Branch `main`).
Ausführlich steht alles in `HANDOFF.md`: Datenformat, Quellen, Fallstricke, offene Punkte. Die Datei vor größeren Änderungen lesen und danach nachziehen.

## Wichtige Dateien
- `index.html`: Startseite, Katalog, Großansicht, Druckliste, CSP
- `assets/app.js`: gesamte Oberfläche (ES-Modul, kein Build-Schritt), auch MIDI und Bluetooth
- `assets/collect.js`: Bilder einsammeln und einordnen, läuft in Node und im Browser
- `assets/style.css`: Gestaltung inklusive `@media print`
- `scripts/build-index.mjs`: erzeugt `data/gallery.json` (nicht von Hand ändern)
- `sources.json`: Quellen, Filter, Rubriken; `links.json`: externe Galerien
- `impressum.html`: Offenlegung und Datenschutz
- `.github/workflows/`: `update-gallery.yml` (montags, neue Sammlung), `pages.yml` (Veröffentlichung)

## Befehle (gelaufen am 26. 12. 2026, Node 22)
- `npm run serve`: Seite auf http://localhost:8080. Mit Playwright und Platzhalterbildern geladen, keine JS-Fehler.
- `node --check assets/app.js` (ebenso `assets/collect.js`, `scripts/build-index.mjs`): Syntaxprüfung.
- `npm run build` läuft im Workflow, zuletzt erfolgreich am 21. 12. 2026 (21.353 Bilder). `npm run build:quick` braucht Netz zu Wikimedia und kam in Claudes Cloud-Umgebung nicht durch.
- Automatische Tests gibt es nicht. Geprüft wird mit Playwright und nachgebauten Antworten bzw. Geräten.

## Feste Regeln
- Wenig Schrift, große Knöpfe, Bilder im Mittelpunkt; ohne Lesen bedienbar. Texte auf Deutsch.
- Lieber weniger Bilder als falsche. Nur frei lizenzierte Bilder, und nur verlinkt, nie im Repo.
- Urheber:in, Lizenz und Quelle stehen bei jedem Bild und auf jedem Ausdruck.
- Keine Werbung, kein Verkauf: Rund 1.100 Bilder sind nur nichtkommerziell frei.
- Keine Logos der Wiener Linien, kein Auftreten als offizielles Angebot.
- Schriften lokal lassen, kein externes JavaScript. Neue Adressen für `fetch` in der CSP eintragen.
- Schlüssel nur als GitHub Secrets.
- Nach Änderungen an CSS oder JS die Nummer `?v=` in `index.html` erhöhen, bei `collect.js` auch im Import in `app.js`.

## Entscheidungen
- Druck: A4 quer als Standard, Bild mittig und so groß wie möglich; hohe Einzelbilder im Hochformat.
- Rubrik-Kacheln sind alle gleich groß, Retro ist nur farblich hervorgehoben.
- Die Kopplung von zwei Geräten über ntfy.sh ist abgeschaltet (`PAIR_ENABLED = false`), weil der Dienst Nachrichten von fremden Webseiten ablehnt. Das nicht umgehen. Vorgeschlagen, aber nicht entschieden: Firebase.

## Ablauf
- Ein Push auf `main`, der `sources.json`, `collect.js`, `build-index.mjs` oder `update-gallery.yml` ändert, startet eine neue Sammlung (etwa 15 bis 25 Minuten).
- Nach jedem Merge `pages.yml` prüfen. Bei „No artifacts named github-pages“ den Workflow neu starten (`workflow_dispatch`), „Re-run“ half nicht.

## Am echten Gerät getestet
- 23. 12. 2026, Stand `963ec4a`, ROLI Lightpad per USB am Windows-PC: funktionierte nicht, vermutlich fehlt der ROLI-Treiber.
- 23. 12. 2026, Stand `df01719`, Bluetooth-MIDI am selben PC: Knopf sichtbar, Verbindung dort durch eine Richtlinie gesperrt.
- Offen, nur simuliert geprüft: Lightpad mit Treiber, Bluetooth-MIDI am Handy oder an einem PC ohne Sperre.
- Offen: Für den Ausdruck auf Papier ist kein Ergebnis festgehalten, geprüft sind nur Test-PDFs.
