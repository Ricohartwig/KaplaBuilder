import { beforeEach, describe, expect, it } from 'vitest';
import { describeHeight, describePlace, describePose, readingOrder } from '@/lib/describe';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { setViewTheta } from '@/lib/viewAxes';
import { selectNext } from '@/store/editorActions';
import { useKaplaStore } from '@/store/useKaplaStore';

const stone = (id: string, x: number, y: number, z: number, layer: number): KaplaPlank => ({ id, position: [x, y, z], rotationY: 0, tilt: [0, 0], orientation: 'flat', color: '#E3C396', step: 1, layer });

describe('Beschreibung für Vorleseprogramme', () => {
  beforeEach(() => setViewTheta(0));

  it('nennt den Ort vom Betrachter aus', () => {
    expect(describePlace([3, 0, 2.5])).toBe('3 rechts, 2,5 vorn');
    expect(describePlace([0, 0, 0])).toBe('in der Mitte');
    // Von der anderen Seite gesehen ist links rechts.
    setViewTheta(Math.PI);
    expect(describePlace([3, 0, 2.5])).toBe('3 links, 2,5 hinten');
  });

  it('nennt Lage und Höhe', () => {
    expect(describePose({ orientation: 'edge', rotationY: 270, tilt: [0, 0] })).toBe('Hochkant, 90 Grad gedreht');
    expect(describePose({ orientation: 'flat', rotationY: 180, tilt: [15, 0] })).toBe('Flach, 15 Grad gekippt');
    expect(describeHeight(stone('a', 0, 0.5, 0, 1))).toBe('auf dem Boden');
    expect(describeHeight(stone('a', 0, 2.5, 0, 3))).toBe('1,6 Zentimeter hoch');
  });

  it('führt von unten nach oben durch das Bauwerk und nach dem Löschen an derselben Stelle weiter', () => {
    const planks = [stone('oben', 0, 1.5, 0, 2), stone('rechts', 5, 0.5, 0, 1), stone('links', -5, 0.5, 0, 1)];
    expect(readingOrder(planks).map((p) => p.id)).toEqual(['links', 'rechts', 'oben']);
    useKaplaStore.setState({ planks, selection: [], tool: 'build' });
    const at = () => useKaplaStore.getState().selection[0];
    selectNext(1);
    expect(at()).toBe('links');
    selectNext(1);
    expect(at()).toBe('rechts');
    useKaplaStore.getState().removePlanks(['rechts']);
    selectNext(1);
    expect(at()).toBe('oben');
    selectNext(-1);
    expect(at()).toBe('links');
  });
});
