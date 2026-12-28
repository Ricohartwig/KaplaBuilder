# KaplaBuilder

3D-Editor für Bauwerke aus Kapla-Steinen, läuft komplett im Browser. Der vollständige Plan steht in [SPEC.md](./SPEC.md). Umgesetzt sind der 3D-Editor, die Bauschritte und die Stabilitätsprüfung.

## Starten

Benötigt Node.js ab Version 22.12.

```bash
npm install
npm run dev
```

Danach <http://localhost:3000> öffnen. Die Startseite ist dunkel und führt mit „Bauwerk starten“ auf den eigenen Bauplatz. „Bauwerk laden“ öffnet eine gesicherte Datei. Im Editor liegen „Sichern“ und „Laden“ rechts beim Bauwerk. Auf schmalen Fenstern liegen Ansichten und Extras der oberen Leiste in den Menüs „Ansicht“ und „Mehr“. Der Knopf „Welt und Bauplatz“ rechts oben wechselt zwischen dem Studio und sieben Welten: Pilzwald, Wolkeninseln, Korallenriff, Burghof, Winterdorf, Mondstation und Kinderzimmer. Im hellen Studio ist dort Tag, im dunklen Nacht. Den Bauplatz gibt es in den Welten in drei Größen (70, 140 und 234 cm Seitenlänge). Steine lassen sich nur innerhalb des Rahmens setzen. Geht ein Bauwerk schon darüber hinaus, wächst der Platz mit. Daneben startet der Laufmodus: Die Figur ist so groß wie ein Stein, man geht mit WASD, sieht sich mit der Maus um und springt mit der Leertaste. Escape führt zurück zum Bauen. Auf der Startseite, beim Bauen und in jeder Welt läuft eigene Musik, dazu kommen Geräusche und in den Welten Umgebungsklänge. Der Lautsprecher rechts oben regelt beides getrennt und schaltet stumm, die Tasten `+` und `−` ändern die Musik. Auf der Startseite liegen 15 Beispiel-Vorlagen, darunter Eiffelturm, Dampflok und Tempel. Ein Klick öffnet das Bauwerk im Editor. Ein eigenes Projekt wird daraus erst mit der ersten Änderung. „Meine Projekte“ zeigt alle Bauwerke dieses Browsers, dort lassen sie sich umbenennen, kopieren und löschen. Jedes wird für sich automatisch gespeichert. Neben dem Namen steht, ob das geklappt hat.

| Befehl | Zweck |
| --- | --- |
| `npm run build` / `npm start` | Produktionsversion bauen und starten |
| `npm test` | Unit-Tests für Einrasten, Kollision und Symmetrie |
| `npm run lint` / `npm run typecheck` | Codeprüfung |

## Bedienung

| Eingabe | Wirkung |
| --- | --- |
| Linksklick | Stein setzen |
| `1` `2` `3` | Flach, hochkant, stehend |
| `Q` / `E` | Drehen (Schritt 1°, 5° oder 15°), mit Umschalt 45°, mit Strg 90° |
| `T` / `Umschalt+T` | Kippen, `K` wechselt die Kipprichtung |
| `Alt` halten | Frei setzen, ohne Einrasten |
| `B` `V` `X` `I` `L` | Bauen, Auswählen, Löschen, Pipette, Maßband |
| Maßband | Zwei Punkte anklicken. Das Maßband rastet an Kanten und Mitten ein. Alt misst frei. Angezeigt wird der Abstand in Zentimetern. |
| Pfeiltasten | Gewählte Steine um ein Rastermaß schieben |
| Auswahlrad | Bei gewählten Steinen: links oder vorn spiegeln, um 90° drehen, kopieren, löschen |
| `M` | Symmetrie wechseln |
| `Strg+Z` / `Strg+Y` / `Strg+D` | Rückgängig, Wiederholen, Duplizieren |
| Alles abräumen | Fragt nach, bevor alle Steine vom Bauplatz genommen werden |
| Rechtsklick ziehen, Mausrad | Umsehen, Zoomen |
| `F`, Leertaste | Zentrieren, Draufsicht und zurück |
| Zwei Ansichten | Oben und von vorn nebeneinander. Standard bleibt die normale Ansicht. |
| Schwerpunkt | Blendet den Schwerpunkt des Bauwerks und das Lot auf den Boden ein. |
| Laufen | In der 3D-Welt in Ego-Perspektive gehen. Die Figur ist so groß wie ein Stein. Die Grenze liegt 40 flache Steine vom Zentrum, auf den Wolkeninseln am Rand der Insel, im Burghof an der Mauer, im Kinderzimmer vor den Möbeln. Auf der Mondstation springt man höher. |
| `+` / `−` | Hintergrundmusik lauter und leiser |
| Sonne / Mond oben rechts | Helles Studio einschalten. Standard ist das dunkle Studio. |
| Bauwerk sichern / laden | Datei mit Name und Steinen speichern oder öffnen |
| Steinvorrat | Im Inspektor je Farbe eintragen. Leer heißt genug. Beim Setzen sagt die App, wenn eine Farbe aufgebraucht ist. |

Alle Kürzel zeigt `?` in der App. Zeigt man in die Lücke zwischen zwei Pfeilern, legt sich ein passender Balken als Brücke darüber. Mit `Alt` trifft man stattdessen den Boden dahinter.

### Ohne Maus und mit Vorleseprogramm

Mit Tab kommt man auf den Bauplatz. Die Pfeiltasten bewegen den Stein (mit Umschalt weiter), Eingabe setzt ihn, Bild auf und ab wählen die Höhe. N geht Stein für Stein durch das Bauwerk, Eingabe nimmt den gewählten Stein in die Hand, H beschreibt das Bauwerk. Komma und Punkt drehen die Kamera.

Jede Änderung wird angesagt: Lage, Farbe, Ort vom Betrachter aus, Höhe und ob der Stein dort liegen kann (`src/lib/describe.ts`, `src/store/speech.ts`, `Announcer.tsx`). Die Tasten erreichen den Stein in der 3D-Szene über `src/lib/keyboardHand.ts`.

## Bauschritte und Stabilität

- **Bauschritte** teilt das Bauwerk in eine baubare Reihenfolge ein, spielt den Aufbau ab und zieht die Ebenen auseinander. „Zwischenstände prüfen“ testet nach jedem Schritt, ob alles stehen bleibt.
- **Stabilität testen** schaltet die Schwerkraft ein. Steine lassen sich anstupsen, ziehen, herausnehmen und fallen lassen. Erdbeben, Wind und rollende Holzkugeln gibt es in drei Stärken. Das Ergebnis lässt sich verwerfen oder übernehmen.
- **Wackelige Steine** färbt der Editor schon beim Bauen: rot, wo es anfängt, orange, was mitgeht. Die Prüfung läuft im Hintergrund.
- **Bild speichern** (Kamera oben) zeichnet die Ansicht bis 7.680 Pixel, auf Wunsch nur das Bauwerk auf Weiß oder durchsichtig.

Die Physik rechnet mit verringerter Schwerkraft und Dämpfung, damit hohe Türme nicht durch Rechenfehler einstürzen. `tests/physics.test.ts` sichert das an stabilen und wackeligen Bauwerken ab.

## Bauplan als PDF

„Bauplan (PDF)“ öffnet die Einstellungen mit Vorschau. Der Plan enthält Titelblatt, Übersicht aller Ebenen, einen Legebogen der ersten Lage in Originalgröße und die Bauschritte mit abzählbaren Steinen und Draufsicht.

- **Seiten:** „Kinder“ zeigt einen großen Schritt je Seite, sonst zwei oder vier.
- **Legebogen:** mit 100 % drucken. Die Kontrolllinie muss genau 10 cm lang sein.
- **Festhalten:** Vor dem Erstellen wird jeder Zwischenstand geprüft. Wackelige Schritte tragen den Hinweis „Gut festhalten!“.
- **Steinvorrat:** Wer seine Steine einträgt, sieht vor dem Druck, was fehlt.

## Zusammen bauen

Über **Zusammen bauen** in der oberen Leiste entsteht ein Einladungslink. Wer ihn öffnet, baut sofort am selben Bauwerk mit, ohne Konto, bis zu vier Leute gleichzeitig. Jeder sieht den Stein in der Hand der anderen, getragene Steine sind gesperrt, und Rückgängig nimmt nur Eigenes zurück.

- Kein Server kennt den Stand. Jedes Fenster hält das ganze Bauwerk (`src/lib/together/shared.ts`) und gleicht es alle vier Sekunden über Fingerabdrücke ab (`room.ts`). Verlorene Nachrichten und Unterbrechungen heilen so von selbst.
- Die Nachrichten laufen über Supabase Realtime (`wire.ts`), gespeichert wird dort nichts. Nötig sind `NEXT_PUBLIC_SUPABASE_URL` und `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- Der Code im Link ist der einzige Schlüssel. Er steht hinter dem `#` und landet in keinem Serverprotokoll.

## Sprachen

Deutsch und Englisch. Der deutsche Text steht im Code und ist zugleich der Schlüssel: `t('Bauwerk laden')`, mit Werten `t('{n} Steine gewählt', { n })`. Tabellen behalten ihren deutschen Text, übersetzt wird beim Zeichnen.

- `src/lang/en.ts` ist das Wörterbuch. `tests/language.test.ts` durchsucht den Quelltext und schlägt fehl, wenn ein Text fehlt oder übrig ist.
- `src/proxy.ts` wählt die Sprache nach dem Cookie `sprache`, sonst nach dem Browser. Die Adressen sind für beide gleich, `/en` und `/de` schalten um.
- Nur wer Englisch liest, lädt das Wörterbuch.

## Konto und Cloud

Das Konto erscheint erst mit `NEXT_PUBLIC_KONTO=1`.

Ein Konto ist freiwillig. Angemeldet liegen die Bauwerke zusätzlich in Supabase und erscheinen auf allen Geräten. Gebaut wird immer auf der Fassung im Browser, der Abgleich läuft im Hintergrund und funktioniert auch nach einer Pause ohne Internet. Ändern zwei Geräte dasselbe Bauwerk, bleiben beide Fassungen erhalten.

- `.env.example` nennt die beiden nötigen Werte. Ohne sie ist die Anmeldung ausgeblendet.
- `supabase/migrations` enthält Tabelle und Zugriffsrechte: Jedes Konto sieht nur seine eigenen Bauwerke.
- `src/lib/cloud/sync.ts` ist der Abgleich, `src/store/account.ts` Anmeldung und Zeitplan.
- In Supabase müssen unter „URL Configuration“ die Adressen der App eingetragen sein, dazu Google als Anbieter und ein eigener E-Mail-Versand (SMTP).

## Aufbau

- `src/lib`: Maße, Geometrie, Einrasten, Symmetrie, Ebenen und Speichern, ohne React. `src/lib/three` enthält Materialien und das Instancing.
- `src/lib/stepPlanner.ts` und `src/lib/physics.ts`: Reihenfolge der Schritte und Simulation mit Rapier.
- `src/lib/projects.ts`: Liste und Ablage der Projekte im Browser, ein Eintrag je Bauwerk.
- `src/store`: Zustand der App (Zustand, Undo mit zundo) und die Aktionen des Editors. `projectSession.ts` öffnet und speichert das offene Projekt.
- `src/components/canvas`: 3D-Szene, Stein in der Hand, Kamera, Licht.
- `src/lib/worlds.ts`: Welten, Bauplatzgrößen und Hindernisse. `src/components/canvas/worlds` zeichnet sie ganz ohne Bilddateien.
- `src/components/ui`: Leisten, Bedienfelder, Tastenkürzel.

Eine Einheit entspricht der Steindicke von 7,8 mm. Ein Stein misst 1 × 3 × 15 Einheiten.

## Leistung messen

`/?testszene=1500&debug` lädt eine Testszene mit 1.500 Steinen und blendet ein Messfeld ein. Der eigene Entwurf bleibt dabei unberührt.

## Klang

Musik und Geräusche sind eigene Stücke. Noten, Instrumente und Klänge stehen in `tools/klang.py`. `python3 tools/klang.py` schreibt daraus alle Dateien nach `public/klang` und braucht dafür numpy, scipy und ffmpeg. Einzelne Stücke gehen auch, zum Beispiel `python3 tools/klang.py bauen`. Ändern sich Tempo oder Taktzahl, muss die Schleifenlänge in `src/lib/audio.ts` mit.
