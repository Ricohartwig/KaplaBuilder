import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NATURAL_COLOR, type KaplaPlank } from '@/lib/kaplaConstants';

const disk = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => disk.get(key) ?? null,
  setItem: (key: string, value: string) => void disk.set(key, value),
  removeItem: (key: string) => void disk.delete(key),
});

const { STORAGE_KEY } = await import('@/store/useKaplaStore');
const { hasSavedBuild, savedProjectName, writeBuildProject, writeTemplateProject } = await import('@/lib/savedProject');
const { getTemplate } = await import('@/lib/templates');

const stone = (id: string): KaplaPlank => ({
  id,
  position: [0, 0.5, 0],
  rotationY: 0,
  tilt: [0, 0],
  orientation: 'flat',
  color: NATURAL_COLOR,
  step: 1,
  layer: 1,
});

beforeEach(() => disk.clear());
afterEach(() => disk.clear());

describe('Gespeichertes Projekt', () => {
  it('erkennt ein eigenes Bauwerk', () => {
    expect(hasSavedBuild()).toBe(false);
    disk.set(STORAGE_KEY, JSON.stringify({ state: { planks: [stone('eigen')], projectName: 'Mein Bauwerk' }, version: 1 }));
    expect(hasSavedBuild()).toBe(true);
  });

  it('schreibt die Vorlage und behält andere Einstellungen', () => {
    disk.set(STORAGE_KEY, JSON.stringify({ state: { planks: [stone('eigen')], theme: 'dark', projectName: 'Mein Bauwerk' }, version: 1 }));
    const template = getTemplate('kleiner-turm')!;
    writeTemplateProject(template);
    const saved = JSON.parse(disk.get(STORAGE_KEY)!) as { state: { planks: KaplaPlank[]; theme: string; projectName: string } };
    expect(saved.state.theme).toBe('dark');
    expect(saved.state.projectName).toBe('Kleiner Turm');
    expect(saved.state.planks).toHaveLength(50);
    expect(saved.state.planks[0]?.id).not.toBe('eigen');
  });

  it('schreibt ein geladenes Bauwerk und behält andere Einstellungen', () => {
    disk.set(STORAGE_KEY, JSON.stringify({ state: { planks: [stone('eigen')], theme: 'dark', projectName: 'Mein Bauwerk' }, version: 1 }));
    writeBuildProject('Brücke', [stone('neu')]);
    const saved = JSON.parse(disk.get(STORAGE_KEY)!) as { state: { planks: KaplaPlank[]; theme: string; projectName: string } };
    expect(saved.state.theme).toBe('dark');
    expect(saved.state.projectName).toBe('Brücke');
    expect(saved.state.planks.map((plank) => plank.id)).toEqual(['neu']);
    expect(savedProjectName()).toBe('Brücke');
  });
});
