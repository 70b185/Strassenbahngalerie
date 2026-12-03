# Straßenbahngalerie

Ein Ort, an dem Bilder von Wiener Verkehrsmitteln gesammelt sind: Straßenbahn, U-Bahn und Autobus der Wiener Linien, dazu historische Fahrzeuge. Man kann sie durchblättern und ausdrucken.

## So funktioniert es

- **Bildquellen:** [Wikimedia Commons](https://commons.wikimedia.org) (direkt über die Kategorien zu den Wiener Linien) und [Openverse](https://openverse.org) (frei lizenzierte Fotos von Flickr und anderen Plattformen). Es werden nur Bilder mit freier Lizenz verwendet. Urheber:in und Lizenz werden in der Großansicht und auf jedem Ausdruck angegeben.
- **Die Bilder liegen nicht im Repo.** Gespeichert wird nur ein Verzeichnis (`data/gallery.json`) mit Links und Lizenzangaben, die Bilder selbst werden von den Quellen geladen.
- **Beste Auflösung:** Das Raster zeigt Vorschaubilder, die Großansicht eine Fassung mit bis zu 1920 px. Fürs Drucken und für den Download-Knopf wird das Original in voller Auflösung verwendet.
- **Automatisch aktuell:** Eine GitHub Action sammelt jeden Montag neu ein und veröffentlicht die Seite.
- **Ohne Verzeichnis:** Gibt es `data/gallery.json` noch nicht, lädt die Seite eine kleinere Live-Auswahl direkt von Commons.

## Bedienung

| | |
|---|---|
| Rubriken | Alle · Straßenbahn · U-Bahn · Autobus · Historisch (auch direkt verlinkbar, z. B. `#ubahn`) |
| Suche | Filtert nach Titel, Urheber:in und Datum, z. B. `ULF`, `49`, `1975`. Taste `/` springt ins Suchfeld |
| Großansicht | Klick auf ein Bild, dann ← → oder Wischen. `Esc` schließt |
| Drucken | **Drucken** in der Großansicht druckt das Bild auf eine ganze Seite (Querformat bei breiten Bildern) |
| Druckliste | Mit ＋ sammeln, dann über das Drucker-Symbol oben 1, 2 oder 4 Bilder pro Seite drucken |

## Einrichten

1. **GitHub Pages aktivieren:** *Settings → Pages → Source: GitHub Actions*. Hinweis: Bei privaten Repos ist Pages nur mit einem kostenpflichtigen GitHub-Plan verfügbar. Alternativ das Repo öffentlich machen.
2. **Bildersammlung erstellen:** *Actions → Bildersammlung aktualisieren → Run workflow*. Der erste Lauf dauert je nach Umfang 20–60 Minuten.
3. Optional mehr Openverse-Treffer: unter <https://api.openverse.org/v1/#tag/auth> einen kostenlosen Zugang anlegen und als Repo-Secrets `OPENVERSE_CLIENT_ID` und `OPENVERSE_CLIENT_SECRET` hinterlegen. Ohne Schlüssel liefert Openverse höchstens etwa 240 Treffer pro Suchbegriff.

## Lokal ausprobieren

```bash
npm run build:quick   # kleine Testsammlung (oder: npm run build für alles)
npm run serve         # dann http://localhost:8080 öffnen
```

Benötigt Node ≥ 18 und Python 3 (nur für den kleinen Webserver).

## Quellen anpassen

Alles steht in [`sources.json`](sources.json):

- `commons`: Commons-Kategorien mit Rubrik (`tab`) und Suchtiefe (`depth`). Fehlt `tab`, wird anhand der `keywords` der Rubriken zugeordnet.
- `openverse.queries`: Suchbegriffe für Openverse.
- `exclude` / `excludeFiles`: Muster für Kategorien bzw. Dateinamen, die nicht hineingehören, etwa Badner Bahn, ÖBB, Postbus, Netzpläne oder an andere Städte verkaufte Fahrzeuge.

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

Kein offizielles Angebot der Wiener Linien. Alle Fotos gehören ihren jeweiligen Urheber:innen und stehen unter den angegebenen Lizenzen.
