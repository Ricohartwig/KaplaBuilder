import { t } from '@/lib/i18n';
import type { KaplaPlank } from './kaplaConstants';
import { sanitizePlanks } from './persistence';
import { lastStep } from './stepPlanner';

/** Einstellungen des Editors. Bis Version 2 lag hier auch das einzige Bauwerk. */
export const STORAGE_KEY = 'kaplastudio-projekt';
/** Jedes Bauwerk hat seinen eigenen Eintrag. So kann keines ein anderes überschreiben. */
export const PROJECT_PREFIX = 'kaplastudio-bauwerk:';
export const DEFAULT_NAME = 'Mein Bauwerk';

export interface Project {
  id: string;
  name: string;
  planks: KaplaPlank[];
  activeStep: number;
  /** Zeitpunkt der letzten Änderung in Millisekunden. Dient zugleich als Versionsnummer. */
  updatedAt: number;
  /** Konto, zu dem das Bauwerk gehört. Ohne Eintrag gehört es nur diesem Browser. */
  owner?: string;
  /** `updatedAt` der Fassung, die zuletzt mit der Cloud übereinstimmte */
  synced?: number;
}

const ACCOUNT_KEY = 'kaplastudio-konto';
const DELETED_PREFIX = 'kaplastudio-geloescht:';

/** Angemeldetes Konto, sofort lesbar, bevor die Anmeldung geprüft ist. */
export function currentAccount(): string | null {
  try {
    return localStorage.getItem(ACCOUNT_KEY);
  } catch {
    return null;
  }
}

export function setCurrentAccount(id: string | null): void {
  if (currentAccount() === id) return;
  try {
    if (id) localStorage.setItem(ACCOUNT_KEY, id);
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch {
    return;
  }
  changed();
}

/**
 * Neue Versionsnummer, immer größer als die alte. Geht die Uhr nach, entscheidet der Zufall: Sonst könnten
 * zwei Geräte für verschiedene Änderungen dieselbe Nummer vergeben, und eine ginge unbemerkt verloren.
 */
export function nextVersion(previous = 0): number {
  const now = Date.now();
  return now > previous ? now : previous + 1 + Math.floor(Math.random() * 1e6);
}

export function cleanName(value: unknown): string {
  return (typeof value === 'string' && value.trim().slice(0, 60)) || DEFAULT_NAME;
}

export function createProjectId(): string {
  // randomUUID fehlt auf Seiten ohne https, zum Beispiel beim Testen im Heimnetz.
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

function parseProject(id: string, raw: string): Project | null {
  try {
    const data = JSON.parse(raw) as Partial<Project> | null;
    if (typeof data !== 'object' || data === null) return null;
    const planks = sanitizePlanks(data.planks);
    const step = Number(data.activeStep);
    const time = Number(data.updatedAt);
    return {
      id,
      name: cleanName(data.name),
      planks,
      activeStep: Number.isFinite(step) && step >= 1 ? Math.round(step) : lastStep(planks),
      updatedAt: Number.isFinite(time) ? time : 0,
      ...(typeof data.owner === 'string' && { owner: data.owner }),
      ...(typeof data.synced === 'number' && { synced: data.synced }),
    };
  } catch {
    return null;
  }
}

// Unveränderte Einträge nicht bei jedem Blick auf die Liste neu lesen.
const known = new Map<string, { raw: string; project: Project | null }>();

/** Bauwerke eines anderen Kontos bleiben auf einem gemeinsamen Gerät verborgen. */
const isVisible = (p: Project) => p.owner === undefined || p.owner === currentAccount();

export function readProject(id: string): Project | null {
  const project = readStoredProject(id);
  return project && isVisible(project) ? project : null;
}

/** Wie `readProject`, aber ohne Rücksicht auf das angemeldete Konto. */
export function readStoredProject(id: string): Project | null {
  try {
    const raw = localStorage.getItem(PROJECT_PREFIX + id);
    if (raw === null) {
      known.delete(id);
      return null;
    }
    const hit = known.get(id);
    if (hit?.raw === raw) return hit.project;
    const project = parseProject(id, raw);
    known.set(id, { raw, project });
    return project;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
let cached: readonly Project[] | null = null;
const NONE: readonly Project[] = [];

function changed() {
  cached = null;
  for (const listener of listeners) listener();
}

/** Wirft, wenn der Browser nicht speichern kann. Wer speichert, muss das dem Nutzer sagen. */
export function writeProject(project: Project): void {
  const { id, ...data } = project;
  localStorage.setItem(PROJECT_PREFIX + id, JSON.stringify({ ...data, name: cleanName(data.name) }));
  changed();
}

/** Merkt sich, dass diese Fassung in der Cloud liegt. Spätere Änderungen gelten weiter als offen. */
export function markSynced(id: string, version: number, owner: string): void {
  const project = readStoredProject(id);
  if (project) writeProject({ ...project, synced: version, owner });
  // Während der Übertragung gelöscht: Dann muss auch die eben angekommene Fassung wieder weg.
  else noteDeletion({ id, owner, synced: version });
}

/** Entfernt nur die Kopie in diesem Browser. In der Cloud bleibt das Bauwerk. */
export function forgetProject(id: string): void {
  localStorage.removeItem(PROJECT_PREFIX + id);
  changed();
}

/** Löscht das Bauwerk. War es schon in der Cloud, wird es beim nächsten Abgleich auch dort gelöscht. */
export function removeProject(id: string): void {
  const project = readStoredProject(id);
  if (project?.owner && project.synced !== undefined) {
    noteDeletion({ id, owner: project.owner, synced: project.synced });
  }
  forgetProject(id);
}

export interface Deletion {
  id: string;
  owner: string;
  synced: number;
}

function noteDeletion({ id, owner, synced }: Deletion): void {
  localStorage.setItem(DELETED_PREFIX + id, JSON.stringify({ owner, synced }));
}

function storedKeys(prefix: string): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(prefix)) keys.push(key.slice(prefix.length));
  }
  return keys;
}

export function listDeletions(owner: string): Deletion[] {
  return storedKeys(DELETED_PREFIX).flatMap((id) => {
    try {
      const data = JSON.parse(localStorage.getItem(DELETED_PREFIX + id)!) as Omit<Deletion, 'id'>;
      return data.owner === owner ? [{ id, owner, synced: data.synced }] : [];
    } catch {
      return [];
    }
  });
}

export const clearDeletion = (id: string): void => localStorage.removeItem(DELETED_PREFIX + id);

/** Bauwerke, die zu einem gerade nicht angemeldeten Konto gehören. */
export function countHiddenProjects(): number {
  try {
    return storedKeys(PROJECT_PREFIX).filter((id) => {
      const project = readStoredProject(id);
      return project !== null && !isVisible(project);
    }).length;
  } catch {
    return 0;
  }
}

/** Nach dem Abmelden sollen auf einem gemeinsamen Gerät keine Bauwerke des Kontos liegen bleiben. */
export function forgetSyncedProjects(owner: string): void {
  for (const id of storedKeys(PROJECT_PREFIX)) {
    const project = readStoredProject(id);
    if (project?.owner === owner && project.synced === project.updatedAt) forgetProject(id);
  }
}

/** Nach dem Löschen des Kontos bleiben die Bauwerke einfach in diesem Browser. */
export function releaseProjects(owner: string): void {
  for (const id of storedKeys(PROJECT_PREFIX)) {
    const project = readStoredProject(id);
    if (project?.owner !== owner) continue;
    const own = { ...project };
    delete own.owner;
    delete own.synced;
    writeProject(own);
  }
  for (const { id } of listDeletions(owner)) clearDeletion(id);
}

export function renameProject(id: string, name: string): void {
  const project = readProject(id);
  if (project) writeProject({ ...project, name: cleanName(name), updatedAt: nextVersion(project.updatedAt) });
}

export function duplicateProject(id: string): Project | null {
  const project = readProject(id);
  if (!project) return null;
  return createProject(t('{name} (Kopie)', { name: project.name.slice(0, 52) }), project.planks, project.activeStep);
}

/** Neue Bauwerke gehören gleich zum angemeldeten Konto. */
export const ownership = (): Pick<Project, 'owner'> => {
  const owner = currentAccount();
  return owner ? { owner } : {};
};

export function createProject(name: string, planks: KaplaPlank[], activeStep = lastStep(planks)): Project {
  const project: Project = { id: createProjectId(), name: cleanName(name), planks, activeStep, updatedAt: Date.now(), ...ownership() };
  writeProject(project);
  return project;
}

/** Alle Bauwerke dieses Browsers, das zuletzt geänderte zuerst. Ohne Änderung kommt dieselbe Liste zurück. */
export function listProjects(): readonly Project[] {
  if (cached) return cached;
  const found: Project[] = [];
  try {
    for (const id of storedKeys(PROJECT_PREFIX)) {
      const project = readProject(id);
      if (project) found.push(project);
    }
  } catch {
    return NONE;
  }
  cached = found.sort((a, b) => b.updatedAt - a.updatedAt);
  return cached;
}

export const noProjects = (): readonly Project[] => NONE;

/** Meldet Änderungen aus diesem und aus anderen Fenstern. */
export function subscribeProjects(listener: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === ACCOUNT_KEY || e.key.startsWith(PROJECT_PREFIX)) changed();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Früher gab es nur ein Bauwerk, gespeichert zusammen mit den Einstellungen. Es wird einmal zu einem
 * eigenen Projekt. Gelingt das nicht, bleibt der alte Eintrag stehen.
 */
export function adoptLegacyProject(): void {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const stored = JSON.parse(raw) as { state?: Record<string, unknown>; version?: number } | null;
    if (!stored?.state || !('planks' in stored.state)) return;
    const { planks: old, projectName, activeStep, ...settings } = stored.state;
    const planks = sanitizePlanks(old);
    // Erst Platz schaffen, dann schreiben: Ein großes Bauwerk passt sonst womöglich nicht zweimal in den Speicher.
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...stored, state: settings }));
    if (planks.length === 0) return;
    const step = Number(activeStep);
    writeProject({
      id: createProjectId(),
      name: cleanName(projectName),
      planks,
      activeStep: step >= 1 ? Math.round(step) : lastStep(planks),
      updatedAt: Date.now(),
    });
  } catch (error) {
    console.warn('KaplaStudio: Das bisherige Bauwerk ließ sich nicht übernehmen.', error);
    try {
      if (raw) localStorage.setItem(STORAGE_KEY, raw);
    } catch {
      // Dann ist der Speicher ganz gesperrt, und es gibt nichts zu retten.
    }
  }
}
