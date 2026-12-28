/** Steine, die ein Mitbauer gerade in der Hand hat, mit seinem Namen. */
let locks: ReadonlyMap<string, string> = new Map();

export function setLocks(next: ReadonlyMap<string, string>): void {
  locks = next;
}

export const lockedBy = (id: string): string | undefined => locks.get(id);
