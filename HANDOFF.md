# Übergabe: Straßenbahngalerie

Stand: 4. Dezember 2026 · Live: <https://70b185.github.io/Strassenbahngalerie/> · Repo: `70b185/Strassenbahngalerie` (öffentlich, Branch `main`)

## Worum es geht

Eine Bildergalerie von Wiener Verkehrsmitteln (Wiener Linien, dazu Verkehrsbetriebe rund um Wien), gedacht für **einen Menschen mit Behinderung, der jeden Tag ein neues Bild ausdrucken möchte**. Es gibt keinen Dienst, der solche Bilder sinnvoll sammelt und so zeigt, dass man nicht überfordert wird. Daraus folgen die Leitlinien:

- **Wenig Schrift, große Knöpfe, Bilder im Mittelpunkt.** Die Startseite muss ohne Lesen bedienbar sein.
- **Ein vorsortierter Katalog** ähnlich der Google-Bildersuche: Rubriken, Fahrzeugtyp, Jahrzehnt, Sortierung.
- **Nur Bilder, die wirklich dazugehören.** Lieber weniger als falsche.
- **Bestmögliche Auflösung** für Druck und Download, auch wenn die Qualität sonst zweitrangig ist.
- **Retro ist ein Schwerpunkt.** Die Gestaltung ist an Wien angelehnt und leicht retro: Wiener Rot, Creme, Wagner-Grün, ein Logo wie ein altes Zielschild, Rubriken wie Emailschilder. **Keine Logos der Wiener Linien** und kein Auftreten als offizielles Angebot.
- Der Nutzer schreibt Deutsch, Antworten und Texte auf der Seite ebenfalls auf Deutsch.

## Was die Seite kann

- **Startseite:** großes *Bild des Tages*, je Tag stabil. Der Knopf **Drucken** druckt es auf eine A4-Seite, standardmäßig im Querformat (nur einzelne hohe Bilder im Hochformat), und zwar mit dem Original in voller Auflösung. **Anderes Bild** schlägt ein anderes vor. Gedruckte Bilder werden in `localStorage` (`sbg-printed`) gemerkt und nicht mehr vorgeschlagen. Bevorzugt werden Bilder mit mindestens 1.200 px Breite. Darunter liegen große Rubrik-Karten; alle gleich groß, Retro ist grün.
- **Katalog** (`#k=<rubrik>`):
  - Typ-Chips mit Mini-Vorschau (`t=`), Jahrzehnt-Zeitleiste (`j=`) und Sortierung (`s=` mit den Werten `old`, `new`, `typ`).
  - Suche, Raster im Blocksatz, das beim Scrollen nachlädt.
  - Alle Filter stehen in der Adresse, daher funktioniert der Zurück-Knopf.
- **Großansicht:** Vorschau zuerst, dann 1920 px. Blättern mit Pfeiltasten oder Wischen, großer Druck-Knopf, ＋ legt das Bild auf die Druckliste.
- **MIDI-Knopf:** In der Großansicht verbindet der MIDI-Knopf oben rechts (`#lb-midi`, nur sichtbar, wenn der Browser Web MIDI kann) einen MIDI-Controller. Der erste gedrückte Knopf (Note On, Control Change > 0 oder Program Change) wird in `localStorage` `sbg-midi` gemerkt (bei Noten nur die Tonhöhe, weil MPE-Controller wie das ROLI Lightpad den Kanal bei jeder Berührung wechseln; deren Bewegungsdaten wie CC 74 werden ignoriert) und blättert danach zum nächsten Bild. Erneut tippen weist einen anderen Knopf zu. Ist die Erlaubnis schon erteilt, verbindet sich die Seite beim Laden von selbst. Geht in Chrome/Edge, nicht in Safari; Firefox nur mit Zusatz-Erlaubnis.
- **Bluetooth-MIDI:** Daneben verbindet der Bluetooth-Knopf (`#lb-ble`, nur wo es Web Bluetooth gibt, also Chrome/Edge) einen Bluetooth-LE-MIDI-Controller direkt mit der Seite, ohne Kopplung in Windows. Die Pakete zerlegt `parseBleMidi`, danach gilt derselbe gemerkte Knopf wie bei Web MIDI. Bei kurzem Verbindungsverlust wird bis zu 5-mal still neu verbunden. Nach dem Neuladen muss man den Controller einmal neu auswählen (außer der Browser kennt `navigator.bluetooth.getDevices`).
- **Handy und PC koppeln (abgeschaltet, `PAIR_ENABLED` in `app.js`):** ntfy.sh lehnt Nachrichten von fremden Webseiten ab, es braucht einen anderen Dienst, z. B. Firebase. Der Knopf `#lb-pair` in der Großansicht zeigt einen 8-stelligen Code (`localStorage` `sbg-pair`), der am anderen Gerät eingegeben wird. Danach zeigen beide Geräte immer dasselbe Bild, egal wo geblättert wird. Gedacht für den Fall, dass der Bluetooth-Controller am Handy hängt und der PC kein Bluetooth darf. Übertragen wird nur die Bild-ID über den Dienst **ntfy.sh** (kein Konto, Gratis-Limit 250 Nachrichten am Tag und Anschluss). Das Handy muss die Seite offen und den Bildschirm an haben; mit verbundenem Controller hält die Seite ihn per Wake Lock wach.
- **Liste „Gedruckt“:** Gedruckte Bilder kommen automatisch auf diese Liste (`localStorage` `sbg-printed`, in Reihenfolge des Hinzufügens). In der Großansicht markiert der Drucker-mit-Haken-Knopf (`#lb-done`) ein Bild von Hand als gedruckt oder nimmt es wieder herunter. Bilder auf der Liste sind in Katalog, Rubrik-Karten und Bild des Tages **ausgeblendet**. Der Schalter `#hide-printed` im Katalog (gespeichert in `sbg-hide-printed`, standardmäßig an) blendet sie wieder ein. Die Liste selbst ist die Pseudo-Rubrik `#k=gedruckt` (zuletzt gedruckt zuerst), dazu gibt es eine grüne Karte auf der Startseite. Die Liste gilt pro Gerät und Browser.
- **Tägliche Reihenfolge:** Die Sortierung „Gemischt“ ordnet nach `dayHash(Datum + id)`. So gibt es jeden Tag eine neue Reihenfolge, die innerhalb des Tages gleich bleibt.
- **Links** (`#k=links`, Karte auf der Startseite, Tab „Links“): Liste externer Bildergalerien aus `links.json` (Gruppen + Einträge mit `title`, `url`, `text`, `group`). Gedacht für Angebote, die lizenzrechtlich nicht direkt eingebunden werden dürfen. Neue Links einfach dort eintragen, die Seite muss dafür nicht neu gebaut werden.
- **Druckliste:** 1, 2 oder 4 Bilder pro Seite (`localStorage` `sbg-basket`). Jeder Ausdruck trägt eine kleine Urheber- und Lizenzangabe.
- **Rubriken:** Retro (alle Fotos bis 1989, automatisch über `maxYear`), Straßenbahn, U-Bahn, Autobus, Umland (Badner Bahn, S-Bahn, CAT, Regional- und Vertragsbusse), Oldtimer (Museum, Remise, Tramwaytag, Nostalgie; die Rubrik-ID heißt aus historischen Gründen `historisch`).
- **Tipp für das Druckgerät:** Mit `chrome --kiosk-printing <URL>` druckt Chrome ohne Dialog.

## Aufbau

```
index.html               Seite (Startseite, Katalog, Großansicht, Druckliste, SVG-Icons)
assets/app.js            gesamte Oberflächenlogik (ES-Modul, kein Build-Schritt)
assets/collect.js        Einsammeln und Klassifizieren; läuft in Node UND im Browser
assets/style.css         Gestaltung inkl. @media print (A4, benannte Seite "quer")
assets/icon.svg          Favicon
scripts/build-index.mjs  erzeugt data/gallery.json (Optionen --quick, --no-openverse, --no-europeana)
sources.json             gesamte Konfiguration der Quellen (siehe unten)
data/gallery.json        erzeugtes Verzeichnis (~9 MB, wird vom Workflow committet)
.github/workflows/update-gallery.yml   montags 03:17 UTC, manuell, und bei Push auf sources.json/collect.js/build-index.mjs
.github/workflows/pages.yml            Veröffentlichung auf GitHub Pages bei jedem Push (und per Dispatch nach dem Update)
```

Die **Bilder liegen nicht im Repo.** Gespeichert sind nur Links, Lizenz, Urheber, Jahr, Typ und Rubriken. Fehlt `data/gallery.json`, lädt die Seite im Browser direkt eine kleine Live-Auswahl von Commons.

### Datenfluss

1. **Wikimedia Commons:** `crawlCommons` durchsucht die Kategorien aus `sources.json.commons` in die Breite (`depth`), mit 2 parallelen Anfragen, 250 ms Pause und Retry-After bei HTTP 429.
2. **Openverse:** `crawlOpenverse` (Flickr u. a., ohne Wikimedia).
3. **Europeana:** `crawlEuropeana` (historische Archivfotos, nur `reusability=open`).
4. **Kulturpool:** `crawlKulturpool` (seit 4. 12.). Liefert die CC0-Fotos und -Ansichtskarten des **Wien Museum** über die öffentliche API `api.kulturpool.at/v2/search` (ohne Schlüssel, ohne Ratenlimit). IDs `k:<uuid>`, Quelle `kulturpool`.
5. **Abschluss:** `finalize` ergänzt die Rubriken mit `maxYear` (Retro) und mischt stabil. `pack` erzeugt das kompakte Format.

### Kompaktes Format in `gallery.json`

- **Commons-Einträge:** `f` (Pfad unter `upload.wikimedia.org/wikipedia/commons/`), `ts` (Dateiname der 500px-Vorschau), `w`, `h`, `g` (Rubriken), `vt` (Fahrzeugtypen), `y` (Jahr) oder `dc` (Jahrzehnt), `a` (Urheber), `l` (Lizenz), `t` (Titel, nur wenn er vom Dateinamen abweicht).
- **Andere Quellen:** `i`, `s`, `th`, `o`, `p`, `t` sowie `nd: 1`, wenn die Bildgröße unbekannt ist. Dann übernimmt die Kachel das Seitenverhältnis nach dem Laden.
- **Rückverwandlung:** `unpack` macht daraus `{id, src, t, th, v, o, p, w, h, a, l, y, dc, vt, tabs}`. Dabei ist `v` die Großansicht mit 1920 px und `o` das Original für den Druck.

### `sources.json`

| Schlüssel | Bedeutung |
|---|---|
| `tabs` | Rubriken mit `keywords` (Regex), `maxYear` für Retro |
| `commons` | Kategorien: `tab`, `depth`, `strict` (allgemeine Kategorie: der **Bildtitel** muss ein Verkehrsmittel nennen, außer die Kategorie ist eine Fahrzeugtyp-Kategorie; die `tab` der Wurzel wird dann nicht vergeben) |
| `relevance` | Stichworte für den Verkehrsbezug (für `strict` und Europeana) |
| `types` | `fromCategories` (Typ aus Kategorienamen, z. B. `Vienna tram type E1` ergibt `E1`), `rules` (Typ aus Titel-Wörtern); beide mit `tab`, sodass der Typ die Rubrik setzt; dazu `aliases` |
| `exclude` / `excludeFiles` | Regex für Unterkategorien bzw. Dateinamen (andere Städte, Fernzüge, Netzpläne, Fahrpläne, Logos …) |
| `kulturpool` | `dataProviders`, `titleMustMatch` (der Titel muss ein Verkehrsmittel nennen), `exclude`, `excludeTypes` (dcType wie Kartographie, Stereofotos), `tabs` (erlaubte Rubriken, ohne Oldtimer) |
| `openverse`, `europeana` | Suchbegriffe; `mustMatch` bzw. `mustMatchPlace` erzwingen einen Wien-Bezug; Rubrik der Suche nur als Rückfall |

## Aktueller Stand der Daten

Letzter vollständiger Durchgang (16:32 UTC): **21.288 Bilder**.

- **Quellen:** Commons 19.363, Flickr 1.890, Europeana 34.
- **Rubriken:** Straßenbahn ~15.000, U-Bahn ~4.500, Retro ~3.500, Oldtimer ~2.500, Umland ~1.900, Autobus ~1.600.
- **Prüfungen:** Retro enthält nur Bilder bis 1989, es gibt keine Duplikate, 15.000 Bilder haben mindestens 1.200 px Breite.
- **Läuft gerade:** ein Durchgang mit den bereinigten Bildadressen (siehe unten).

Die Gesamtprüfung am 3. 12. mit echten Daten und Playwright verlief erfolgreich: Startseite, Anderes Bild, Drucken, gedruckte Bilder merken, alle Rubriken, Typ- und Jahrzehnt-Filter, alle Sortierungen, Suche, Nachladen, Großansicht, Druckliste mit 1, 2 und 4 Bildern pro Seite, Zurück-Knopf, Desktop und Handy, keine JS-Fehler.

## Wichtige Erkenntnisse und Fallstricke

- **Wikimedia hängt `?utm_source=…` an Bildadressen** (`url`, `thumburl`). Weil die Adressen zusammengesetzt werden, zerstörte das alle Commons-Bilder. Seit Commit `36eb0a5` entfernt `stripQuery` den Zusatz beim Einsammeln *und* in `unpack`, also auch für ältere Verzeichnisse. Ändert sich das Adressformat wieder, zuerst hier nachsehen.
- **Commons drosselt** bei zu vielen parallelen Anfragen (HTTP 429). Fehlgeschlagene Kategorien fehlen dann stillschweigend. Deshalb nach jedem Durchgang im Log nach `! … HTTP 429` suchen.
- **Commons-Kategorien sind tückisch:**
  - „Historical trams in Vienna“ enthält ganze Typ-Kategorien wie E1 oder c4 mit neuen Fotos. Deshalb gibt es *Oldtimer* statt „Historisch“.
  - Der historische Tram-Typ „D“ ist nicht der Flexity, der hat einen eigenen Regel-Typ „Flexity (D)“.
  - „U1“ ist sowohl ein Fahrzeugtyp als auch ein Linienname.
- **Nachtbus-Muster** wie `N\d` verwechselten den Stadtbahn-Typ N1 mit einem Bus und wurden entfernt.
- **Europeana** liefert vor allem Treffer außerhalb Wiens (z. B. Graz). Der Ortsfilter lässt nur wenig durch. Schwedische Titel („Spårvagn i Wien“) fallen derzeit am `relevance`-Filter durch. Man könnte dort `spårv` ergänzen.
- **Ortsfilter nur als ganzes Wort** (`placeMatcher` in `collect.js`, seit 4. 12.): Vorher reichte ein Teilwort. So kamen über Europeana Berliner Hochbahn-Ansichtskarten („Wienerstraße“ in Kreuzberg), Basel, Temeswar und sogar Gesteins- und Pflanzenbelege des Naturhistorischen Museums Wien herein (Ort nur in der Beschreibung). Über Openverse kamen die Metro in Washington (Endstation „Vienna“, Virginia), eine Münchner S-Bahn („s-bahn“) und Fremdes über „baden“. Jetzt gilt:
  - Bei Europeana müssen Ort und Verkehrswort im **Titel** stehen.
  - Für beide Quellen gibt es eine eigene `exclude`-Liste.
  - Bei Openverse kommt die Rubrik zuerst aus dem Titel. Die Schlagworte („wien bus u-bahn s-bahn“) haben vorher ein Straßenbahnfoto in vier Rubriken gesteckt.
- **Die Arbeitsumgebung von Claude** erreicht weder Wikimedia noch github.io noch api.kulturpool.at (Proxy); WebFetch kommt an die Kulturpool-API heran und eignet sich für Stichproben. Getestet wird mit Mocks (`fetch` ersetzen) und Playwright, wobei Bildanfragen auf lokale Platzhalter umgeleitet werden. `gh` funktioniert, Repo-Secrets lassen sich darüber aber **nicht** setzen (HTTP 403).

## Geprüfte und abgelehnte Quellen

- **bahnbilder.de:** steht jetzt als Link in `links.json`. Die Rechte liegen bei den einzelnen Fotograf:innen, eine Nutzung ist nur mit deren direkter Zustimmung erlaubt (siehe Impressum der Seite). Eine automatische Aufnahme ist deshalb nicht zulässig. Möglich wäre nur, einzelne Fotograf:innen um Erlaubnis zu bitten, oder ein reiner Link zur Wien-Kategorie.

## Offene Punkte

1. **API-Schlüssel:** Seit dem 3. 12. abends kommen alle Schlüssel an; das Log zeigt dazu „Europeana-Schlüssel gesetzt: ja“ und „Openverse: mit Zugangsschlüssel“. Openverse erlaubt mit Zugang höchstens 50 Treffer pro Seite; bei 200 kamen 0 Bilder zurück. Lehnt Openverse den Zugang ab, macht der Crawler ohne Schlüssel weiter und schreibt das ins Log. Der Zugang bringt kaum mehr Treffer (~1.700 statt ~1.900), weil Openverse die Treffer pro Suche begrenzt. Mehr Bilder gäbe es nur über zusätzliche Suchbegriffe.
2. **Etwa 300 Bilder ohne Rubrik** (Titel nur aus Nummern) erscheinen nur unter „Alle“.
3. **Für den Druck** würden größere Flickr-Fassungen helfen (Openverse liefert meist ~1024 px). Wikimedia-Originale über 40 MP (133 Stück) brauchen beim Drucken lange; nach 25 s greift der Rückfall auf die 1920-px-Fassung.
4. **Wien Museum** – erledigt am 4. 12., über den Kulturpool:
   - Die eigene API der Online Sammlung darf laut Wien Museum nicht weiterverwendet werden.
   - Der Kulturpool (am NHM Wien) bekommt die Daten offiziell vom Wien Museum und hat eine offene Such-API. Zum Stichwort Straßenbahn findet er ~2.000 Objekte, alle CC0.
   - Aufgenommen werden nur Objekte, deren Titel ein Verkehrsmittel nennt. Otto Wagners Stadtbahn-Pläne (Grundriss, Aufriss, Entwurf) sind ausgeschlossen, ebenso Dubletten: Bei gleichem Titel und Jahr bleibt nur das größte Bild, weil das Museum viele Ansichtskarten mehrfach besitzt. Hausnummern („152a“) werden vor der Einordnung entfernt, damit sie nicht als Buslinie gelten.
   - **Einschränkung:** Die Bilder sind nur ~1.000 px breit (`isShownBy`, WebP). Das IIIF-Manifest bietet nichts Größeres. Größere Fassungen gibt es nur über den Download-Knopf auf der Museumsseite, und den darf man nicht maschinell abrufen.
   - Weitere Anbieter im Kulturpool (WIFAR, Volkskundemuseum) haben nur wenige passende Bilder; man könnte sie in `dataProviders` ergänzen.
5. **Mögliche Erweiterungen:**
   - mehr Retro-Quellen, z. B. ÖNB Labs; der Kulturpool hat auch OAI-PMH und tägliche Datensätze
   - Openverse-Suchen nach Fahrzeugtypen
   - ein „Lieblings“-Merker
   - eine eigene Ansicht „schon gedruckt“

## Rechtliches und Sicherheit (8. 12. 2026)

- **Urhebernennung:** `creditNodes` in `app.js` zeigt Urheber:in, Lizenz (verlinkt) und Quelle beim Bild des Tages (`#today-credit`) und in der Großansicht. Der Lizenz-Link kommt aus `licenseUrl` in `collect.js` (aus dem Lizenznamen abgeleitet; `lu` wird nur gespeichert, wenn er davon abweicht). Urhebertexte werden erst nach 300 Zeichen gekürzt. Commons-„Attribution“ heißt auf der Seite „Freie Nutzung mit Namensnennung“.
- **Schriften** liegen in `assets/fonts/` (Barlow, OFL), es gibt keine Verbindung zu Google Fonts mehr. Nicht wieder extern einbinden (DSGVO).
- **`impressum.html`:** Offenlegung nach § 25 MedienG und Datenschutzhinweis.
- **Content-Security-Policy** als `<meta>` in `index.html`: nur eigene Skripte; Bilder von beliebigen https-Quellen; `fetch` nur zur eigenen Seite und zu `commons.wikimedia.org`. Neue Datenquellen im Browser dort ergänzen. Adressen aus fremden Daten laufen durch `safeUrl` (nur http/https).
- **Werbung oder Verkauf nur nach Prüfung:** ~1.100 Flickr-Bilder sind „nicht kommerziell“ (NC).

- **Zwischenspeicher:** `index.html` lädt CSS und JS mit `?v=<Datum>`. Nach Änderungen an `style.css`, `app.js` oder `collect.js` die Nummer dort (und im Import oben in `app.js`) erhöhen, sonst sehen Besucher bis zu 10 Minuten die alte Fassung.

## Arbeitsweise

- Commits enden mit `Co-Authored-By`/`Claude-Session`. Direkt auf `main` pushen ist üblich. Vorher `git pull --rebase`, weil der Workflow `data/gallery.json` committet.
- Ein Push auf `sources.json`, `assets/collect.js` oder `scripts/build-index.mjs` startet einen neuen Durchgang (ca. 15–25 min) und bricht einen laufenden ab.
- Lokal testen mit `npm run build:quick` (braucht Netz zu Wikimedia) und `npm run serve`.
