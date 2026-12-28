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

export function savedProjectName(): string {
  const name = readStored()?.state?.projectName;
  return typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : 'Mein Bauwerk';
}

/** Schreibt Steine und Namen in denselben Speicher, den der Editor lädt. Einstellungen bleiben erhalten. */
export function writeBuildProject(name: string, planks: readonly KaplaPlank[]): void {
  const stored = readStored();
  const state = { ...(stored?.state ?? {}) };
  state.planks = planks;
  state.projectName = name;
  state.activeStep = lastStep(planks);
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ state, version: stored?.version ?? 2 }));
}

/** Schreibt die Vorlage in denselben Speicher, den der Editor lädt. Einstellungen bleiben erhalten. */
export function writeTemplateProject(template: Template): void {
  writeBuildProject(template.name, template.planks);
}
