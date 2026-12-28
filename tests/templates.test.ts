import { beforeAll, describe, expect, it } from 'vitest';
import { loadRapier, settle } from '@/lib/physics';
import { findProblems } from '@/lib/stepPlanner';
import { getTemplate, listTemplates, templatesInGroup } from '@/lib/templates';

let rapier: Awaited<ReturnType<typeof loadRapier>>;
beforeAll(async () => {
  rapier = await loadRapier();
});

describe('Beispiel-Vorlagen', () => {
  it('liefert kleine, mittlere und große Bauwerke', () => {
    expect(templatesInGroup(50)).toHaveLength(3);
    expect(templatesInGroup(100)).toHaveLength(7);
    expect(templatesInGroup(200)).toHaveLength(1);
    expect(templatesInGroup(500)).toHaveLength(4);
    expect(listTemplates()).toHaveLength(15);
  });

  it('hält die Steinzahlen ein', () => {
    for (const template of templatesInGroup(50)) expect(template.count).toBe(50);
    for (const template of templatesInGroup(100)) {
      expect(template.count).toBeGreaterThanOrEqual(75);
      expect(template.count).toBeLessThanOrEqual(130);
    }
    expect(getTemplate('helix-turm')?.count).toBe(120);
    for (const template of templatesInGroup(500)) expect(template.count).toBeGreaterThanOrEqual(175);
  });

  it('nimmt die Referenzbauwerke auf', () => {
    expect(getTemplate('drehsaeule')?.count).toBe(50);
    expect(getTemplate('hohe-drehsaeule')?.count).toBe(100);
    expect(getTemplate('segelschiff')?.name).toBe('Segelschiff');
    expect(getTemplate('turmbruecke')?.name).toBe('Turmbrücke');
    expect(getTemplate('helix-turm')?.name).toBe('Helix-Turm');
    expect(getTemplate('haus-mit-turm')?.name).toBe('Haus mit Turm');
    expect(getTemplate('ritterburg')).toBeUndefined();
    expect(getTemplate('riesenturm')).toBeUndefined();
  });

  for (const template of listTemplates()) {
    it(`${template.name} ist kollisionsfrei und steht`, () => {
      expect(findProblems(template.planks)).toEqual({ floating: [], colliding: [] });
      expect(template.planks.every((plank) => plank.step >= 1)).toBe(true);
      expect(settle(rapier, template.planks)).toEqual([]);
    }, template.count > 1000 ? 180_000 : 20_000);
  }
});
