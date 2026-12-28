import { boxFromPose, cosDeg, sinDeg } from './geometry';
import type { KaplaPlank, Tilt } from './kaplaConstants';
import { crossTower, GREEN, roof, Yard, YELLOW } from './yard';

/** Vorlagen nach Fotos echter Bauwerke. */

const PAIR = [-1, 1] as const;

/**
 * Gefülltes Quadrat aus Steinlagen, Kantenlänge ein Vielfaches von drei. Vier Arme greifen wie ein
 * Windrad ineinander, darum sieht man an jeder Seite lange Kanten und Stirnflächen nebeneinander.
 */
function squareLayer(b: Yard, y: number, size: number) {
  if (size === 30 || size === 15) {
    for (let z = -size / 2 + 1.5; z < size / 2; z += 3) {
      if (size === 15) b.add(0, y + 0.5, z, 'flat', 90);
      else b.add(-7.5, y + 0.5, z, 'flat', 90).add(7.5, y + 0.5, z, 'flat', 90);
    }
    return;
  }
  const long = size > 30 ? 30 : 15;
  const width = size - long;
  if (width <= 0) return;
  const half = size / 2;
  for (let turn = 0; turn < 4; turn++) {
    for (let row = 1.5; row < width; row += 3) {
      for (let along = 7.5; along < long; along += 15) {
        const u = -half + along;
        const v = half - row;
        const [x, z] = [[u, v], [v, -u], [-u, -v], [-v, u]][turn]!;
        b.add(x!, y + 0.5, z!, 'flat', turn % 2 === 0 ? 90 : 0);
      }
    }
  }
  const hole = size - 2 * width;
  if (hole >= 15) squareLayer(b, y, hole);
}

/** Turm aus drei Stockwerken, darüber ein Adler mit ausgebreiteten Schwingen. */
export function eagleTower(): KaplaPlank[] {
  const b = new Yard();
  let y = 0;
  for (let floor = 0; floor < 3; floor++) {
    y = crossTower(b, 2, 0, 0, 'flat', y);
    for (const x of PAIR) for (const z of PAIR) b.add(x * 6, y + 7.5, z * 6, 'upright', x === z ? 0 : 90);
    roof(b, 78, 0, y, 6);
    // Drei Scheite: der mittlere steht, die anderen lehnen an ihm.
    b.add(0, y + 1.5, 0, 'edge');
    for (const side of PAIR) {
      const tilt: Tilt = [0, side * 22];
      const { min, max } = boxFromPose({ position: [0, 0, 0], rotationY: 0, tilt, orientation: 'edge' });
      b.lean(side > 0 ? 0.51 - min[0] : -0.51 - max[0], y, 0, 'edge', 0, tilt);
    }
    y += 15;
  }
  y = crossTower(b, 2, 0, 0, 'flat', y);
  for (const x of [-6, 0, 6]) b.add(x, y + 0.5, 0);
  y += 1;
  // Auskragende Platte: Jeder Stein liegt mit seiner Mitte noch auf dem Turm.
  [-6, -3, 0, 3, 6].forEach((z, i) => b.add(i % 2 ? -3 : 3, y + 0.5, z, 'flat', 90));
  for (let x = -9; x <= 9; x += 3) b.add(x, y + 1.5, 0);
  y += 2;

  // Je Flügellage: auf welchen Bahnen Steine liegen und wie viele das innere Ende beschweren.
  const wings = [
    { lanes: [-6, 6], weights: 0 },
    { lanes: [-6, 6], weights: 5 },
    { lanes: [-6, 0, 6], weights: 5 },
    { lanes: [-6, 0, 6], weights: 4 },
  ];
  const START = 3.65;
  const SPACER = 13;
  // Unterkante innen (px, py) und Neigung der Flügel. Jede Lage liegt innen auf der vorigen, außen auf einem Querholz.
  let px = 0;
  let py = y;
  let angle = 0;
  for (const [k, { lanes, weights }] of wings.entries()) {
    const c = cosDeg(angle);
    const s = sinDeg(angle);
    const at = (along: number, up: number): [number, number] => [px + along * c - up * s, py + along * s + up * c];
    const [mx, my] = at(7.5, 0.5);
    // Beide Seiten zugleich, einseitig belastet kippt der Turm.
    b.section(true);
    for (const side of PAIR) {
      for (const z of lanes) b.add(side * mx, my, z, 'flat', 90, [-side * angle, 0]);
      // Steine auf dem inneren Ende halten den Flügel unten, sonst kippt er nach außen.
      for (let n = 0; n < weights; n++) {
        const [wx, wy] = at(2.05, 1.5 + n);
        b.add(side * wx, wy, 0, 'flat', 0, [0, side * angle]);
      }
    }
    if (k === 0) {
      b.section();
      // Rumpf und Kopf kommen vor den oberen Flügeln, ihr Gewicht hält den Turm in der Mitte.
      let top = y + 1;
      for (let k = 0; k < 5; k++, top++) b.add(-1.5, top + 0.5, 0).add(1.5, top + 0.5, 0);
      b.add(-1.2, top + 1.5, 0, 'edge').add(1.2, top + 1.5, 0, 'edge');
      b.add(0, top + 3.5, 0);
      b.add(0, top + 5.5, 2, 'edge');
    }
    if (k === wings.length - 1) break;
    b.section(true);
    const [sx, sy] = at(SPACER, 1.5);
    for (const side of PAIR) b.add(side * sx, sy, 0, 'flat', 0, [0, side * angle]);
    const [nx, ny] = at(START, 1);
    px = nx;
    py = ny + 0.002;
    angle += (Math.atan(1 / (SPACER - 1.5 - START)) * 180) / Math.PI + 0.02;
  }
  return b.done();
}

/** Vier schräg zulaufende Füße, darüber Stockwerke aus Säulen und eine Spitze. */
export function eiffelTower(): KaplaPlank[] {
  const b = new Yard();
  const LEG = 12;
  const centre = (l: number) => 15.5 - l * 0.55;
  for (const sx of PAIR) {
    for (const sz of PAIR) {
      for (let l = 0; l < LEG; l++) {
        const c = centre(l);
        for (const s of [-6, 6]) {
          if (l % 2 === 0) b.add(sx * c, l + 0.5, sz * c + s, 'flat', 90);
          else b.add(sx * c + s, l + 0.5, sz * c);
        }
      }
    }
  }
  // Zwischen den Füßen verbinden Querbalken die Seiten.
  for (const s of PAIR) {
    b.add(0, 8.5, s * centre(8), 'flat', 90);
    b.add(s * centre(9), 9.5, 0);
  }
  let y = LEG;
  for (const z of [-14, -3.5, 3.5, 14]) for (const x of PAIR) b.add(x * 7.5, y + 0.5, z, 'flat', 90);
  y += 1;

  // Erstes Stockwerk: vier mal vier Säulen
  for (const x of [-13, -5, 5, 13]) for (const z of [-14, -3.5, 3.5, 14]) b.add(x, y + 7.5, z, 'upright');
  y += 15;
  for (const x of [-13, -5, 5, 13]) for (const z of PAIR) b.add(x, y + 0.5, z * 7.5);
  y += 1;
  for (const z of [-7, 0, 7]) for (const x of PAIR) b.add(x * 7.5, y + 0.5, z, 'flat', 90);
  y += 1;

  // Zweites und drittes Stockwerk, jeweils schmaler
  for (const x of [-6.8, 0, 6.8]) for (const z of [-7, 0, 7]) if (x !== 0 || z !== 0) b.add(x, y + 7.5, z, 'upright', 90);
  y += 15;
  for (const x of [-6.8, 0, 6.8]) b.add(x, y + 0.5, 0);
  for (const z of [-5, 0, 5]) b.add(0, y + 1.5, z, 'flat', 90);
  y += 2;
  for (const x of [-5, 0, 5]) for (const z of [-5, 5]) b.add(x, y + 7.5, z, 'upright', x === 0 ? 0 : 90);
  y += 15;
  for (const z of [-5, 5]) b.add(0, y + 0.5, z, 'flat', 90);
  for (const x of [-3.6, 0, 3.6]) b.add(x, y + 1.5, 0);
  y += 2;
  for (const x of PAIR) for (const z of PAIR) b.add(x * 3.6, y + 7.5, z * 4, 'upright', 90);
  y += 15;

  // Aussichtsplattform: ein Stern aus gekreuzten Lagen
  for (const z of [-4, 4]) b.add(0, y + 0.5, z, 'flat', 90);
  for (const x of [-4, 0, 4]) b.add(x, y + 1.5, 0);
  for (const s of [-2.6, 2.6]) b.add(s * cosDeg(45), y + 2.5, -s * sinDeg(45), 'flat', 45);
  for (const s of [-2.6, 2.6]) b.add(s * cosDeg(45), y + 3.5, s * sinDeg(45), 'flat', -45);
  b.add(-1.5, y + 4.5, 0).add(1.5, y + 4.5, 0);
  y += 5;
  b.add(0, y + 0.5, 0, 'flat', 90);
  y += 1;
  b.add(0, y + 7.5, -0.5, 'upright').add(0, y + 7.5, 0.5, 'upright');
  b.add(0, y + 22.5, 0, 'upright');
  return b.done();
}

/** Langes Haus mit zwei Sprossenfenstern, Tür, Stufendach und Kamin. */
export function cottage(): KaplaPlank[] {
  const b = new Yard();
  const LANES = [-6, -3, 0, 3, 6];
  for (const side of PAIR) {
    const cx = side * 15;
    let y = 0;
    const bricks = () => {
      for (const x of LANES) b.add(cx + x, y + 0.5, 0);
      y += 1;
    };
    for (let i = 0; i < 4; i++) bricks();
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 3; i++) for (const x of PAIR) b.add(cx + x * 6, y + i + 0.5, 0);
      b.add(cx, y + 1.5, 0, 'edge');
      y += 3;
      if (row === 0) {
        for (const z of LANES) b.add(cx, y + 0.5, z, 'flat', 90);
        y += 1;
      }
    }
    // Über dem Fenster liegen die Steine quer, sonst fehlt ihnen die Auflage.
    for (const z of LANES) b.add(cx, y + 0.5, z, 'flat', 90);
    y += 1;
    for (let i = 0; i < 2; i++, y += 3) for (const z of [-7, 0, 7]) b.add(cx, y + 1.5, z, 'edge', 90);
    for (let i = 0; i < 6; i++) b.add(side * 23, 1.5 + i * 3, 0, 'edge');
    for (const z of PAIR) b.add(side * 6, 7.5, z * 7, 'upright');
  }
  for (const z of [-7, 7]) b.add(0, 16.5, z, 'edge', 90);
  for (let x = -21; x <= 21; x += 3) b.add(x, 18.5, 0);
  // Stufendach
  for (let r = 0; r < 5; r++) {
    for (let i = 0; i < 5 - r; i++) for (const x of [-15, 0, 15]) b.add(x, 19.5 + r, (i - (4 - r) / 2) * 3, 'flat', 90);
  }
  b.add(-17, 31.5, 0, 'upright');
  return b.done();
}

/** Männchen mit Stäbchennase, das auf dem Boden sitzt und die Beine ausstreckt. */
export function sittingFigure(): KaplaPlank[] {
  const b = new Yard();
  const LANES = [-6, -3, 0, 3, 6];
  const across = (y: number) => LANES.forEach((z) => b.add(0, y + 0.5, z, 'flat', 90));
  const along = (y: number) => LANES.forEach((x) => b.add(x, y + 0.5, 0));
  let y = crossTower(b, 13, 0, 0);
  across(y);
  y += 1;
  // Schultern: Die Arme klemmen zwischen zwei Lagen.
  for (const x of [-3, 0, 3]) b.add(x, y + 0.5, 0);
  for (const side of PAIR) {
    for (const z of PAIR) b.add(side * 12.4, y + 0.5, z * 4.4, 'flat', 90 - side * z * 13);
  }
  y += 1;
  along(y);
  y += 1;
  // Kopf
  across(y);
  y += 1;
  along(y);
  y += 1;
  for (const x of [-6, -3, 3, 6]) b.add(x, y + 0.5, 0);
  b.add(0, y + 0.5, 9);
  y += 1;
  for (const x of [-7, -6, -3, -2, -1, 0, 1, 2, 3, 6, 7]) b.add(x, y + 1.5, 0, 'edge');
  y += 3;
  across(y);
  along(y + 1);
  across(y + 2);
  // Beine und Füße
  for (const side of PAIR) {
    b.add(side * 5, 1.5, 15.2, 'edge').add(side * 4, 1.5, 15.2, 'edge');
    const angle = 82;
    const reach = 7.5 * cosDeg(angle) + 0.5 * sinDeg(angle);
    const rise = 7.5 * sinDeg(angle) + 0.5 * cosDeg(angle);
    const foot = 22.8 + 2 * reach;
    b.add(side * 4.5, rise, foot - reach, 'flat', 0, [-angle, 0]);
    b.add(side * 4.5, rise, foot + reach, 'flat', 0, [angle, 0]);
  }
  return b.done();
}

/** Offener Tempel auf einem Stufensockel, mit Vorplatz, Rampen und Pyramidendach. */
export function temple(): KaplaPlank[] {
  const b = new Yard();
  let y = 0;
  for (const size of [36, 33, 30, 27, 24, 21, 18, 15]) squareLayer(b, y++, size);
  for (const x of PAIR) {
    for (const z of PAIR) b.add(x * 6, y + 7.5, z * 7, 'upright').add(x * 7, y + 7.5, z * 4.9, 'upright', 90);
    b.add(x * 8.02, y + 0.5, 0, 'edge');
    // Rampen: Sie stehen auf der zweiten Stufe und lehnen an den vorderen Säulen.
    const angle = 57;
    const reach = 7.5 * cosDeg(angle) + 0.5 * sinDeg(angle);
    const rise = 7.5 * sinDeg(angle) + 0.5 * cosDeg(angle);
    b.add(x * 6, 2 + rise, 7.52 + reach, 'flat', 0, [angle, 0]);
    b.add(x * 6, 1.5, 25.6, 'edge');
  }
  b.add(0, y + 0.5, -8.02, 'edge', 90);
  for (const x of [-3.5, 0, 3.5]) b.add(x, 0.5, 25.6);
  y += 15;
  for (const z of PAIR) b.add(0, y + 0.5, z * 6, 'flat', 90);
  y += 1;
  for (const x of [-6, -3, 0, 3, 6]) b.add(x, y + 0.5, 0);
  y += 1;
  // Zwei auskragende Lagen tragen das weite Dach.
  [-6, -3, 0, 3, 6].forEach((z, i) => b.add(i % 2 ? -5 : 5, y + 0.5, z, 'flat', 90));
  y += 1;
  [-10.5, -7.5, -4.5, -1.5, 1.5, 4.5, 7.5, 10.5].forEach((x, i) => b.add(x, y + 0.5, i % 2 ? -5 : 5));
  y += 1;
  for (const size of [24, 21, 18, 15]) squareLayer(b, y++, size);
  for (const x of [-3, 0, 3]) b.add(x, y + 0.5, 0);
  for (const z of [-3, 0, 3]) b.add(0, y + 1.5, z, 'flat', 90);
  b.add(-1.5, y + 2.5, 0).add(1.5, y + 2.5, 0);
  for (const x of [-1, 0, 1]) b.add(x, y + 4.5, 0, 'edge');
  return b.done();
}

/** Dampflok auf Schienen: Kessel mit Schornstein, offenes Führerhaus, Kohle auf dem Dach. */
export function locomotive(): KaplaPlank[] {
  const b = new Yard();
  for (const z of [-4.5, 4.5]) for (const x of [-15, 0, 15]) b.add(x, 0.5, z, 'flat', 90);
  for (const x of [-13, 0, 13]) b.add(x, 1.5, 0, 'flat', 0, [0, 0], GREEN).add(x, 2.5, 0);
  const beams = (y: number) => {
    for (const z of [-6, 0, 6]) for (const x of PAIR) b.add(x * 7.5, y, z, 'flat', 90);
  };
  beams(3.5);
  for (const x of [-13.5, -1.5, 1.5, 13.5]) b.add(x, 4.5, 0);
  beams(5.5);
  for (let x = -13.5; x <= 13.5; x += 3) b.add(x, 6.5, 0);
  // Kessel
  for (let l = 0; l < 3; l++) for (const z of [-3, 0, 3]) b.add(7.5, 7.5 + l, z, 'flat', 90);
  for (let l = 3; l < 5; l++) for (const z of [-1.5, 1.5]) b.add(7.5, 7.5 + l, z, 'flat', 90);
  b.add(12, 19.5, 0, 'upright', 90, [0, 0], GREEN);
  // Führerhaus
  for (const x of [-13.4, -1.7]) for (const z of PAIR) b.add(x, 14.5, z * 5.4, 'upright').add(x, 14.5, z * 6.4, 'upright');
  for (const x of [-13.4, -1.7]) b.add(x, 22.5, 0);
  for (const z of [-6, -3, 0, 3, 6]) b.add(-7.5, 23.5, z, 'flat', 90);
  [4, 3, 2, 1].forEach((count, l) => {
    for (let i = 0; i < count; i++) b.add(-7.5, 24.5 + l, (i - (count - 1) / 2) * 3, 'flat', 90, [0, 0], YELLOW);
  });
  for (const x of [-23.1, 23.1]) b.add(x, 1.5, 0, 'edge', 0, [0, 0], GREEN);
  return b.done();
}
