import { cosDeg, sinDeg } from './geometry';
import { NATURAL_COLOR, PLANK_COLORS, type KaplaPlank, type PlankOrientation, type Tilt, type Vec3 } from './kaplaConstants';
import { withLayers } from './layers';
import { estimate } from './pdf/plan';
import { cleanCoord } from './snapping';
import { planSteps } from './stepPlanner';

const DARK = PLANK_COLORS[1]!.value;
const RED = PLANK_COLORS[2]!.value;
const BLUE = PLANK_COLORS[3]!.value;
const GREEN = PLANK_COLORS[4]!.value;
const YELLOW = PLANK_COLORS[5]!.value;

export type TemplateGroup = 50 | 100 | 500 | 5000;

export interface TemplateInfo {
  id: string;
  name: string;
  group: TemplateGroup;
  blurb: string;
}

export interface Template extends TemplateInfo {
  planks: KaplaPlank[];
  count: number;
  level: 'Anfänger' | 'Fortgeschritten' | 'Meister';
}

/** Sammelt Steine und vergibt stabile IDs, Schritte und Ebenen. */
class Yard {
  readonly planks: KaplaPlank[] = [];

  add(
    x: number,
    y: number,
    z: number,
    orientation: PlankOrientation = 'flat',
    rotationY = 0,
    tilt: Tilt = [0, 0],
    color = NATURAL_COLOR,
  ) {
    const position: Vec3 = [cleanCoord(x), cleanCoord(y), cleanCoord(z)];
    this.planks.push({
      id: `v${this.planks.length}`,
      position,
      rotationY: cleanCoord(rotationY),
      tilt: [cleanCoord(tilt[0]), cleanCoord(tilt[1])],
      orientation,
      color,
      step: 1,
      layer: 1,
    });
    return this;
  }

  done(): KaplaPlank[] {
    const layered = withLayers(this.planks);
    const planned = new Map(planSteps(layered, 8).map((p) => [p.id, p.step]));
    return layered.map((p) => {
      const step = planned.get(p.id) ?? p.step;
      return p.step === step ? p : { ...p, step };
    });
  }
}

function ring(
  b: Yard,
  cx: number,
  cz: number,
  y: number,
  radius: number,
  count: number,
  offset: number,
  orientation: PlankOrientation,
  radial = false,
  color = NATURAL_COLOR,
) {
  for (let i = 0; i < count; i++) {
    const a = offset + (i * 360) / count;
    b.add(cx + radius * sinDeg(a), y, cz + radius * cosDeg(a), orientation, radial ? a : a + 90, [0, 0], color);
  }
}

function crossTower(b: Yard, layers: number, cx: number, cz: number, orientation: 'flat' | 'edge' = 'flat', y0 = 0, color = NATURAL_COLOR) {
  const h = orientation === 'flat' ? 1 : 3;
  const d = orientation === 'flat' ? 6 : 7;
  for (let l = 0; l < layers; l++) {
    for (const s of [-d, d]) {
      if (l % 2) b.add(cx, y0 + (l + 0.5) * h, cz + s, orientation, 90, [0, 0], color);
      else b.add(cx + s, y0 + (l + 0.5) * h, cz, orientation, 0, [0, 0], color);
    }
  }
  return y0 + layers * h;
}

function roof(b: Yard, angle: number, cx: number, y: number, z: number, color = NATURAL_COLOR) {
  const s = sinDeg(angle);
  const c = cosDeg(angle);
  const reach = 7.5 * c + 0.5 * s;
  const height = y + 7.5 * s + 0.5 * c;
  b.add(cx - reach, height, z, 'flat', 90, [-angle, 0], color);
  b.add(cx + reach, height, z, 'flat', 90, [angle, 0], color);
}

/** Quadratische Lage aus parallelen Steinen. `size` ist ein Vielfaches von 15. */
function filledSquare(b: Yard, y: number, size: number, alongX: boolean, color = NATURAL_COLOR) {
  const across = size / 3;
  const along = size / 15;
  const halfA = ((across - 1) * 3) / 2;
  const halfL = ((along - 1) * 15) / 2;
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < along; j++) {
      const a = -halfA + i * 3;
      const l = -halfL + j * 15;
      if (alongX) b.add(l, y, a, 'flat', 90, [0, 0], color);
      else b.add(a, y, l, 'flat', 0, [0, 0], color);
    }
  }
}

function smallTower(): KaplaPlank[] {
  const b = new Yard();
  crossTower(b, 25, 0, 0);
  return b.done();
}

function twist(layers: number, degrees: number): KaplaPlank[] {
  const b = new Yard();
  for (let i = 0; i < layers; i++) b.add(0, i + 0.5, 0, 'flat', i * degrees);
  return b.done();
}

/** Lange Mauer aus zwei Steinreihen, oben Zinnen. */
function wall(): KaplaPlank[] {
  const b = new Yard();
  const rows = [-1.5, 1.5];
  for (let l = 0; l < 6; l++) {
    for (const z of rows) {
      for (let i = 0; i < 4; i++) b.add(-22.5 + i * 15, l + 0.5, z, 'flat', 90, [0, 0], l === 5 ? DARK : NATURAL_COLOR);
    }
  }
  b.add(-15, 6.5, 0, 'flat', 0).add(15, 6.5, 0, 'flat', 0);
  return b.done();
}

/** Drei Stufen, jede Lage um 90° gedreht. */
function pyramid(): KaplaPlank[] {
  const b = new Yard();
  let y = 0.5;
  const tier = (n: number, layers: number, color: string) => {
    for (let l = 0; l < layers; l++, y++) {
      const span = ((n - 1) * 3) / 2;
      for (let i = 0; i < n; i++) {
        const o = -span + i * 3;
        if (l % 2 === 0) b.add(o, y, 0, 'flat', 0, [0, 0], color);
        else b.add(0, y, o, 'flat', 90, [0, 0], color);
      }
    }
  };
  tier(6, 5, NATURAL_COLOR);
  tier(4, 4, DARK);
  tier(2, 2, NATURAL_COLOR);
  return b.done();
}

/** Zwei Kreuztürme, Fahrbahn und Auffahrten. */
function beamBridge(): KaplaPlank[] {
  const b = new Yard();
  for (const cx of [-12, 12]) crossTower(b, 7, cx, 0);
  for (const z of [-6, -3, 0, 3, 6]) b.add(0, 7.5, z, 'flat', 90);
  for (const x of [-6, -3, 0, 3, 6]) b.add(x, 8.5, 0);
  for (const side of [-1, 1]) {
    for (const z of [-6, -3, 0, 3, 6]) b.add(side * 30, 0.5, z, 'flat', 90);
  }
  b.add(-6, 10.5, 0, 'edge').add(6, 10.5, 0, 'edge');
  return b.done();
}

function ship(): KaplaPlank[] {
  const b = new Yard();
  let y = 0;
  const hull = (count: number) => {
    for (let l = 0; l < count; l++, y++) {
      for (const side of [-1, 1]) {
        if (l % 2 === 0) {
          b.add(side * 7, y + 0.5, 0);
          for (const end of [-1, 1]) b.add(side * 5.8, y + 0.5, end * 15.4, 'flat', -10 * side * end);
        } else for (const end of [-1, 1]) b.add(side * 6.6, y + 0.5, end * 7.6, 'flat', -4 * side * end);
      }
      if (l % 2) for (const end of [-1, 1]) b.add(0, y + 0.5, end * 20, 'flat', 90);
    }
  };
  hull(6);
  for (let i = -6; i <= 6; i++) b.add(0, y + 0.5, i * 3.05, 'flat', 90, [0, 0], i === 0 ? DARK : NATURAL_COLOR);
  const deck = ++y;
  hull(4);
  for (const z of [-18.3, -15.25, -12.2, 12.2, 15.25, 18.3]) b.add(0, y + 0.5, z, 'flat', 90, [0, 0], BLUE);
  for (const z of [-18.3, -15.25, 15.25, 18.3]) b.add(0, y + 1.5, z, 'flat', 90, [0, 0], DARK);
  const mast = (z: number, parts: number) => {
    let top = deck;
    for (let i = 0; i < parts; i++) {
      if (i === 0) b.add(0, top + 7.5, z - 0.5, 'upright').add(0, top + 7.5, z + 0.5, 'upright');
      else b.add(0, top + 7.5, z, 'upright');
      top += 15;
      if (i < parts - 1) b.add(0, top + 0.5, z, 'flat', 90, [0, 0], YELLOW);
      top += 1;
    }
  };
  mast(-9.15, 2);
  mast(9.15, 3);
  return b.done();
}

function towerBridge(): KaplaPlank[] {
  const b = new Yard();
  const floor = (cx: number, y: number, color = NATURAL_COLOR) => {
    for (const s of [-6, -3, 0, 3, 6]) b.add(cx + s, y + 0.5, 0, 'flat', 0, [0, 0], color);
  };
  for (const side of [-1, 1]) {
    const cx = side * 18;
    crossTower(b, 2, cx, 0, 'edge');
    floor(cx, 6);
    for (const z of [-6, 0, 6]) b.add(cx - side * 5, 7.5, z, 'flat', 90);
    for (const z of [-3, 3]) b.add(cx + side * 5, 7.5, z, 'flat', 90);
    floor(cx, 8);
    crossTower(b, 4, cx, 0, 'edge', 9);
    floor(cx, 21);
    for (const z of [-3, 0, 3]) roof(b, 70, cx, 22, z, side < 0 ? RED : BLUE);
  }
  for (const z of [-6, 0, 6]) b.add(0, 8.5, z, 'flat', 90);
  for (const x of [-6, -3, 0, 3, 6]) b.add(x, 9.5, 0);
  for (const side of [-1, 1]) {
    for (const z of [-3, 0, 3]) b.add(side * 36, 0.5, z, 'flat', 90);
    b.add(side * 36, 1.5, 0);
  }
  return b.done();
}

function castleTower(b: Yard, cx: number, cz: number, layers: number, color = NATURAL_COLOR) {
  for (let l = 0; l < layers; l++) ring(b, cx, cz, l + 0.5, 19.7, 8, (l % 2) * 22.5, 'flat', false, color);
  const top = layers;
  ring(b, cx, cz, top + 0.5, 19.7, 16, 0, 'flat', true);
  ring(b, cx, cz, top + 2.5, 21, 8, 0, 'edge');
  ring(b, cx, cz, top + 5.5, 21, 8, 22.5, 'edge');
  ring(b, cx, cz, top + 7.5, 21, 8, 11.25, 'flat', true, DARK);
}

function smallCastle(): KaplaPlank[] {
  const b = new Yard();
  for (const cx of [-42, 42]) {
    for (let l = 0; l < 4; l++) ring(b, cx, 0, l + 0.5, 19.7, 8, (l % 2) * 22.5, 'flat');
  }
  for (const x of [-12, 12]) {
    for (let l = 0; l < 7; l++) {
      for (const s of [-6, 6]) {
        if (l % 2) b.add(x + s, l + 0.5, 0);
        else b.add(x, l + 0.5, s, 'flat', 90);
      }
    }
  }
  for (const x of [-15, 0, 15]) for (const z of [-6, 6]) b.add(x, 7.5, z, 'flat', 90);
  for (let x = -18; x <= 18; x += 6) b.add(x, 9.5, 0, 'edge', 0, [0, 0], DARK);
  b.add(0, 0.5, 10, 'flat', 90);
  const angle = (Math.asin(1 / 12) * 180) / Math.PI;
  const s = sinDeg(angle);
  const c = cosDeg(angle);
  b.add(0, 7.5 * s + 0.5 * c, 11.5 + 12 * c - 7.5 * c + 0.5 * s, 'flat', 0, [angle, 0]);
  return b.done();
}

function roundTower(): KaplaPlank[] {
  const b = new Yard();
  for (let l = 0; l < 11; l++) ring(b, 0, 0, l + 0.5, 19.7, 8, (l % 2) * 22.5, 'flat', false, l % 2 ? DARK : NATURAL_COLOR);
  ring(b, 0, 0, 11.5, 19.7, 12, 0, 'flat', true, GREEN);
  return b.done();
}

function gateWall(b: Yard, x: number, z: number, alongX: boolean, layers: number) {
  for (let l = 0; l < layers; l++) {
    for (const s of [-6, 6]) {
      if (alongX) {
        if (l % 2) b.add(x + s, l + 0.5, z);
        else b.add(x, l + 0.5, z + s, 'flat', 90);
      } else if (l % 2) b.add(x, l + 0.5, z + s, 'flat', 90);
      else b.add(x + s, l + 0.5, z);
    }
  }
}

function greatCastle(): KaplaPlank[] {
  const b = new Yard();
  const corners: [number, number][] = [
    [-48, -48],
    [48, -48],
    [-48, 48],
    [48, 48],
  ];
  for (const [cx, cz] of corners) castleTower(b, cx, cz, 6);

  for (const z of [-48, 48]) {
    for (const x of [-12, 12]) gateWall(b, x, z, true, 6);
    for (const x of [-15, 0, 15]) for (const s of [-6, 6]) b.add(x, 6.5, z + s, 'flat', 90);
    for (let x = -18; x <= 18; x += 6) b.add(x, 8.5, z, 'edge', 0, [0, 0], DARK);
  }
  for (const x of [-48, 48]) {
    for (const z of [-12, 12]) gateWall(b, x, z, false, 6);
    for (const z of [-15, 0, 15]) for (const s of [-6, 6]) b.add(x + s, 6.5, z);
    for (let z = -18; z <= 18; z += 6) b.add(x, 8.5, z, 'edge', 90, [0, 0], DARK);
  }
  return b.done();
}

/** Breiter Sockel, hoher Schaft und eine kleine Krone. Über 5000 Steine. */
function giantTower(): KaplaPlank[] {
  const b = new Yard();
  let y = 0.5;
  const tier = (size: number, layers: number, color: string) => {
    for (let l = 0; l < layers; l++, y++) filledSquare(b, y, size, l % 2 === 1, color);
  };
  tier(45, 16, DARK);
  for (let band = 0; band < 11; band++) tier(30, 20, band % 2 === 0 ? NATURAL_COLOR : DARK);
  tier(30, 8, NATURAL_COLOR);
  tier(15, 6, RED);
  for (const x of [-6, 6]) b.add(x, y, 0, 'flat', 0, [0, 0], YELLOW);
  for (const z of [-6, 6]) b.add(0, y + 1, z, 'flat', 90, [0, 0], YELLOW);
  return b.done();
}

function greatPyramid(): KaplaPlank[] {
  const b = new Yard();
  let y = 0.5;
  const tier = (size: number, layers: number, color: string) => {
    for (let l = 0; l < layers; l++, y++) filledSquare(b, y, size, l % 2 === 1, color);
  };
  tier(45, 8, NATURAL_COLOR);
  tier(30, 5, DARK);
  tier(15, 8, NATURAL_COLOR);
  return b.done();
}

const BUILDERS: Record<string, () => KaplaPlank[]> = {
  'kleiner-turm': smallTower,
  drehsaeule: () => twist(50, 6),
  mauer: wall,
  pyramide: pyramid,
  bruecke: beamBridge,
  segelschiff: ship,
  turmbruecke: towerBridge,
  ritterburg: smallCastle,
  'hohe-drehsaeule': () => twist(100, 5),
  rundturm: roundTower,
  'grosse-ritterburg': greatCastle,
  'grosse-pyramide': greatPyramid,
  riesenturm: giantTower,
};

export const TEMPLATE_GROUPS: { group: TemplateGroup; title: string; hint: string }[] = [
  { group: 50, title: '50 Steine', hint: 'Kurze Bauwerke für den Einstieg.' },
  { group: 100, title: 'Etwa 100 Steine', hint: 'Die bekannten Bauwerke und etwas größere Türme.' },
  { group: 500, title: '500 Steine', hint: 'Große Bauwerke für Fortgeschrittene.' },
  { group: 5000, title: '5000 Steine', hint: 'Ein gewaltiger Turm aus tausenden Steinen.' },
];

const INFOS: TemplateInfo[] = [
  { id: 'kleiner-turm', name: 'Kleiner Turm', group: 50, blurb: 'Zwei Steine pro Lage, immer über Kreuz.' },
  { id: 'drehsaeule', name: 'Drehsäule', group: 50, blurb: 'Ein Stein pro Lage, jede Lage etwas weitergedreht.' },
  { id: 'mauer', name: 'Mauer mit Zinnen', group: 50, blurb: 'Eine gerade Mauer mit Zinnen obendrauf.' },
  { id: 'pyramide', name: 'Stufenpyramide', group: 50, blurb: 'Drei Stufen, jede Lage quer zur vorigen.' },
  { id: 'bruecke', name: 'Balkenbrücke', group: 50, blurb: 'Zwei Türme und eine Fahrbahn dazwischen.' },
  { id: 'segelschiff', name: 'Segelschiff', group: 100, blurb: 'Rumpf mit kleinen Winkeln, Deck und zwei Masten.' },
  { id: 'turmbruecke', name: 'Turmbrücke', group: 100, blurb: 'Zwei Türme, Fahrbahn und schräge Dächer.' },
  { id: 'ritterburg', name: 'Ritterburg', group: 100, blurb: 'Zwei Türme, Tor, Zinnen und eine Rampe.' },
  { id: 'hohe-drehsaeule', name: 'Hohe Drehsäule', group: 100, blurb: 'Hundert Lagen, jede um fünf Grad gedreht.' },
  { id: 'rundturm', name: 'Rundturm', group: 100, blurb: 'Achteckige Ringe, Lage für Lage versetzt.' },
  { id: 'grosse-ritterburg', name: 'Große Ritterburg', group: 500, blurb: 'Vier Ecktürme, Mauern, Tor und Bergfried.' },
  { id: 'grosse-pyramide', name: 'Große Stufenpyramide', group: 500, blurb: 'Drei breite Stufen aus hunderten Steinen.' },
  { id: 'riesenturm', name: 'Riesenturm', group: 5000, blurb: 'Breiter Sockel, hoher Schaft und eine Krone aus über 5000 Steinen.' },
];

const cache = new Map<string, Template>();

export function listTemplates(): Template[] {
  return INFOS.map((info) => getTemplate(info.id)!);
}

export function getTemplate(id: string): Template | undefined {
  const hit = cache.get(id);
  if (hit) return hit;
  const info = INFOS.find((item) => item.id === id);
  const build = BUILDERS[id];
  if (!info || !build) return undefined;
  const planks = build();
  const template: Template = { ...info, planks, count: planks.length, level: estimate(planks).level };
  cache.set(id, template);
  return template;
}

export function templatesInGroup(group: TemplateGroup): Template[] {
  return listTemplates().filter((item) => item.group === group);
}
