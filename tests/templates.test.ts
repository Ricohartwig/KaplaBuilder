import { beforeAll, describe, expect, it } from 'vitest';
import { loadRapier, settle } from '@/lib/physics';
import { findProblems } from '@/lib/stepPlanner';
import { getTemplate, listTemplates, templatesInGroup } from '@/lib/templates';

let rapier: Awaited<ReturnType<typeof loadRapier>>;
beforeAll(async () => {
  rapier = await loadRapier();
});

describe('Beispiel-Vorlagen', () => {
  it('liefert fünf kleine, fünf mittlere, zwei große und einen Riesenturm', () => {
    expect(templatesInGroup(50)).toHaveLength(5);
    expect(templatesInGroup(100)).toHaveLength(5);
    expect(templatesInGroup(500)).toHaveLength(2);
    expect(templatesInGroup(5000)).toHaveLength(1);
    expect(listTemplates()).toHaveLength(13);
  });

  it('hält die Steinzahlen ein', () => {
    for (const template of templatesInGroup(50)) expect(template.count).toBe(50);
    for (const template of templatesInGroup(100)) {
      expect(template.count).toBeGreaterThanOrEqual(90);
      expect(template.count).toBeLessThanOrEqual(110);
    }
    for (const template of templatesInGroup(500)) expect(template.count).toBe(500);
    expect(templatesInGroup(5000)[0]!.count).toBeGreaterThanOrEqual(5000);
  });

  it('nimmt die Referenzbauwerke auf', () => {
    expect(getTemplate('drehsaeule')?.count).toBe(50);
    expect(getTemplate('hohe-drehsaeule')?.count).toBe(100);
    expect(getTemplate('segelschiff')?.name).toBe('Segelschiff');
    expect(getTemplate('ritterburg')?.name).toBe('Ritterburg');
    expect(getTemplate('turmbruecke')?.name).toBe('Turmbrücke');
  });

  for (const template of listTemplates()) {
    it(`${template.name} ist kollisionsfrei und steht`, () => {
      expect(findProblems(template.planks)).toEqual({ floating: [], colliding: [] });
      expect(template.planks.every((plank) => plank.step >= 1)).toBe(true);
      expect(settle(rapier, template.planks)).toEqual([]);
    }, template.count > 1000 ? 180_000 : 20_000);
  }
});
