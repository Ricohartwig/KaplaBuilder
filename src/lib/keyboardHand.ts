/** Verbindet die Tasten mit dem Stein in der Hand. Der Stein lebt in der 3D-Szene, die Tasten nicht. */
export interface KeyboardHand {
  move(key: string, far: boolean): void;
  level(direction: 1 | -1): void;
  place(): void;
  /** Nimmt die Auswahl in die Hand. */
  pickUp(): void;
  /** Zeigt den Stein, sobald der Bauplatz mit der Tastatur erreicht wird. */
  show(): void;
}

let current: KeyboardHand | null = null;

/** Bei zwei Ansichten nebeneinander gilt die zuletzt eingehängte. */
export function offerHand(hand: KeyboardHand): () => void {
  current = hand;
  return () => {
    if (current === hand) current = null;
  };
}

export const keyboardHand = (): KeyboardHand | null => current;
