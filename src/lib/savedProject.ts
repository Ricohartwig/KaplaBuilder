import { sanitizePlanks } from './persistence';
import { STORAGE_KEY } from '@/store/useKaplaStore';
import type { KaplaPlank } from './kaplaConstants';
import { lastStep } from './stepPlanner';
import type { Template } from './templates';

interface Stored {
  state?: Record<string, unknown>;
  version?: number;
}

function readStored(): Stored | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

/** Steine des eigenen Projekts, ohne den Editor zu laden. */
export function savedPlanks(): KaplaPlank[] {
  return sanitizePlanks(readStored()?.state?.planks);
}

export function hasSavedBuild(): boolean {
  return savedPlanks().length > 0;
}

/** Schreibt die Vorlage in denselben Speicher, den der Editor lädt. Einstellungen bleiben erhalten. */
export function writeTemplateProject(template: Template): void {
  const stored = readStored();
  const state = { ...(stored?.state ?? {}) };
  state.planks = template.planks;
  state.projectName = template.name;
  state.activeStep = lastStep(template.planks);
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ state, version: stored?.version ?? 1 }));
}
