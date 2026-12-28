import { create } from 'zustand';

/** Text für Vorleseprogramme. Sichtbar ist er nirgends. */
export const useSpeech = create<{ text: string; nonce: number }>()(() => ({ text: '', nonce: 0 }));

let timer: ReturnType<typeof setTimeout> | undefined;

/** Sagt etwas an. Kommt schnell das Nächste, zählt nur das Letzte, sonst liefe die Stimme hinterher. */
export function speak(text: string): void {
  clearTimeout(timer);
  timer = setTimeout(() => useSpeech.setState((s) => ({ text, nonce: s.nonce + 1 })), 120);
}
