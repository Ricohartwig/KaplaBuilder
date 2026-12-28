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
  /** Zeitpunkt der letzten Änderung in Millisekunden */
  updatedAt: number;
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
    };
  } catch {
    return null;
  }
}

// Unveränderte Einträge nicht bei jedem Blick auf die Liste neu lesen.
const known = new Map<string, { raw: string; project: Project | null }>();

export function readProject(id: string): Project | null {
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

export function removeProject(id: string): void {
  localStorage.removeItem(PROJECT_PREFIX + id);
  changed();
}

export function renameProject(id: string, name: string): void {
  const project = readProject(id);
  if (project) writeProject({ ...project, name: cleanName(name), updatedAt: Date.now() });
}

export function duplicateProject(id: string): Project | null {
  const project = readProject(id);
  if (!project) return null;
  const copy = { ...project, id: createProjectId(), name: cleanName(`${project.name.slice(0, 52)} (Kopie)`), updatedAt: Date.now() };
  writeProject(copy);
  return copy;
}

export function createProject(name: string, planks: KaplaPlank[]): Project {
  const project = { id: createProjectId(), name: cleanName(name), planks, activeStep: lastStep(planks), updatedAt: Date.now() };
  writeProject(project);
  return project;
}

/** Alle Bauwerke dieses Browsers, das zuletzt geänderte zuerst. Ohne Änderung kommt dieselbe Liste zurück. */
export function listProjects(): readonly Project[] {
  if (cached) return cached;
  const found: Project[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(PROJECT_PREFIX)) continue;
      const project = readProject(key.slice(PROJECT_PREFIX.length));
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
    if (e.key === null || e.key.startsWith(PROJECT_PREFIX)) changed();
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
