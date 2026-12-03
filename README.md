# Straßenbahngalerie

Ein Ort, an dem Bilder von Wiener Verkehrsmitteln gesammelt sind: Straßenbahn, U-Bahn und Autobus der Wiener Linien, die Verkehrsbetriebe rund um Wien (Badner Bahn, S-Bahn, Regionalbusse) und viele historische Fotos. Gedacht für jemanden, der jeden Tag ein neues Bild ausdrucken möchte, ohne von einer Bildersuche überfordert zu werden.

## Bedienung

**Startseite**: ein großes *Bild des Tages* mit zwei großen Knöpfen:

- **Drucken**: druckt das Bild auf eine ganze A4-Seite (breite Bilder im Querformat).
- **Anderes Bild**: schlägt ein anderes vor.

Schon gedruckte Bilder merkt sich die Seite (im Browser des jeweiligen Geräts) und schlägt sie nicht wieder vor. Jeden Tag kommt so automatisch ein neues Bild. Darunter führen große Bildkarten in die Rubriken *Retro, Straßenbahn, U-Bahn, Autobus, Umland, Historisch*.

**Katalog** (nach Klick auf eine Rubrik), aufgebaut wie eine vorsortierte Bildersuche:

| | |
|---|---|
| Fahrzeugtyp | Leiste mit Typen samt Mini-Vorschau, z. B. E1, ULF, Flexity, Typ U, V, X, Gräf & Stift, Pferdetramway |
| Zeit | Balken-Zeitleiste nach Jahrzehnten (Balkenhöhe = Anzahl Bilder) |
| Reihenfolge | Gemischt · Alt → Neu · Neu → Alt · Nach Typ |
| Suche | Titel, Jahr, Typ, Urheber:in, z. B. `49`, `1975`, `ULF` |
| Großansicht | Klick aufs Bild, ← → oder wischen, großer Druck-Knopf |
| Druckliste | Mit ＋ sammeln, dann 1, 2 oder 4 Bilder pro Seite drucken |

Alle Filter stehen in der Adresse (z. B. `#k=retro&t=E1&j=1970`). Man kann also Lesezeichen setzen, und der Zurück-Knopf funktioniert.

**Retro** sammelt automatisch alle Fotos, die bis 1989 aufgenommen wurden. *Historisch* zeigt alte Fahrzeuge, etwa im Verkehrsmuseum Remise oder beim Tramwaytag, auch auf neuen Fotos.

### Tipp: Drucken ohne Dialog

Für ein Gerät, an dem nur gedruckt werden soll, kann man Chrome so starten, dass es ohne Druckdialog direkt auf den Standarddrucker druckt:

```
chrome --kiosk-printing https://70b185.github.io/Strassenbahngalerie/
```

Dann reicht ein einziger Tipp auf **Drucken**.

## So funktioniert es

- **Bildquellen:**
  - [Wikimedia Commons](https://commons.wikimedia.org): Kategorien zu Wiener Linien, Badner Bahn, S-Bahn, Wagentypen, Jahrzehnten.
  - [Europeana](https://www.europeana.eu): historische Fotos aus Archiven wie der Österreichischen Nationalbibliothek.
  - [Openverse](https://openverse.org): Flickr und andere Plattformen.
- **Nur frei lizenzierte Bilder.** Urheber:in und Lizenz stehen in der Großansicht und auf jedem Ausdruck.
- **Nur Passendes:** Bilder aus allgemeinen Kategorien (z. B. „Wiener Linien“, U-Bahn-Linien, Stationen) kommen nur hinein, wenn Titel oder Kategorie erkennbar ein Verkehrsmittel nennen. Archivfotos brauchen zusätzlich einen Wien-Bezug. Netzpläne, Logos, Fernzüge, Reisebusse und an andere Städte verkaufte Fahrzeuge werden aussortiert.
- **Jahr und Fahrzeugtyp** werden aus den Metadaten, den Commons-Kategorien (z. B. „Vienna tram type E1“, „Tram transport in Vienna in the 1960s“) und den Bildtiteln gelesen.
- **Die Bilder liegen nicht im Repo.** Gespeichert wird nur ein Verzeichnis (`data/gallery.json`) mit Links und Lizenzangaben.
- **Beste Auflösung:** Raster mit Vorschaubildern, Großansicht bis 1920 px, Druck und Download mit dem Original.
- **Automatisch aktuell:** Eine GitHub Action sammelt jeden Montag neu ein und veröffentlicht die Seite.

## Einrichten

1. **GitHub Pages aktivieren:** *Settings → Pages → Source: GitHub Actions* (erledigt).
2. **Bildersammlung erstellen:** *Actions → Bildersammlung aktualisieren → Run workflow*. Der erste Lauf dauert je nach Umfang 20–60 Minuten.
3. Optional, für mehr Treffer (jeweils als Repo-Secret unter *Settings → Secrets and variables → Actions*):
   - `EUROPEANA_KEY`: kostenloser Schlüssel von <https://pro.europeana.eu/page/get-api>. Ohne eigenen Schlüssel wird der stark begrenzte Demo-Schlüssel verwendet.
   - `OPENVERSE_CLIENT_ID` und `OPENVERSE_CLIENT_SECRET`: kostenloser Zugang über <https://api.openverse.org/v1/#tag/auth>. Ohne Zugang liefert Openverse höchstens etwa 240 Treffer pro Suchbegriff.

## Lokal ausprobieren

```bash
npm run build:quick   # kleine Testsammlung (oder: npm run build für alles)
npm run serve         # dann http://localhost:8080 öffnen
```

Benötigt Node ≥ 18 und Python 3 (nur für den kleinen Webserver).

## Quellen anpassen

Alles steht in [`sources.json`](sources.json):

- `tabs`: die Rubriken. `keywords` ordnen Bilder zu, `maxYear` macht eine Rubrik zur Zeit-Rubrik (Retro).
- `commons`: Commons-Kategorien mit Rubrik (`tab`), Suchtiefe (`depth`) und `strict` (nur Bilder mit erkennbarem Verkehrsbezug).
- `relevance`: Stichworte für diesen Verkehrsbezug.
- `types`: Fahrzeugtypen, aus Kategorienamen (`fromCategories`) oder Wörtern im Titel (`rules`).
- `europeana` / `openverse`: Suchbegriffe für die Archiv- und Foto-Suchen.
- `exclude` / `excludeFiles`: Muster für Kategorien bzw. Dateinamen, die nicht hineingehören.

## Aufbau

```
index.html                 Seite
assets/app.js              Galerie, Großansicht, Druckliste, Druck
assets/collect.js          Einsammeln von Commons/Openverse (Browser + Node)
assets/style.css           Gestaltung inkl. Drucklayout
scripts/build-index.mjs    erzeugt data/gallery.json
sources.json               Konfiguration der Quellen
.github/workflows/         wöchentliches Update + Veröffentlichung
```

Kein offizielles Angebot der Wiener Linien oder anderer Verkehrsbetriebe. Alle Fotos gehören ihren jeweiligen Urheber:innen und stehen unter den angegebenen Lizenzen.
