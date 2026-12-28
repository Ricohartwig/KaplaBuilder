'use client';

import { t } from '@/lib/i18n';
import { Fragment, type ReactNode } from 'react';
import { useKaplaStore } from '@/store/useKaplaStore';
import { Kbd } from './controls';

type Hint = [keys: string[], text: string];

const HINTS: Record<'build' | 'select' | 'selected' | 'delete' | 'pick' | 'measure' | 'carry', Hint[]> = {
  build: [
    [['Klick'], 'setzen'],
    [['Q', 'E'], 'drehen'],
    [['1', '2', '3'], 'Lage'],
    [['T'], 'kippen'],
    [['Alt'], 'frei'],
    [['Rechtsklick'], 'umsehen'],
  ],
  select: [
    [['Klick'], 'auswählen'],
    [['Umschalt', 'Klick'], 'mehrere'],
    [['Ziehen'], 'verschieben'],
    [['Rechtsklick'], 'umsehen'],
  ],
  selected: [
    [['←↑↓→'], 'rücken'],
    [['Q', 'E'], 'drehen'],
    [['Strg', 'D'], 'duplizieren'],
    [['Entf'], 'löschen'],
    [['Esc'], 'Auswahl aufheben'],
  ],
  delete: [
    [['Klick'], 'Stein entfernen'],
    [['Strg', 'Z'], 'zurückholen'],
    [['B'], 'weiterbauen'],
  ],
  pick: [
    [['Klick'], 'Stein übernehmen'],
    [['B'], 'zurück zum Bauen'],
  ],
  measure: [
    [['Klick'], 'ersten Punkt'],
    [['Klick'], 'zweiten Punkt'],
    [['Esc'], 'Messung löschen'],
    [['Alt'], 'frei, ohne Einrasten'],
  ],
  carry: [
    [['Klick'], 'absetzen'],
    [['Q', 'E'], 'drehen'],
    [['Esc'], 'abbrechen'],
  ],
};

/** Blendet dezent die Tasten ein, die im Moment nützlich sind. */
export function HintBar(): ReactNode {
  const tool = useKaplaStore((s) => s.tool);
  const hasSelection = useKaplaStore((s) => s.selection.length > 0);
  const carry = useKaplaStore((s) => s.carry?.kind === 'copy');
  const walkMode = useKaplaStore((s) => s.walkMode);
  const hints: Hint[] = walkMode
    ? [
        [['W', 'A', 'S', 'D'], 'laufen'],
        [['Maus'], 'umsehen'],
        [['Leertaste'], 'springen'],
        [['Umschalt'], 'rennen'],
        [['Strg'], 'ducken'],
        [['Esc'], 'zurück zum Bauen'],
      ]
    : HINTS[carry ? 'carry' : tool === 'select' && hasSelection ? 'selected' : tool];
  return (
    <div className={`pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center ${walkMode ? '' : 'pl-72'}`}>
      <div className="glass flex items-center gap-4 rounded-full px-4 py-2 text-xs" data-testid="tasten">
        {hints.map(([keys, text]) => (
          <span key={text} className="flex items-center gap-1 whitespace-nowrap">
            {keys.map((k) => (
              <Fragment key={k}>
                <Kbd>{k}</Kbd>
              </Fragment>
            ))}
            <span className="ml-0.5 text-muted">{t(text)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
