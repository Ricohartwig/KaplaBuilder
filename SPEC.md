# KaplaStudio 3D: Spezifikation

Hochperformante, grafisch beeindruckende Web-Applikation: interaktiver 3D-Kapla-Konstruktor, parametrischer Bauvorlagen-Generator und mehrseitiger PDF-Bauplan-Creator (inkl. Explosionszeichnungen) für den Desktop-Browser.

Sauber strukturiert, vollständig typisiert (TypeScript strict), ohne Backend lauffähig, direkt über GitHub auf Vercel deploybar (zero-config).

Drei Dinge entscheiden über die Qualität:

1. Exakte Mathematik beim Einrasten, ohne Gefummel in 3D.
2. Echte technische Zeichen-Optik für die Baupläne, keine unscharfen Screenshots.
3. Flüssige Performance auch bei 1.500+ Steinen.

## Festlegungen zu Unklarheiten der Ursprungsfassung

- `R` dreht den Stein. Die Ausrichtung wechselt nur über `1` / `2` / `3` (die Ursprungsfassung nannte zusätzlich R/T für die Ausrichtung).
- Die Kuppel ist eine siebte Bauvorlage (in den Kern-Features genannt, in der Generatorliste vergessen).
- Instancing gehört ab Phase 1 zur Architektur, nicht erst zum Feinschliff.
- Die Baupläne haben höchste Priorität: Kinder sollen die Bauwerke damit ohne Hilfe nachbauen können. Sie kommen deshalb vor den Bauvorlagen. Abschnitt 6a hat bei Widersprüchen Vorrang vor den Abschnitten 5 und 6.

## Tech-Stack

- **Framework:** Next.js 15+ (App Router), React 19, TypeScript
- **Styling & UI:** Tailwind CSS, lucide-react, "Studio-CAD meets Warm Wood"-UI (schwebende Glassmorphism-Toolbars, dunkler/heller Studio-Modus umschaltbar)
- **3D:** `three`, `@types/three`, `@react-three/fiber`, `@react-three/drei` (Kamera, Kanten, Studio-Licht, Schatten, Gizmos)
- **Physik (Stabilitätstest):** `@react-three/rapier`
- **State:** `zustand` + `zundo` (Undo/Redo)
- **PDF:** `jspdf` (clientseitig, mehrseitig, DIN A4) mit dediziertem orthografisch-isometrischem Offscreen-Renderer
- **Speichern/Laden:** JSON-Import/-Export + automatische LocalStorage-Persistenz
- `KaplaScene` wird per `next/dynamic` mit `{ ssr: false }` eingebunden (vermeidet Hydration- und `window is not defined`-Fehler, besonders mit Rapier-WASM).

## 1. Exakte Kapla-Mathematik & Datenmodell

Strikt das reale Verhältnis **1 : 3 : 15** als interne 3D-Einheiten (1 Unit = 7,8 mm), damit beim Stapeln keine Rundungsfehler entstehen:

- Dicke: `1` Unit (7,8 mm)
- Breite: `3` Units (23,4 mm)
- Länge: `15` Units (117,0 mm)

```ts
export type PlankOrientation = 'flat' | 'edge' | 'upright';
// flat:    Breite=3, Höhe=1,  Länge=15 (klassisch liegend)
// edge:    Breite=1, Höhe=3,  Länge=15 (hochkant auf langer Kante)
// upright: Breite=3, Höhe=15, Länge=1  (stehend wie eine Säule)

export interface KaplaPlank {
  id: string;
  position: [number, number, number]; // Mittelpunkt in World-Units
  rotationY: number;                  // Grad um Y (Standard-Raster: 15° / 45° / 90°)
  orientation: PlankOrientation;
  color: string;                      // Standard Natur-Kiefer (#E3C396) + Akzente (Rot, Blau, Grün, Gelb, Natur-Dunkel)
  step: number;                       // Bauschritt (1, 2, 3, ...)
  layer: number;                      // Ebene nach Y-Höhe, automatisch oder manuell
}
```

### 1a. Schräge Steine und feine Winkel (Ergänzung nach Referenzfotos)

Maßstab sind vier echte Bauwerke, die sich im Editor vollständig nachbauen lassen müssen:

- **Schiff:** Rumpf aus flachen Lagen mit kleinen, unregelmäßigen Winkeln; Masten aus übereinander stehenden Steinen mit quer eingelegten Rahen.
- **Burg:** vieleckige Türme aus versetzten Ringen, auskragende Plattformen, Zinnen, Tor mit Rampe.
- **Turmbrücke:** auskragende Fahrbahnen mit Gegengewicht, Dächer aus schräg angelehnten Steinen.
- **Drehsäule:** ein Stein pro Lage, von Lage zu Lage um wenige Grad gedreht.

Daraus folgt:

- `KaplaPlank` erhält zusätzlich eine Neigung (Standard 0), sodass jede Lage im Raum darstellbar ist. `orientation` und `rotationY` bleiben für gerade Steine exakt.
- Drehschritt wählbar: 1° / 5° / 15° (Standard 15°).
- Kippen der Neigung mit `T` (Gegenrichtung `Shift+T`). Der tiefste Punkt des Steins liegt exakt auf der Auflagefläche.
- Die Kollisionsprüfung arbeitet mit vollständigen 3D-OBBs, nicht nur mit Drehung um Y.
- **Anlehnen** (Phase 2): Ein schräg gehaltener Stein findet per Physik seine Ruhelage an den Nachbarsteinen.

## 2. 3D-Szene & visuelle Qualität

**Material:** Prozedurale (HTML5 CanvasTexture, keine externen Assets), hochwertige, leicht variierende Pinienholz-Maserung mit leichtem Farb-Offset pro Stein-ID, dezente Fasen/Kanten-Highlights.

**Darstellungsmodi (Top-Bar):**

- **Studio-Holz:** Warmes Studio-Licht, weiche ContactShadows, dezenter Boden mit feinem Maßraster (cm / Kapla-Längen).
- **Technischer Bauplan (CAD / Blueprint):** Heller Hintergrund, kontrastreiche Steine mit gestochen scharfen schwarzen Umrisslinien, zur Kontrolle vor dem PDF-Export.
- **Röntgen / Highlight:** Ältere Bauschritte halbtransparent, der aktive leuchtet satt.

**Kamera:**

- OrbitControls mit weichem Damping: Rechtsklick = Drehen, Mittelklick oder Shift+Rechtsklick = Schwenken, Mausrad = Zoom.
- Presets (Buttons & Numpad): Isometrisch, Vorne, Seite, Draufsicht, Zentrieren (`F`).
- Umschalter Perspektive / Orthografisch.

## 3. Editor & Smart-Snapping (UX-Priorität Nr. 1)

Das Bauen mit der Maus muss sich mühelos anfühlen.

**Ghost-Vorschau:** Der nächste Stein schwebt als halbtransparentes Hologramm am Mauszeiger auf der Bodenplatte oder auf platzierten Steinen (Raycast).

**Einrasten:**

- **Höhe:** exakt Oberkante (topY) des getroffenen Steins + halbe Höhe des neuen Steins. Kein Schweben, kein Ineinanderstecken.
- **Position:** Raster 0.5 / 1.0 / 1.5 Units, frei mit gedrückter `Alt`-Taste. Optional Kanten- & Mitten-Snapping an Nachbarsteinen (bündig auf Oberseiten, Kanten, Mittelpunkten).
- **Kollision (OBB):** Echtzeitprüfung des Ghost gegen bestehende Steine. Grün/Holz = valide, Rot = Kollision. Platzierung wahlweise blockiert oder nur gewarnt.

**Werkzeuge (linke vertikale Toolbar):**

- **Bauen (`B`):** Linksklick platziert.
- **Auswählen / Verschieben (`V`):** Einzel- und Mehrfachauswahl (Shift-Klick), Verschieben, Farbe/Schritt ändern, Duplizieren (`Strg+D`), Löschen (`Entf`).
- **Löschen (`X`):** Direktklick entfernt Steine (mit Undo).
- **Pipette (`I`):** übernimmt Ausrichtung, Rotation und Farbe.
- **Spiegeln / Symmetrie (`M`):** Echtzeit-Spiegeln an X-Achse, Z-Achse oder radial (4-/6-/8-fach).

**Shortcuts:**

- `1` / `2` / `3`: Flach / Hochkant / Stehend
- `Q` / `E` oder `R`: Rotation ±15° (mit `Shift` ±45°, mit `Strg` ±90°)
- `Strg+Z` / `Strg+Y`: Undo / Redo
- `Leertaste`: Perspektive / Top-Down umschalten
- `?`: Shortcut-Hilfe einblenden

## 4. Parametrischer Bauvorlagen-Generator

Drawer-Panel "Bauvorlagen-Generator": erzeugt per Klick und Live-Slidern komplette, physikalisch sinnvolle Modelle mit sauberer Zuweisung von `step` und `layer`:

1. **Klassischer Rundturm (Silo):** Etagen (5–40), Steine pro Ring (6–16), Durchmesser, Baustil (Flach / Hochkant)
2. **Gedrehter Spiralturm (Twist Tower):** Etagen, Grundform (Dreieck, Quadrat, Sechseck), Drehwinkel pro Ebene (3°–15°)
3. **Kragbogen-Brücke (Corbel Arch):** Spannweite, Pfeilerhöhe, Fahrbahnbreite (reales Kragbogen-Prinzip mit Gegengewichten)
4. **Stufenpyramide / Zikkurat:** Basisgröße, Höhe, hohl oder massiv
5. **Eiffelturm / Fachwerk-Turm (Mini):** 4 verjüngende Pfeiler mit Querverstrebungen und Aussichtsplattformen
6. **Burgmauer mit Zinnen & Torbogen:** Länge, Höhe, Turm-Ecken
7. **Kuppel**

Jede Vorlage ist sofort weiterbearbeitbar, färbbar, explodierbar und als Bauplan exportierbar.

## 5. Bauschritte, Explosionszeichnung & Stabilität

**Schritt-System (untere Timeline-Leiste), automatisch und manuell:**

- "Schritte automatisch nach Höhe sortieren": gruppiert nach Y-Ebenen (jede Lage = 1 Schritt, konfigurierbare max. Steine pro Schritt).
- Timeline-Slider von Schritt 1 bis Max, mit Play/Pause ("Aufbau abspielen").

**Explosionszeichnung:**

- Stufenloser Slider 0–100 %: zieht die Ebenen entlang Y auseinander (`offsetY = layerIndex * explosionFactor`).
- Optionaler Radial-Faktor rückt Steine vom Modellzentrum nach außen.
- Dezente gestrichelte vertikale Führungslinien zeigen, wo jede obere Schicht aufsetzt.

**Stabilitätstest (Rapier):**

- Button "Stabilität testen (Schwerkraft)": temporärer Simulationsmodus (friction 0.65, restitution 0.05, exakte Box-Collider).
- Der Nutzer sieht live, ob die Konstruktion hält oder kippt. "Zurück zum Editor" stellt den exakten Bauzustand verlustfrei wieder her.

**Physiksimulator (Ausbau des Stabilitätstests):**

- Start, Pause, Zeitlupe und Zurücksetzen.
- Mit der Maus Steine anstupsen, ziehen und herausnehmen, neue Steine fallen lassen.
- Steine, die sich zuerst bewegen, werden markiert, damit die Schwachstelle erkennbar ist.
- Das Ergebnis lässt sich verwerfen (Standard) oder als neuer Bauzustand übernehmen, mit Undo.
- Ein ruhendes, stabiles Bauwerk darf nicht durch Solver-Ungenauigkeit einstürzen. Die vier Referenzbauwerke aus 1a dienen als Prüfstein.

## 6. Mehrseitiger PDF-Bauplan (Kern-Feature)

**Bauplan-Studio-Modal** ("Bauplan erstellen & PDF exportieren"): Titel, Autor, Beschreibung, Ansichts-Stil (Holz-Optik / technischer Schwarz-Weiß-Drucksparmodus), Schritte pro Seite (2 oder 4).

**Grafiken:** Kontrollierter Rendering-Pass (Offscreen-Canvas oder temporäre orthografische Kamera im selben WebGL-Kontext, hohe Auflösung, z. B. 2x DPR, transparenter/weißer Hintergrund, scharfe schwarze Kanten). Saubere technische Abbildungen, gestochen scharf im Druck.

**Pflicht für den Export:** Der `<Canvas>` bekommt `gl={{ preserveDrawingBuffer: true, antialias: true }}`, sonst können exportierte WebGL-Snapshots im Browser schwarz oder leer sein. Der Übergang vom Snapshot zu `jspdf` ist der heikelste Teil: die Grafiken im fertigen PDF prüfen, nicht nur in der Vorschau.

**Seite 1, Deckblatt:**

- Großer Titel, Untertitel, Datum
- Hochauflösende isometrische Hero-Ansicht
- Steckbrief: Gesamtzahl Steine + Aufschlüsselung nach Farben; benötigte Kapla-Boxen (z. B. "Passt in 1× 200er Box"); reale Endmaße in cm (B × T × H, aus 7,8-mm-Einheiten); geschätzte Bauzeit; Schwierigkeitsgrad (Anfänger / Fortgeschritten / Meister)

**Seite 2, Explosionszeichnung & Legende:**

- Großformatige Explosionszeichnung (z. B. 50 %) mit beschrifteten Ebenen-Nummern
- Visuelle Legende der 3 Positionen mit exakten Maßen (11,7 × 2,34 × 0,78 cm)
- Stückliste nach Ausrichtung (z. B. 48× Flach, 16× Hochkant, 12× Stehend)

**Seite 3 bis N, Schritt für Schritt:** sauberes 2er-/4er-Raster pro A4-Seite, Qualität wie LEGO-/Architektur-Anleitungen. Jede Kachel:

- Schritt-Nummer & aktuelle Bauhöhe in cm
- Teile-Badge des Schritts (z. B. +6× Flach, +2× Hochkant)
- Isometrische Grafik: frühere Steine stark aufgehellt/grau mit dünnen Konturen, aktuelle Steine kräftig farbig mit dicken schwarzen Konturen
- Mini-Draufsicht (Top-Down-2D-Projektion mit Raster) der aktuellen Ebene, damit Winkel und Abstände exakt erkennbar sind

**Fußzeile:** "Seite X von Y" und Projektname.

## 6a. Kindgerechte Baupläne (vom Nutzer beschlossen)

1. **Baubare Reihenfolge:** Schritte folgen der Baubarkeit, nicht nur der Höhe. Jeder neue Stein liegt auf dem Boden oder auf bereits verbauten Steinen, kein Stein muss unter andere geschoben werden, wenige Steine pro Schritt (einstellbar).
2. **Prüfung vor dem Druck:** Warnung bei schwebenden oder kollidierenden Steinen. Die Physik prüft das fertige Bauwerk und die Zwischenstände nach jedem Schritt. Betroffene Steine und Schritte werden markiert.
3. **Legebogen 1:1:** Die erste Lage lässt sich in Originalgröße drucken (Stein 117,0 × 23,4 mm), damit Steine direkt daraufgelegt werden. Größere Grundrisse verteilen sich auf mehrere A4-Blätter mit Passmarken. Jedes Blatt trägt eine Kontrollstrecke und den Hinweis, mit 100 % zu drucken.
4. **Kinder-Modus:** Ein großes Bild pro Seite, kaum Text, neue Steine als abzählbare Symbole. Der Blickwinkel bleibt über die Schritte gleich. Sind neue Steine verdeckt, kommt automatisch eine zweite Ansicht dazu. Ergänzt das 2er-/4er-Raster.
5. **Wiederholungen:** Gleiche aufeinanderfolgende Lagen werden zusammengefasst ("4× wiederholen"), auch bei gleichmäßiger Drehung von Lage zu Lage.
6. **Schärfe:** Draufsichten, Legebögen und Beschriftungen sind Vektorgrafik im PDF. 3D-Bilder haben Druckauflösung.
7. **Steinvorrat:** Der Nutzer hinterlegt seinen Bestand je Farbe. Das Tool warnt, wenn die Steine nicht reichen.
8. **Schräge Steine:** Steine, die sich nur gegenseitig halten (z. B. ein Dach), gehören in denselben Schritt. Schritte mit schrägen Steinen bekommen zusätzlich eine Seitenansicht mit Winkelangabe.

## 7. UI-Layout (Desktop-First)

- **Top-Bar (52px):** Logo "KaplaStudio", editierbarer Projektname, Darstellungsmodus, Kamera-Presets, Undo/Redo, Live-Stein-Zähler + Maße in cm, "Stabilität testen", prominenter Primary-Button "Bauplan (PDF)"
- **Linke Floating-Toolbar:** Werkzeuge, Ausrichtung, Farbpalette, Snap-Einstellungen
- **Rechtes klappbares Panel:** Tab 1 Vorlagen (Generator mit Live-Vorschau), Tab 2 Inspektor / Statistik (gewählter Stein, Maße, Teileliste), Tab 3 Ansicht & Explosion (Slider vertikal/radial, Führungslinien an/aus, Beleuchtung)
- **Untere Floating-Leiste:** Timeline (Slider, Play/Pause, Auto-Schritt-Button, Schritt-Filter)

## 8. Ordnerstruktur

```
src/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   └── globals.css
├── components/
│   ├── canvas/
│   │   ├── KaplaScene.tsx          # Haupt-3D-Szene, Licht, Schatten, Kamera
│   │   ├── PlankMesh.tsx           # Einzelstein / Instanz mit Holztextur & Edges
│   │   ├── GhostPlank.tsx          # Raycast-Vorschau + Smart-Snapping + Kollision
│   │   ├── ExplosionGuides.tsx     # Gestrichelte vertikale Hilfslinien
│   │   └── PhysicsSimulation.tsx   # Rapier-Stabilitätstest
│   ├── ui/
│   │   ├── TopBar.tsx
│   │   ├── LeftToolbar.tsx
│   │   ├── RightPanel.tsx
│   │   ├── TemplateGenerator.tsx
│   │   ├── TimelineBar.tsx
│   │   └── ShortcutsModal.tsx
│   └── pdf/
│       ├── BlueprintModal.tsx      # Vorschau & Einstellungen
│       └── pdfExporter.ts          # Offscreen-Renders + jsPDF
├── lib/
│   ├── kaplaConstants.ts           # 1:3:15-Maße, Farben, Box-Berechnungen
│   ├── snapping.ts                 # OBB-Kollision, Raycast-Snap, Symmetrie
│   ├── woodTexture.ts              # Prozedurale Holztextur
│   ├── generators.ts               # Parametrische Bauvorlagen
│   └── stepPlanner.ts              # Auto-Gruppierung in Schritte & Ebenen
└── store/
    └── useKaplaStore.ts            # Zustand + Zundo + LocalStorage
```

## 9. Phasen

Phasenweise arbeiten. Nach jeder Phase muss `npm run build` ohne TypeScript-Fehler durchlaufen.

- **Phase 1, Fundament & 3D-Editor:** Projekt-Setup, `kaplaConstants.ts`, `useKaplaStore.ts` (inkl. Undo/Redo), prozedurale Holztextur, `KaplaScene` mit Bodenraster, `PlankMesh` (Holz + Blueprint-Edges), `GhostPlank` mit exaktem 1:3:15-Snapping, Rotation, Ausrichtung, Symmetrie-Modus und alle Keyboard-Shortcuts.
- **Phase 2, Bauschritte & Prüfung:** baubare Schritt-Einteilung (`stepPlanner.ts`), `TimelineBar`, stufenlose Explosionszeichnung inkl. gestrichelter Hilfslinien, Physiksimulator mit Rapier, Anlehnen schräger Steine und Prüfung der Zwischenstände (1a, 5, 6a.1, 6a.2, 6a.8).
- **Phase 3, PDF-Bauplan:** `BlueprintModal` und `pdfExporter.ts` mit orthografisch-isometrischem Rendering, Cover, Explosions-Seite, Schritt-Kacheln, Kinder-Modus, 1:1-Legebogen, Wiederholungen, Vektor-Draufsichten und Steinvorrat (6, 6a.3 bis 6a.7).
- **Phase 4, Bauvorlagen:** alle sieben Generatoren in `generators.ts` und die `TemplateGenerator`-UI.
- **Phase 5, Feinschliff:** JSON-Import/Export, responsive Desktop-Optimierungen, Performance-Tuning für >1.000 Steine.
