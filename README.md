# 360° – around the globe

Interaktive Scroll-Geschichte über mein Online-Jahr 2026 (Google-Maps-Orte, Suchverlauf, Schritte).

## Starten
Keine Installation nötig. Entweder `index.html` per Doppelklick öffnen oder (besser) einen lokalen Server starten:

    python3 -m http.server 8000      # dann http://localhost:8000 öffnen

oder in VS Code die Erweiterung "Live Server" benutzen.

## Ordner
- `index.html` – Aufbau der Seite (Screen 1 bis 4)
- `css/style.css` – Farben, Schriften, Layout (Farben oben unter `:root`)
- `js/main.js` – Scroll-Fortschritt, Hintergrund-Blur, Übergänge, Ring um die 0
- `js/stars.js` – Sterne (Startscreen und Raster)
- `js/game.js` – Knopf, Ladebalken, Flackern, Koordinaten (Nachkommastellen: Konstante `DECIMALS` ganz oben)
- `js/globe.js` – Globus (Canvas, ohne Bibliothek): drehen, zoomen, Pin, erhöhter Bogen
- `js/guess.js` – Screen 3 + 4: Raten, prüfen, Auflösung (Pin → Drehen → richtiger Ort → Bogen + Entfernung)
- `js/overview.js` – Screen 5: runde Weltkarte (Blick auf den Nordpol) mit allen gespeicherten Orten; nahe Orte werden ein größerer Kreis, „Europa“ zoomt hinein
- `js/searches.js` + `data/searches.js` – Screen 6–8: das Milchglas (wandert durch die Screens, Punkte = kommende Themen, Jahres-Knöpfe bleiben stehen)
- `js/top.js` + `data/topplaces.js` – Screen 7 (meistgesuchter Ort) und Screen 8 (Top-10-Balkendiagramm), pro Jahr
- `data/cities.js` – Städte ab 100.000 Einwohnern, nur für den Namen des geratenen Ortes
- `data/countries.js` – Küsten, Ländergrenzen und Länder (für das Land eines Ortes und scharfe Linien beim Zoomen)
- `assets/earth-gray.jpg` – Graustufen-Erdbild (4096 × 2048)
- `data/places.js` – die 135 gespeicherten Orte (`pool: true` = darf gezogen werden)
- `assets/fonts/` – Bruno Ace und Akshar (SIL Open Font License, siehe LICENSE-Dateien)

## Quellen und Lizenzen
- Städte: GeoNames (https://www.geonames.org), Lizenz CC BY 4.0 – Namensnennung nötig, bitte auch auf der fertigen Seite nennen.
- Erdbild: NASA Blue Marble (gemeinfrei), hier in Graustufen umgerechnet.
- Länder und Grenzen: Natural Earth (gemeinfrei), über das npm-Paket `world-atlas` (50m). Deutsche Ländernamen: `i18n-iso-countries` (MIT).

## Was noch kommt
Meistgesuchter Ort, Rad mit Diagrammen, Endkarte. Wer hochscrollt und den Knopf erneut hält, bekommt einen neuen Ort
(Event `t360:roll` setzt Screen 3 und 4 zurück).

## Suchanfragen (Screen 6)
Zahlen in `data/searches.js` (aus Suchverlauf_Auswertung.xlsx, Blatt Überblick): Suchen + angesehene Orte + Routen pro Jahr. 2026 geht nur bis 12.11.

## Top-Orte (Screen 7 + 8)
Daten in `data/topplaces.js` (Suchvorgänge pro Ort, 30-Minuten-Regel). Die vorderen Plätze sind Alltagsorte (Zuhause, Schule, Hochschule): Namen dort bei Bedarf ändern. Einstellungen: `BAR_H` (Länge des längsten Balkens = Scrolllänge) und `TICK_STEP` (Abstand der Hilfslinien) in `js/top.js`.

Screen 8: links "mein Ort" (Suchen pro Jahr aus `jahre` in `data/places.js`), dann Platz 1 bis 10. Alle Jahre haben denselben Maßstab. Am Ende zoomt das Diagramm raus (`m6` in `js/main.js`): alle drei Jahre übereinander, Klick auf einen Balken wählt das Jahr, Namen der anderen Jahre stehen am Balkenende (Jahresfarben: `.bar.y2026/y2025/y2024` in `css/style.css`).

## Jahresrad und Bergkette (Screen 9)
Daten in `data/timeline.js` (Einträge pro Monat und pro Tag 2024 bis 2026, plus die aktivsten Reisetage als `peaks`). Code in `js/wheel.js`:
das Glas ist die Nabe des Rads, drei Ringe (innen 2024, außen 2026) mit 12 Zacken, ein Klick auf eine Zacke zeigt die Tage des Monats als Bergkette.
Einstellungen oben in `js/wheel.js`: `WHEEL_SIZE_DESKTOP`, `DETAIL_SCALE`, `SPIKE_LEN`, `SPIKE_WIDTH`. Scrollstrecke: `m7Raw` in `js/main.js`, `#scroller.has-map` in `css/style.css`.

## Offen / Merken
- Noch offen: Entscheidung, ob bei der Karte echte Kartenkacheln eingebunden werden (`TILES` in js/karte.js, bisher leer = nur Länderflächen und Raster).
- GeoNames-Namensnennung (CC BY 4.0) auf der fertigen Seite; Alltagsorte in `data/topplaces.js` und `data/timeline.js` vor dem Veröffentlichen prüfen.


## Uhrzeit (Screen 10)
- `js/clock.js`: Halbkreis (0 Uhr links, 12 oben, 24 rechts), 7 Ringe = Wochentage (innen Montag), Helligkeit = Einträge, alle Jahre gleicher Maßstab. Einstellungen oben in der Datei (`SIZE_DESKTOP`, `BASE_Y`, `HUB`, `BRIGHT_EXP`).
- Daten: `data/uhrzeit.js` (Heatmap je Jahr 2024–2026 und pro Ort die Zeitpunkte neuer Suchvorgänge). Summen stimmen mit der Excel-Auswertung überein (5126 / 7429 / 8865).
- Scroll: `m8 = (y−13.1H)/0.9H`, `#scroller.has-map` ist jetzt 1560vh.

## Schritte (Screen 11 bis 13)
- `js/steps.js`, Daten in `data/schritte.js` (aus dem Apple-Health-Export: Schritte pro Tag 1.1.2025 bis 10.11.2026, Kilometer aus DistanceWalkingRunning; Februar 2026 mit eigenen Werten ergänzt; 2024 bewusst ohne Daten).
- 11: Punktewand, 1 Punkt = 1.000 Schritte, das Glas zählt hoch (Glas wird hier dichter: CSS-Variable `--gs`). 12: zwölf Strahlen (Durchschnitt pro Tag und Monat, gleicher Maßstab für alle Jahre). 13: Klick auf einen Monat zeigt die Tage als Punkte, orange = Besuchstag von "mein Ort" (`besucht` in data/places.js).
- Scroll: `m9 = (y−14.6H)/0.9H`, `m10 = (y−16.1H)/0.9H`, `#scroller.has-map` 1860vh. Einstellungen oben in steps.js (`DOT_STEPS`, `RAY_HALF`, `AXIS_MAX`, `AXIS_STEP`).
- Vergleich "weiter als von München nach …": Luftlinie, Liste in data/schritte.js (`vergleiche`).
- Alltagsorte/Privatsphäre: die Schrittdaten sind persönlich, das Repo bleibt privat.

## Orte gesamt (Screen 14) und Sankey (Screen 15)
- `js/orte.js` (Halbkugel aus Milchglas, Fläche = Anteil besuchter Orte, Bänder = Jahr des letzten Besuchs; unten spiegelt sich unscharf, was noch fehlt; weißer Punkt = mein Ort) und `js/sankey.js` (Canvas: Kontinent, Liste, Besuch; weißer Streifen = mein Ort, Hover über Knoten, Jahres-Knöpfe heben das Jahr hervor). Beide lesen `data/places.js`; die Statistik steht in `T360.places`.
- Kontinent wird aus den Koordinaten berechnet (`cont()` in js/orte.js; Istanbul-Ostseite = Asien).
- Scroll: m11 (17,6 bis 18,5 H) Glas wird zur Halbkugel, m12 (19,1 bis 20,0 H) Sankey läuft ein, m13 (20,6 bis 21,5 H) mein Ort leuchtet auf. `#scroller.has-map` ist jetzt 2300vh hoch (m12 läuft 19,1 bis 20,5 H, m13 ab 21,0 H).
- Die Überschrift wechselt die Ecke: Orte unten rechts, Sankey oben rechts (Grafik und Überschrift liegen sich gegenüber).

## Karte (Screen 16) und Abschluss (Screen 17)
- `js/karte.js`: zoombare Karte (Web-Mercator, Canvas) nur mit den Orten der Liste von "mein Ort". Linien mit Entfernungen (Luftlinie, Großkreis) führen von "mein Ort" zu allen anderen; ein Klick auf einen anderen Ort setzt ihn als Ausgangspunkt (Knopf "zurück zu mein Ort"). Im Überblick tragen nur der nächste und der weiteste Ort eine Zahl; beim Hineinzoomen kommen mehr Zahlen, Meter, die Abstände der Nachbarn (gestrichelt) und Pfeile zu Orten außerhalb des Bildes (Tippen fährt dorthin) dazu. Mini-Übersicht oben rechts, Maßstab unten links.
- Kamerafahrt per Scroll (m15): Überblick, dann die Gruppen von dicht beieinander liegenden Orten (Gruppen mit "mein Ort" zuerst, höchstens `MAX_TOUR_CLUSTERS`), dann wieder der Überblick. Gruppen: Einzelverkettung mit 3 % der größten Ausdehnung der Liste (mindestens 1,5 km, höchstens 60 km). Wer selbst zieht oder zoomt, übernimmt die Kamera; sobald weitergescrollt wird, fährt sie wieder von selbst. Bedienung: ziehen = verschieben, Strg + Mausrad (oder Pinch auf dem Trackpad) und die Knöpfe +, – = zoomen, ⌂ = alle Orte.
- Grundkarte: Länderflächen aus `data/countries.js`. Bei starkem Zoom (ab Zoomstufe 9) blenden sie in ein Raster über. Für Straßen kann oben in js/karte.js bei `TILES` eine Kartenkachel-Adresse eingetragen werden (z. B. `https://basemaps.cartocdn.com/dark_nolabels/{z}/{x}/{y}.png`); dann die Namensnennung beachten (`TILE_ATTR` steht unten auf der Seite). Dabei gehen Anfragen an den Kartenanbieter. Ohne Eintrag bleibt die Seite komplett offline.
- `js/finale.js`: große Erdkugel (WebGL, `assets/earth-gray.jpg`) steigt von unten ins Bild und dreht sich von selbst (`ROT_SPEED`). Alle gespeicherten Orte leuchten in den Jahresfarben, "mein Ort" als Ring. Darüber das 360° mit dem Ring um die Null. "Neuer Ort" spult zu Screen 2 zurück (dort wieder Knopf halten), "Zum Anfang" ganz nach oben.
- Scroll: m14 (22,0 bis 22,9 H) Sankey -> Karte, m15 (23,0 bis 25,6 H) Kamerafahrt, m16 (25,7 bis 26,6 H) Karte -> Abschluss. `#scroller.has-map` ist jetzt 2760vh hoch. Die Jahres-Knöpfe blenden beim Abschluss aus (`T360.yearsFade`).
- Daten-Korrektur (10.12.): die Orte der Liste Interrail (Tâmpa, Peleș, Golden Sands, Rila NP, Carpathian Mountains) und die drei Orte in Sofia aus Ostost standen mit 2026, waren aber 2025 (Interrail-Reise, passt zu den Schritten). Jetzt 2025.
- Die Karte ist ab hier der einzige Screen mit Zoom und Verschieben per Hand; auf dem Handy gibt es nur die Knöpfe und Tippen (ein Finger scrollt weiter die Seite).


### Datenkorrektur 2 (Dez 2026)
Prag-Besuche (Kafka-Kopf, Prager Burg) von 2026-09-25 auf 2025-09-25 korrigiert (Besuch war 2025). Besuchte Orte pro Jahr jetzt: 2026: 27, 2025: 40, 2024: 10.

### Datenkorrektur 3 (Dez 2026)
Sofia (Liste Interrail): Besuch von 2025-06-01 auf 2025-06-21 korrigiert (zusammen mit den anderen Sofia-Orten dieses Tages). Die Interrail-Reise beginnt dadurch am 6. Juni (Zagreb).

## Neue Reihenfolge (Dez 2026)
1. Start 360° · 2. Intro „Worum geht's hier?" (`#intro`) · 3. Suchanfragen-Zahl (2024/25/26) · 4. Meistgesuchter Ort · 5. Top 10 (alle Jahre) · 6. Reisen (`js/reisen.js`) · 7. Planung (`js/planung.js`).
Die Seite endet vorerst bei der Planung. Die Planung ist erst erreichbar, wenn eine Reise ausgewählt wurde (Klasse `.has-trip` am Scroller).

**Scroll (in Bildschirmhöhen, `SEG` in `js/main.js`):** m2 3.4 · m3 4.7 · m4 6.0 · m5 7.3 · m6 8.6 · m7 9.9 (Glas wird zum Globus) · mz 11.1 (Zoom auf Europa) · mp0 12.8 · mp1 14.0.

**Reisen (`js/trips.js`)** werden beim Laden aus `window.PLACES` berechnet. Einstellungen oben in der Datei: `GAP_DAYS` (Pause zwischen zwei Reisen, 7 Tage), `NAMES` (Namen nach Startdatum), `PLAN_RADIUS_KM` (700), `COLORS` (Linienfarben je Jahr).
Geplant = Orte aus den Listen der Reise, die auf der Reise besucht oder nie besucht wurden, höchstens 700 km vom nächsten Reiseort entfernt und aus derselben Liste; „geplant" heißt: erste Suche vor Reisebeginn.
**Reisen-Screen (`js/reisen.js`):** Globus in rundem Fenster, Scroll zoomt auf Europa (bei der USA-Reise auf die USA), Hover zeigt Name und Zahl der Orte, Klick wählt aus, „Weiter" springt zur Planung. Einstellungen: `GLOBE_VIEW`, `FIT`, `MIN_Z`, `MAX_Z`.

**`parked/`**: alte Screens (Raten, Polarkarte, Jahresrad, Uhrzeit, Schritte, Orte, Sankey, Karte, Finale) samt Daten und `screens-parked.html`. Nichts gelöscht – sie hängen an „mein Ort" und kommen mit dem Raten am Ende zurück.

## Die Reise, Tag für Tag (Screens 8 bis n, `js/tage.js`)
Nach der Planung bekommt jeder Tag der gewählten Reise einen eigenen Screen (Scroll: eine Bildschirmhöhe pro Tag; die Länge der Seite setzt `tage.js` selbst, `BASE_VH` + Anzahl Tage).
- **Links die Karte** (Canvas, Länder aus `data/countries.js`): heutige Orte orange, bisheriger Weg lila gepunktet. Beim nächsten Tag zoomt die Karte raus und wächst mit; an der neuen Strecke steht der Abstand zum letzten Ort („278 km seit Neapel“, ohne Stadtnamen „seit Tag 4“). Städtenamen kommen aus `data/cities.js` (GeoNames, CC BY 4.0).
- **Rechts**: „Tag n“, Datum, besuchte Orte (Reihenfolge im Tag ist unbekannt: nächster Nachbar vom letzten Ort des Vortags) und der Ring. In der Mitte stehen die Gesamtschritte der Reise, jeder Tag hat einen Abschnitt (Größe = Anteil), kommende Tage sind ein grauer Ring.
- **Einstellungen oben in `tage.js`:** `RING_R` / `RING_W` (Ring-Radius und Dicke: größeres `RING_W` = dickerer Ring), `GAP_DEG`, `MAX_STACK` (Tage ohne Ort stehen mit auf dem nächsten Screen, bis zu 3 untereinander, mehr als Bereich „Tag 2–6“; der Ring zählt immer alle Tage), `ALL_DAYS_UP_TO` (bis dahin stehen Tagesnummern am Ring), `MIN_EXTENT_KM`, `MAX_LIST`.
- Tage ohne gespeicherten Ort bekommen keinen eigenen Screen, sie stehen mit auf dem Screen des nächsten Tages mit Ort (z. B. „Tag 5, Tag 6, Tag 7“ untereinander, im Ring alle orange). Für 2024 gibt es keine Schritte-Daten (USA-Reise): dort sind alle Abschnitte gleich groß und in der Mitte steht die Zahl der Tage.
- Daten: `data/schritte.js` und `data/cities.js` liegen jetzt wieder in `data/` (vorher `parked/data/`).

## Die Schluss-Screens (js/ende.js)

Nach dem letzten Tag der gewählten Reise kommen drei Screens (je 1,6 Bildschirmhöhen Scroll-Weg, `SLOT` in `js/ende.js`):

1. **Fazit** – Stempel wie im Reisepass (Reisename, Datum, Tage, Orte, große Zahl = Kilometer zu Fuß; ohne Schrittdaten, z. B. USA 2024, die Luftlinie). Rechts Kennzahlen und der Vergleich mit **München → Augsburg** (`AUG_KM`, aus `window.SCHRITTE.vergleiche`). Kilometer zu Fuß = Schritte der Reise × (Jahreskilometer / Jahresschritte) aus `window.SCHRITTE.summe`.
2. **Reisen im Vergleich** – jede Reise (alle aus `T360.trips`) als Sternbild, alle im gleichen Kilometer-Maßstab; die gewählte Reise hat einen orangen Rahmen; Hover hebt eine Reise hervor.
3. **Schritte pro Jahr** – ein Streifen pro Tag (Farbverlauf `STRIPE_STOPS`, ab `STRIPE_MAX` Schritten voll orange), Reisen als Klammern, am Zeilenende die Jahressumme (`summe` in `data/schritte.js`), unten der Vergleich Reisetage / andere Tage.

Scroll-Länge: `END_VH` in `js/tage.js` (4,35 Bildschirmhöhen nach dem letzten Tag). Das letzte Tag-Screen blendet nach dem letzten Tag aus (Hinweis unten: „Fazit“).
Hinweis: Die „Tage-Screens“-Beschreibung weiter oben ist teilweise veraltet (Tage ohne Ort stehen als eigener Block „Tag 11–13“ über dem Tag mit Orten; `OUTLIER_KM` = Ort, der weit weg von den anderen Orten des Tages liegt, bekommt keine Verbindungslinie).

## Übergang und Raten (js/raten.js)

Nach "Schritte pro Jahr" (Scroll-Maß `eU`, siehe `js/ende.js`; `END_VH` in `js/tage.js` = 6,9) kommt der Übergang "Jetzt bist du dran" (der Globus steigt von unten ins Bild), dann der Raten-Screen:

1. Globus, noch keine Koordinate, rechts unten "Koordinate ziehen".
2. Die Koordinate dreht sich wie ein Spielautomat: jede Ziffer ist eine Walze direkt auf dem Hintergrund (ohne Kästen), die Walzen bleiben von links nach rechts stehen; danach erscheinen N/S und E/W.
3. Antippen setzt den Tipp auf den Globus (Ziehen dreht, + und – zoomen). "Tipp": 1. Tipp = Name des Ortes, 2. Tipp = zusätzlich die Reise. "Raten" löst auf (Ping, richtiger Ort, Bogen, Entfernung zählt hoch, geraten/richtig unten). "Neue Koordinate" startet neu.
4. Es kommen nur Orte aus Reisen dran, die du nicht gewählt hast (`pool = true` in data/places.js und nicht in der gewählten Reise).

Einstellungen oben in `js/raten.js`: Zeiten der Walzen (`STOP_FIRST`, `STOP_STEP`, `SETTLE_S`), Walzenwinkel (`DRUM_ANGLE`), Anzahl Tipps (`TIPS`), Scroll-Zeitpunkte (`T_INTRO`, `T_GLOBE`, `T_UI`, `T_LIVE`).
Noch offen: Finale (Globus + 360°) nach der Auflösung, Check der Alltagsorte in data/places.js, GeoNames-Quellenangabe.

## Das Finale (js/finale.js)
Kommt nach der Auflösung beim Raten, wenn man weiterscrollt. Erst steigt eine große Kugel halb von unten ins Bild (oben: 360°-Logo, „Unsere Reise endet hier. Danke fürs Mitreisen.“, Knöpfe „Neue Koordinate“ / „Zum Anfang“), beim weiteren Scrollen wird sie zur ganzen Kugel mit Schatten (mit Abstand). Die Kugel dreht sich von selbst, alle gespeicherten Orte leuchten in den Jahresfarben.
Einstellungen oben in der Datei (`T_RISE`, `T_MORPH`, `ROT_SPEED`, `GAP`, `TEXT_SCALE`). Die Scroll-Länge steht in `js/tage.js` (`END_VH`). „Neue Koordinate“ spult zurück zum Raten (`T360.raten.next()`).

## Scroll-Längen (Stand Dezember)
Der Sternenscreen am Anfang ist weg (`js/stars.js` liegt in `parked/js/`). Start -> Intro dauert jetzt `P_LEN` = 1,7 Bildschirmhöhen. Die Pausen zwischen den Strecken in `SEG` (js/main.js) sind länger: Suchanfragen, Top 1 Ort, Top-10-Übersicht je 1,4, Reisen auf dem Globus 1,8 Bildschirmhöhen. Wer eine Pause ändert, verschiebt alle späteren Anfänge in `SEG`, `Y0` sowie die Seitenhöhe (`#scroller` / `#scroller.has-trip` in css/style.css und `BASE_VH` in js/tage.js).

Die kleinen Halbkreise am Glas (Themen, die noch kommen) sind entfernt.
