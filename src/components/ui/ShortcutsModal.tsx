'use client';

import { t } from '@/lib/i18n';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useKaplaStore } from '@/store/useKaplaStore';
import { IconButton, Kbd } from './controls';

const GROUPS: { title: string; rows: [keys: string[], text: string][] }[] = [
  {
    title: 'Bauen ohne Maus',
    rows: [
      [['←', '↑', '↓', '→'], 'Stein bewegen, mit Umschalt weiter'],
      [['Eingabe'], 'Setzen. Mit Auswahl: in die Hand nehmen'],
      [['Bild ↑', 'Bild ↓'], 'Höher oder tiefer ansetzen'],
      [['N'], 'Nächster Stein, mit Umschalt der vorige'],
      [['H'], 'Bauwerk beschreiben (Vorleseprogramm)'],
      [[',', '.'], 'Kamera drehen, mit Umschalt Abstand'],
    ],
  },
  {
    title: 'Stein in der Hand',
    rows: [
      [['1', '2', '3'], 'Flach, hochkant, stehend'],
      [['Q', 'E'], 'Drehen im gewählten Schritt (R wie E)'],
      [['Umschalt', 'Q / E'], '45° drehen'],
      [['Strg', 'Q / E'], '90° drehen'],
      [['T'], 'Kippen, mit Umschalt zurück'],
      [['K'], 'Kipprichtung wechseln'],
      [['Alt'], 'Frei ohne Einrasten'],
    ],
  },
  {
    title: 'Werkzeuge',
    rows: [
      [['B'], 'Bauen'],
      [['V'], 'Auswählen und verschieben'],
      [['X'], 'Löschen'],
      [['I'], 'Pipette, übernimmt auch den gewählten Stein'],
      [['L'], 'Maßband'],
      [['M'], 'Symmetrie wechseln'],
    ],
  },
  {
    title: 'Maßband',
    rows: [
      [['Klick', 'Klick'], 'Abstand zwischen zwei Punkten'],
      [['Alt'], 'Frei messen, ohne an Kanten und Mitten einzurasten'],
      [['Esc'], 'Messung löschen'],
    ],
  },
  {
    title: 'Auswahl',
    rows: [
      [['Umschalt', 'Klick'], 'Mehrere auswählen'],
      [['←', '↑', '↓', '→'], 'Um ein Rastermaß schieben, mit Umschalt weiter'],
      [['Strg', 'A'], 'Alle auswählen'],
      [['Strg', 'D'], 'Duplizieren'],
      [['Auswahlrad'], 'Spiegeln, drehen, kopieren, löschen'],
      [['Entf'], 'Löschen'],
      [['Esc'], 'Abbrechen, Auswahl aufheben'],
      [['Strg', 'Z'], 'Rückgängig'],
      [['Strg', 'Y'], 'Wiederholen'],
    ],
  },
  {
    title: 'Bauschritte',
    rows: [
      [['←', '→'], 'Schritt zurück und vor'],
      [['Esc'], 'Zurück zum Bauen'],
    ],
  },
  {
    title: 'Musik',
    rows: [
      [['+'], 'Musik lauter'],
      [['−'], 'Musik leiser'],
    ],
  },
  {
    title: 'Kamera',
    rows: [
      [['Rechtsklick'], 'Drehen'],
      [['Mittelklick'], 'Schwenken (oder Umschalt + Rechtsklick)'],
      [['Mausrad'], 'Zoomen'],
      [['Leertaste'], 'Von oben und zurück'],
      [['F'], 'Zentrieren'],
      [['Num 0 / 1 / 3 / 7'], 'Iso, vorne, Seite, oben'],
      [['Zwei Ansichten'], 'Oben und von vorn nebeneinander'],
      [['Schwerpunkt'], 'Schwerpunkt des Bauwerks und das Lot auf den Boden'],
      [['Laufen'], 'In der 3D-Welt in Ego-Perspektive gehen'],
      [['W', 'A', 'S', 'D'], 'Laufen, mit der Maus umsehen'],
      [['Q', 'E'], 'Beim Laufen umsehen ohne Maus'],
      [['Leertaste'], 'Springen'],
      [['Umschalt'], 'Rennen'],
      [['Strg', 'C'], 'Ducken, auch unter niedrigen Steinen'],
      [['Esc'], 'Zurück zum Bauen'],
      [['Num 5'], 'Perspektive oder orthografisch'],
    ],
  },
];

export function ShortcutsModal() {
  const open = useKaplaStore((s) => s.helpOpen);
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => useKaplaStore.getState().set({ helpOpen: false });

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      onClose={close}
      onClick={(e) => e.target === e.currentTarget && close()}
      aria-labelledby="kuerzel-titel"
      className="m-auto w-[min(760px,92vw)] rounded-2xl border border-line bg-(--stage) p-0 text-ink shadow-2xl backdrop:bg-black/45"
    >
      <div className="p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="kuerzel-titel" className="text-lg font-bold">
            {t('Tastenkürzel')}
          </h2>
          <IconButton icon={X} label={t('Schließen')} shortcut="Esc" onClick={close} />
        </div>
        <div className="grid grid-cols-1 gap-x-8 min-[620px]:grid-cols-2 gap-y-5">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h3 className="mb-1.5 text-xs font-bold">{t(g.title)}</h3>
              <dl className="space-y-1">
                {g.rows.map(([keys, text]) => (
                  <div key={text} className="flex items-center gap-3 text-xs">
                    <dt className="flex w-32 shrink-0 gap-1">
                      {keys.map((k, i) => (
                        <Kbd key={`${k}-${i}`}>{k}</Kbd>
                      ))}
                    </dt>
                    <dd>{t(text)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <p className="mt-5 text-xs text-muted">
          {t('Strg+Q schließt in manchen Browsern das Programm. Strg+E oder die Knöpfe „±90°“ links bewirken dasselbe.')}
        </p>
      </div>
    </dialog>
  );
}
