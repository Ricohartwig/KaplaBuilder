# KaplaBuilder

3D-Editor für Bauwerke aus Kapla-Steinen, läuft komplett im Browser. Der vollständige Plan steht in [SPEC.md](./SPEC.md). Umgesetzt ist Phase 1: Fundament und 3D-Editor.

## Starten

Benötigt Node.js ab Version 20.9 (CI läuft mit 22).

```bash
npm install
npm run dev
```

Danach <http://localhost:3000> öffnen. Der Entwurf wird automatisch im Browser gespeichert.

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
| `B` `V` `X` `I` | Bauen, Auswählen, Löschen, Pipette |
| `M` | Symmetrie wechseln |
| `Strg+Z` / `Strg+Y` / `Strg+D` | Rückgängig, Wiederholen, Duplizieren |
| Rechtsklick ziehen, Mausrad | Umsehen, Zoomen |
| `F`, Leertaste | Zentrieren, Draufsicht und zurück |

Alle Kürzel zeigt `?` in der App. Zeigt man in die Lücke zwischen zwei Pfeilern, legt sich ein passender Balken als Brücke darüber. Mit `Alt` trifft man stattdessen den Boden dahinter.

## Aufbau

- `src/lib`: Maße, Geometrie, Einrasten, Symmetrie, Ebenen und Speichern, ohne React. `src/lib/three` enthält Materialien und das Instancing.
- `src/store`: Zustand der App (Zustand, Undo mit zundo) und die Aktionen des Editors.
- `src/components/canvas`: 3D-Szene, Stein in der Hand, Kamera, Licht.
- `src/components/ui`: Leisten, Bedienfelder, Tastenkürzel.

Eine Einheit entspricht der Steindicke von 7,8 mm. Ein Stein misst 1 × 3 × 15 Einheiten.

## Leistung messen

`/?testszene=1500&debug` lädt eine Testszene mit 1.500 Steinen und blendet ein Messfeld ein. Der eigene Entwurf bleibt dabei unberührt.
