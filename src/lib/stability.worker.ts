import type { KaplaPlank } from './kaplaConstants';
import { loadRapier, settle } from './physics';

export interface StabilityQuestion {
  id: number;
  planks: KaplaPlank[];
}
export interface StabilityAnswer {
  id: number;
  /** Steine, die sich bewegen würden, die ersten zuerst */
  moved: string[];
}

const scope = self as unknown as { onmessage: (e: MessageEvent<StabilityQuestion>) => void; postMessage: (answer: StabilityAnswer) => void };

/** Kommen während einer Prüfung mehrere Fragen, zählt nur die letzte. */
let next: StabilityQuestion | null = null;
let busy = false;

async function work() {
  busy = true;
  const rapier = await loadRapier();
  while (next) {
    const { id, planks } = next;
    next = null;
    scope.postMessage({ id, moved: settle(rapier, planks, 3) });
    // Neue Nachrichten kommen erst an, wenn diese Runde zu Ende ist.
    await new Promise((resolve) => setTimeout(resolve));
  }
  busy = false;
}

scope.onmessage = (e) => {
  next = e.data;
  if (!busy) void work();
};
