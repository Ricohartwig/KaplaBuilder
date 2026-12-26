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

export type TemplateGroup = 50 | 100 | 500;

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

function roundTower(): KaplaPlank[] {
  const b = new Yard();
  for (let l = 0; l < 11; l++) ring(b, 0, 0, l + 0.5, 19.7, 8, (l % 2) * 22.5, 'flat', false, l % 2 ? DARK : NATURAL_COLOR);
  ring(b, 0, 0, 11.5, 19.7, 12, 0, 'flat', true, GREEN);
  return b.done();
}

/** Vorder- und Rückwand, Seitenwände stehen davor und dahinter, damit die Ecken sich nicht schneiden. */
function boxCourse(b: Yard, y: number, half: number, front: number[], back: number[]) {
  const side = half - 1.5;
  b.add(-side, y, 0).add(side, y, 0);
  for (const x of front) b.add(x, y, 9, 'flat', 90);
  for (const x of back) b.add(x, y, -9, 'flat', 90);
}

function solidXs(half: number): number[] {
  const count = Math.round((half * 2) / 15);
  const start = -((count - 1) * 15) / 2;
  return Array.from({ length: count }, (_, i) => start + i * 15);
}

/** Deckel auf den Wänden, Querbalken mit Überlappung, darauf die Bodendielen. */
function floorOn(b: Yard, top: number, half: number, wallXs: number[]) {
  const cap = top + 0.5;
  for (const x of wallXs) b.add(x, cap, 9, 'flat', 90).add(x, cap, -9, 'flat', 90);
  b.add(-(half - 1.5), cap, 0).add(half - 1.5, cap, 0);
  const beam = top + 1.5;
  for (const x of wallXs) b.add(x, beam, 7.2, 'flat', 90).add(x, beam, -7.2, 'flat', 90);
  const deck = top + 2.5;
  for (let x = -(half - 3); x <= half - 3 + 1e-6; x += 3) b.add(x, deck, 0);
  return top + 3;
}

/**
 * Haus mit versetzten Fenstern, schmalerem Obergeschoss, Turm, Streben und Giebel.
 * Die Maße folgen dem Vorbild: breiter Sockel, drei Fensterreihen darüber, ein Turm mit zwei Schlitzen.
 */
function houseTower(): KaplaPlank[] {
  const b = new Yard();
  const lower = solidXs(30);
  const tower = [0];

  for (let course = 0; course < 27; course++) {
    const y = course + 0.5;
    const band = course % 3;
    let front = lower;
    if (course > 0 && band === 1) front = course % 6 === 1 ? [-12, 12] : [-22.5, 0, 22.5];
    boxCourse(b, y, 30, front, lower);
  }

  const lowerDeck = floorOn(b, 27, 30, lower);

  const middleWall = [-15, 0, 15];
  for (const x of middleWall) b.add(x, lowerDeck + 0.5, 8.2, 'flat', 90).add(x, lowerDeck + 0.5, -8.2, 'flat', 90);
  for (let course = 0; course < 12; course++) {
    const y = lowerDeck + 1 + course + 0.5;
    const front = course % 4 === 1 || course % 4 === 2 ? [-9, 9] : middleWall;
    boxCourse(b, y, 22.5, front, middleWall);
  }

  const middleDeck = floorOn(b, lowerDeck + 1 + 12, 22.5, middleWall);

  for (const x of tower) b.add(x, middleDeck + 0.5, 8.2, 'flat', 90).add(x, middleDeck + 0.5, -8.2, 'flat', 90);
  for (let course = 0; course < 16; course++) {
    const y = middleDeck + 1 + course + 0.5;
    const slot = course === 4 || course === 5 || course === 10 || course === 11;
    if (slot) {
      b.add(-6, y, 1.2).add(6, y, 1.2);
      b.add(0, y, -9, 'flat', 90);
    } else boxCourse(b, y, 7.5, tower, tower);
  }

  const roof = floorOn(b, middleDeck + 1 + 16, 7.5, tower);

  const post = (x: number, z: number, base: number, pieces: number) => {
    for (let i = 0; i < pieces; i++) b.add(x, base + 1.5 + i * 3, z, 'edge');
  };
  post(0, 1.2, roof, 3);

  const angle = 70;
  const s = sinDeg(angle);
  const c = cosDeg(angle);
  const reach = 7.5 * c + 0.5 * s;
  const rise = 7.5 * s + 0.5 * c;
  b.add(-reach, roof + rise, 2.6, 'flat', 90, [-angle, 0]);
  b.add(reach, roof + rise, 2.6, 'flat', 90, [angle, 0]);

  const brace = (side: number, angle: number, xLow: number, yLow: number, z: number) => {
    const pitch = side * angle;
    const c = Math.abs(cosDeg(angle));
    const s = sinDeg(angle);
    b.add(xLow - side * 7.5 * c, yLow + 7.5 * s + 0.5 * c, z, 'flat', 90, [pitch, 0]);
  };
  brace(-1, 68, -28.7, 30, 6.2);
  brace(1, 68, 28.7, 30, 6.2);
  brace(-1, 42, -19.2, 46, 6.2);
  brace(1, 42, 19.2, 46, 6.2);

  return b.done();
}

const BUILDERS: Record<string, () => KaplaPlank[]> = {
  'kleiner-turm': smallTower,
  drehsaeule: () => twist(50, 6),
  bruecke: beamBridge,
  segelschiff: ship,
  turmbruecke: towerBridge,
  'hohe-drehsaeule': () => twist(100, 5),
  rundturm: roundTower,
  'haus-mit-turm': houseTower,
};

export const TEMPLATE_GROUPS: { group: TemplateGroup; title: string; hint: string }[] = [
  { group: 50, title: '50 Steine', hint: 'Kurze Bauwerke für den Einstieg.' },
  { group: 100, title: 'Etwa 100 Steine', hint: 'Die bekannten Bauwerke und etwas größere Türme.' },
  { group: 500, title: 'Viele Steine', hint: 'Ein Haus mit Turm, Fenstern und Giebel.' },
];

const INFOS: TemplateInfo[] = [
  { id: 'kleiner-turm', name: 'Kleiner Turm', group: 50, blurb: 'Zwei Steine pro Lage, immer über Kreuz.' },
  { id: 'drehsaeule', name: 'Drehsäule', group: 50, blurb: 'Ein Stein pro Lage, jede Lage etwas weitergedreht.' },
  { id: 'bruecke', name: 'Balkenbrücke', group: 50, blurb: 'Zwei Türme und eine Fahrbahn dazwischen.' },
  { id: 'segelschiff', name: 'Segelschiff', group: 100, blurb: 'Rumpf mit kleinen Winkeln, Deck und zwei Masten.' },
  { id: 'turmbruecke', name: 'Turmbrücke', group: 100, blurb: 'Zwei Türme, Fahrbahn und schräge Dächer.' },
  { id: 'hohe-drehsaeule', name: 'Hohe Drehsäule', group: 100, blurb: 'Hundert Lagen, jede um fünf Grad gedreht.' },
  { id: 'rundturm', name: 'Rundturm', group: 100, blurb: 'Achteckige Ringe, Lage für Lage versetzt.' },
  { id: 'haus-mit-turm', name: 'Haus mit Turm', group: 500, blurb: 'Versetzte Fenster, ein schmalerer Aufbau, Streben und ein Giebel.' },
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
