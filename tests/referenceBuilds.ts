import { cosDeg, sinDeg } from '@/lib/geometry';
import { NATURAL_COLOR, type KaplaPlank, type PlankOrientation, type Tilt, type Vec3 } from '@/lib/kaplaConstants';
import { withLayers } from '@/lib/layers';

/** Vereinfachte Fassungen der vier Referenzbauwerke und bewusst instabile Gegenbeispiele. */
class Build {
  planks: KaplaPlank[] = [];

  add(x: number, y: number, z: number, orientation: PlankOrientation = 'flat', rotationY = 0, tilt: Tilt = [0, 0]) {
    const position: Vec3 = [x, y, z];
    this.planks.push({
      id: `s${this.planks.length}`,
      position,
      rotationY,
      tilt,
      orientation,
      color: NATURAL_COLOR,
      step: 1,
      layer: 1,
    });
    return this;
  }

  done() {
    return withLayers(this.planks);
  }
}

/** Ein Stein pro Lage, jede Lage um wenige Grad weitergedreht. */
export function twistColumn(layers = 36, degrees = 6): KaplaPlank[] {
  const b = new Build();
  for (let i = 0; i < layers; i++) b.add(0, i + 0.5, 0, 'flat', i * degrees);
  return b.done();
}

/** Zwei Steine pro Lage, abwechselnd längs und quer. */
export function crossTower(layers: number, orientation: 'flat' | 'edge' = 'flat', x = 0, y = 0, into = new Build()): KaplaPlank[] {
  const h = orientation === 'flat' ? 1 : 3;
  const d = orientation === 'flat' ? 6 : 7;
  for (let l = 0; l < layers; l++) {
    for (const s of [-d, d]) {
      if (l % 2) into.add(x, y + (l + 0.5) * h, s, orientation, 90);
      else into.add(x + s, y + (l + 0.5) * h, 0, orientation);
    }
  }
  return into.done();
}

function ring(b: Build, cx: number, y: number, radius: number, count: number, offset: number, orientation: PlankOrientation, radial = false) {
  for (let i = 0; i < count; i++) {
    const a = offset + (i * 360) / count;
    b.add(cx + radius * sinDeg(a), y, radius * cosDeg(a), orientation, radial ? a : a + 90);
  }
}

/** Zwei achteckige Türme mit auskragender Plattform, dazwischen Mauer, Tor, Zinnen und Rampe. */
export function castle(towerLayers = 6): KaplaPlank[] {
  const b = new Build();
  for (const cx of [-50, 50]) {
    for (let l = 0; l < towerLayers; l++) ring(b, cx, l + 0.5, 19.7, 8, (l % 2) * 22.5, 'flat');
    const top = towerLayers;
    ring(b, cx, top + 0.5, 19.7, 16, 0, 'flat', true);
    ring(b, cx, top + 2.5, 21, 8, 0, 'edge');
    ring(b, cx, top + 5.5, 21, 8, 22.5, 'edge');
    ring(b, cx, top + 7.5, 21, 8, 11.25, 'flat', true);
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
  for (let x = -18; x <= 18; x += 6) b.add(x, 9.5, 0, 'edge');

  // Rampe: liegt mit der Unterseite auf der Schwelle und mit der Vorderkante auf dem Boden.
  b.add(0, 0.5, 10, 'flat', 90);
  const angle = (Math.asin(1 / 12) * 180) / Math.PI;
  const s = sinDeg(angle);
  const c = cosDeg(angle);
  b.add(0, 7.5 * s + 0.5 * c, 11.5 + 12 * c - 7.5 * c + 0.5 * s, 'flat', 0, [angle, 0]);
  return b.done();
}

/** Zwei gegeneinander gelehnte Steine. `angle` ist die Neigung gegen den Boden. */
export function roof(angle: number, cx = 0, y = 0, z = 0, into = new Build()): KaplaPlank[] {
  const s = sinDeg(angle);
  const c = cosDeg(angle);
  const reach = 7.5 * c + 0.5 * s;
  const height = y + 7.5 * s + 0.5 * c;
  into.add(cx - reach, height, z, 'flat', 90, [-angle, 0]);
  into.add(cx + reach, height, z, 'flat', 90, [angle, 0]);
  return into.done();
}

/** Zwei Türme, auskragende Träger mit Gegengewicht, Fahrbahn und schräg angelehnte Dächer. */
export function towerBridge(): KaplaPlank[] {
  const b = new Build();
  const floor = (cx: number, y: number) => {
    for (const s of [-6, -3, 0, 3, 6]) b.add(cx + s, y + 0.5, 0);
  };
  for (const side of [-1, 1]) {
    const cx = side * 18;
    crossTower(2, 'edge', cx, 0, b);
    floor(cx, 6);
    for (const z of [-6, 0, 6]) b.add(cx - side * 5, 7.5, z, 'flat', 90);
    for (const z of [-3, 3]) b.add(cx + side * 5, 7.5, z, 'flat', 90);
    floor(cx, 8);
    crossTower(4, 'edge', cx, 9, b);
    floor(cx, 21);
    for (const z of [-3, 0, 3]) roof(70, cx, 22, z, b);
  }
  for (const z of [-6, 0, 6]) b.add(0, 8.5, z, 'flat', 90);
  for (const x of [-6, -3, 0, 3, 6]) b.add(x, 9.5, 0);
  return b.done();
}

/** Rumpf mit kleinen Winkeln, Deck und zwei Masten aus stehenden Steinen mit quer eingelegten Rahen. */
export function ship(): KaplaPlank[] {
  const b = new Build();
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
  hull(4);
  for (let i = -6; i <= 6; i++) b.add(0, y + 0.5, i * 3.05, 'flat', 90);
  const deck = ++y;
  hull(3);
  const mast = (z: number, parts: number) => {
    let top = deck;
    for (let i = 0; i < parts; i++) {
      if (i === 0) b.add(0, top + 7.5, z - 0.5, 'upright').add(0, top + 7.5, z + 0.5, 'upright');
      else b.add(0, top + 7.5, z, 'upright');
      top += 15;
      if (i < parts - 1) b.add(0, top + 0.5, z, 'flat', 90);
      top += 1;
    }
  };
  mast(-9.15, 2);
  mast(9.15, 3);
  return b.done();
}

/** Treppe aus längs versetzten Steinen. Kippt, sobald der Schwerpunkt der oberen über die Kante wandert. */
export function stairs(count: number, offset: number): KaplaPlank[] {
  const b = new Build();
  for (let i = 0; i < count; i++) b.add(0, i + 0.5, i * offset);
  return b.done();
}

/** Ein Stein auf einem Sockel. Der Schwerpunkt liegt `past` Einheiten hinter der Kante. */
export function overhang(past: number, height = 1): KaplaPlank[] {
  const b = new Build();
  for (let i = 0; i < height; i++) b.add(0, i + 0.5, 0);
  return b.add(0, height + 0.5, 7.5 + past).done();
}

/** Stehender Stein mit aufgelegtem Querbalken, dessen Mitte um `offset` neben der Säule liegt. */
export function mastWithBeam(offset: number): KaplaPlank[] {
  return new Build().add(0, 7.5, 0, 'upright').add(offset, 15.5, 0, 'flat', 90).done();
}

export function bridge(withSecondPillar: boolean): KaplaPlank[] {
  const b = new Build().add(-6, 7.5, 0, 'upright', 90);
  if (withSecondPillar) b.add(6, 7.5, 0, 'upright', 90);
  return b.add(0, 15.5, 0, 'flat', 90).done();
}

/** Turmbrücke ohne Gegengewicht: Der Träger ragt frei über die Plattform hinaus. */
export function cantileverWithoutWeight(): KaplaPlank[] {
  const b = new Build();
  crossTower(4, 'flat', 0, 0, b);
  b.add(5, 4.5, 0, 'flat', 90).add(12, 5.5, 0, 'flat', 90).add(14, 6.5, 0, 'flat', 90);
  return b.done();
}

export function tiltedPost(degrees: number): KaplaPlank[] {
  const y = 7.5 * cosDeg(degrees) + 0.5 * sinDeg(degrees);
  return new Build().add(0, y, 0, 'upright', 0, [degrees, 0]).done();
}

export function floating(): KaplaPlank[] {
  return new Build().add(0, 0.5, 0).add(0, 4.5, 0).done();
}
