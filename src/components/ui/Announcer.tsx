'use client';

import { stones, t } from '@/lib/i18n';
import { useEffect } from 'react';
import { speak, useSpeech } from '@/store/speech';
import { useKaplaStore, type Tool } from '@/store/useKaplaStore';

const TOOL_NAMES: Record<Tool, string> = { build: 'Bauen', select: 'Auswählen', delete: 'Löschen', pick: 'Pipette', measure: 'Maßband' };

/** Sagt Vorleseprogrammen, was sich auf dem Bauplatz ändert. */
export function Announcer() {
  const { text, nonce } = useSpeech();
  useEffect(
    () =>
      useKaplaStore.subscribe((s, before) => {
        if (s.projectId !== before.projectId && before.projectId !== null) return;
        const change = s.planks.length - before.planks.length;
        if (s.planks !== before.planks && change !== 0) {
          speak(t(change > 0 ? '{steine} dazu. {alle} im Bauwerk.' : '{steine} weg. {alle} im Bauwerk.', { steine: stones(Math.abs(change)), alle: stones(s.planks.length) }));
        } else if (s.tool !== before.tool) speak(t('Werkzeug {name}', { name: t(TOOL_NAMES[s.tool]) }));
        else if (s.stage !== before.stage) speak(s.stage === 'steps' ? t('Bauschritte') : s.stage === 'sim' ? t('Standprobe') : t('Zurück beim Bauen'));
        else if (s.stage === 'steps' && s.shownStep !== before.shownStep) speak(`${t('Schritt {n}', { n: s.shownStep })}, ${stones(s.planks.filter((p) => p.step === s.shownStep).length)}`);
      }),
    [],
  );
  return (
    <>
      <p id="bauplatz-hilfe" className="sr-only">
        {t('Pfeiltasten bewegen den Stein, mit Umschalt weiter. Eingabe setzt ihn. Bild auf und Bild ab wechseln die Höhe. 1, 2 und 3 ändern die Lage, Q und E drehen. N wählt den nächsten Stein aus, H beschreibt das Bauwerk, Fragezeichen zeigt alle Tasten.')}
      </p>
      {/* Zwei Felder im Wechsel, damit auch derselbe Text noch einmal vorgelesen wird. */}
      {[0, 1].map((i) => (
        <p key={i} aria-live="polite" className="sr-only" data-testid={nonce % 2 === i ? 'ansage' : undefined}>
          {nonce % 2 === i ? text : ''}
        </p>
      ))}
    </>
  );
}
