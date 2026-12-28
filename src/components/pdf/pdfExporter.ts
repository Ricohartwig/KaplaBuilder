import { formatNumber, locale, t } from '@/lib/i18n';
import type { jsPDF } from 'jspdf';
import { boundsOf, cachedBox, footprint, type Vec2 } from '@/lib/geometry';
import { NATURAL_COLOR, ORIENTATIONS, PLANK_COLORS, boxesNeeded, formatCm, type KaplaPlank, type PlankOrientation } from '@/lib/kaplaConstants';
import { StepRenderer, type Picture, type PlanStyle, type View } from '@/lib/pdf/StepRenderer';
import { countParts, estimate, groundPlan, isTilted, planPictures, slopeOf, type PlanStep } from '@/lib/pdf/plan';
import { explode } from '@/store/stageActions';

export type PlanLayout = 'kids' | 'two' | 'four';

export interface PlanOptions {
  title: string;
  author: string;
  description: string;
  style: PlanStyle;
  layout: PlanLayout;
  /** Erste Lage in Originalgröße */
  template: boolean;
  /** Schritte, bei denen jemand festhalten muss */
  hold: ReadonlySet<number>;
}

const PAGE = { w: 210, h: 297 };
const MARGIN = 12;
const INNER = PAGE.w - 2 * MARGIN;
const FOOTER = 12;
const INK = '#2d2218';
const MUTED = '#6f5d4b';
const ACCENT = '#b0541c';
const LINE = '#d9cdbd';
const WARN = '#c2271c';
const PT = 25.4 / 72;
/** Nutzbare Fläche und Überlappung eines Legebogen-Blatts in mm */
const SHEET = { x: 12, y: 30, w: 186, h: 240, overlap: 12 };

const colorName = (color: string) => t(PLANK_COLORS.find((c) => c.value === color)?.label ?? 'Eigene Farbe');

/** Die eingebauten PDF-Schriften kennen nur westeuropäische Zeichen. */
const printable = (text: string) => text.replace(/[^\x20-\x7e\xa0-\xff–—„“”‚‘’…€•]/g, '').trim();

class Sheetwriter {
  constructor(
    readonly doc: jsPDF,
    readonly renderer: StepRenderer,
    readonly options: PlanOptions,
  ) {}

  text(text: string, x: number, y: number, size: number, o: { color?: string; bold?: boolean; align?: 'left' | 'center' | 'right'; width?: number } = {}) {
    this.doc.setFont('helvetica', o.bold ? 'bold' : 'normal').setFontSize(size).setTextColor(o.color ?? INK);
    this.doc.text(o.width ? (this.doc.splitTextToSize(text, o.width) as string[]) : text, x, y, { align: o.align ?? 'left' });
  }

  textWidth(text: string, size: number, bold = false) {
    return this.doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).getTextWidth(text);
  }

  image(picture: Picture, x: number, y: number, w: number, h: number) {
    this.doc.addImage(picture.data, 'JPEG', x, y, w, h, undefined, 'NONE');
  }

  polygon(points: readonly Vec2[], style: 'S' | 'F' | 'FD') {
    const [first, ...rest] = points;
    if (!first) return;
    const steps = rest.map((p, i): Vec2 => [p[0] - points[i]![0], p[1] - points[i]![1]]);
    this.doc.lines(steps, first[0], first[1], [1, 1], style, true);
  }

  private icons = new Map<string, Picture>();
  /** Kleines Bild eines einzelnen Steins */
  icon(orientation: PlankOrientation, color: string, x: number, y: number, size: number) {
    const key = orientation + color;
    let picture = this.icons.get(key);
    if (!picture) {
      const plank: KaplaPlank = { id: 'symbol', position: [0, 0, 0], rotationY: orientation === 'upright' ? 0 : 90, tilt: [0, 0], orientation, color, step: 1, layer: 1 };
      picture = this.renderer.picture([], [plank], 30, 30);
      this.icons.set(key, picture);
    }
    // Gleiche Bilder legt jsPDF über den Alias nur einmal ab.
    this.doc.addImage(picture.data, 'JPEG', x, y, size, size, key, 'NONE');
  }

  /** Abzählbare Steinsymbole, ab `limit` Stück als „12 ×“. Liefert die Höhe. */
  parts(planks: readonly KaplaPlank[], x: number, y: number, width: number, size: number, limit: number): number {
    let cx = x;
    let cy = y;
    for (const { orientation, color, count } of countParts(planks)) {
      const single = count <= limit;
      const label = `${count} ×`;
      const labelWidth = single ? 0 : this.textWidth(label, size * 1.5, true) + 1;
      const need = labelWidth + (single ? count : 1) * size * 0.86 + 2;
      if (cx > x && cx + need > x + width) {
        cx = x;
        cy += size;
      }
      if (!single) this.text(label, cx, cy + size * 0.68, size * 1.5, { bold: true });
      cx += labelWidth;
      for (let i = 0; i < (single ? count : 1); i++) {
        this.icon(orientation, color, cx, cy, size);
        cx += size * 0.86;
      }
      cx += 2;
    }
    return cy + size - y;
  }

  /** Draufsicht als Vektorgrafik: neue Steine farbig, darunterliegende grau, Raster = Steindicke × 5. */
  topView(step: PlanStep, x: number, y: number, w: number, h: number) {
    const { doc } = this;
    // Bei Wiederholungen reicht die erste Lage, sonst liegen alle übereinander.
    const fresh = step.repeat ? step.fresh.filter((p) => p.step === step.from) : step.fresh;
    const boxes = fresh.map(cachedBox);
    const bounds = boundsOf(boxes)!;
    // Einzelne Steine nicht bildfüllend zeichnen, sonst fehlt der Bezug zur Umgebung.
    for (const axis of [0, 2] as const) {
      const spare = Math.max(0, 26 - (bounds.max[axis] - bounds.min[axis])) / 2;
      bounds.min[axis] -= spare;
      bounds.max[axis] += spare;
    }
    const bottoms = new Set(boxes.map((b) => Math.round(b.min[1] * 100)));
    const below = step.earlier.filter((p) => bottoms.has(Math.round(cachedBox(p).max[1] * 100)));
    const pad = 2;
    const scale = Math.min((w - 4) / (bounds.max[0] - bounds.min[0] + 2 * pad), (h - 4) / (bounds.max[2] - bounds.min[2] + 2 * pad));
    const cx = (bounds.min[0] + bounds.max[0]) / 2;
    const cz = (bounds.min[2] + bounds.max[2]) / 2;
    const map = ([px, pz]: Vec2): Vec2 => [x + w / 2 + (px - cx) * scale, y + h / 2 + (pz - cz) * scale];

    doc.saveGraphicsState();
    doc.rect(x, y, w, h, null).clip().discardPath();
    doc.setDrawColor('#e4dccf').setLineWidth(0.1);
    const reachX = w / 2 / scale;
    const reachZ = h / 2 / scale;
    for (let gx = Math.ceil((cx - reachX) / 5) * 5; gx <= cx + reachX; gx += 5) doc.line(map([gx, 0])[0], y, map([gx, 0])[0], y + h);
    for (let gz = Math.ceil((cz - reachZ) / 5) * 5; gz <= cz + reachZ; gz += 5) doc.line(x, map([0, gz])[1], x + w, map([0, gz])[1]);
    doc.setDrawColor('#b9b0a4').setFillColor('#eeeae4').setLineWidth(0.12);
    for (const p of below) this.polygon(footprint(cachedBox(p)).map(map), 'FD');
    doc.setDrawColor('#000000').setLineWidth(0.3);
    for (const p of fresh) {
      doc.setFillColor(this.options.style === 'print' ? '#c4c4c4' : p.color);
      this.polygon(footprint(cachedBox(p)).map(map), 'FD');
    }
    // Drehwinkel stehen direkt am Stein, wenn er nicht gerade liegt und Platz ist.
    for (const p of fresh) {
      const angle = Math.round((p.rotationY % 90) * 10) / 10;
      if (angle === 0 || fresh.length > 6 || scale < 0.9) continue;
      const [tx, ty] = map([p.position[0], p.position[2]]);
      this.text(`${formatNumber(p.rotationY % 180)}°`, tx, ty + 1, 6.5, { align: 'center', bold: true });
    }
    doc.restoreGraphicsState();
    doc.setDrawColor(LINE).setLineWidth(0.2).rect(x, y, w, h);
  }

  /** Seitenansicht für schräge Steine mit Winkel zum Boden */
  sideView(step: PlanStep, x: number, y: number, w: number, h: number) {
    const tilted = step.fresh.filter(isTilted);
    const box = cachedBox(tilted[0]!);
    const long = box.ax[tilted[0]!.orientation === 'upright' ? 1 : 2];
    const flat = Math.hypot(long[0], long[2]);
    // Blick quer zur Neigung, damit der Winkel unverzerrt erscheint.
    const theta = flat < 0.01 ? Math.PI / 4 : Math.atan2(long[2], -long[0]);
    const view: View = { theta, phi: Math.PI / 2 };
    const caption = 6;
    this.image(this.renderer.picture(step.earlier, step.fresh, w, h - caption, { view, focus: this.nearby(step) }), x, y, w, h - caption);
    const angles = [...new Set(tilted.map(slopeOf))].sort((a, b) => a - b);
    this.text(t('{winkel} zum Boden', { winkel: angles.map((a) => `${a}°`).join(', ') }), x + w / 2, y + h - 2, 8, { align: 'center', bold: true, color: ACCENT });
    this.doc.setDrawColor(LINE).setLineWidth(0.2).rect(x, y, w, h);
  }

  step(step: PlanStep, x: number, y: number, w: number, h: number) {
    const kids = this.options.layout === 'kids';
    const wide = w > 120 && !kids;
    const big = kids ? 40 : 22;
    const label = step.from === step.to ? `${step.from}` : `${step.from}–${step.to}`;
    const height = boundsOf(step.fresh.map(cachedBox))!.max[1];
    this.text(label, x, y + big * PT * 0.8, big, { bold: true, color: ACCENT });
    const start = x + this.textWidth(label, big, true) + 4;
    if (!kids && !step.repeat) this.text(t('{n} cm hoch', { n: formatCm(height) }), x + w, y + 5, 8, { align: 'right', color: MUTED });

    let top = y + (kids ? 15 : 9);
    if (step.repeat) {
      const { times, turn } = step.repeat;
      const degrees = formatNumber(Math.abs(turn), 2);
      const how = turn === 0 ? t('genauso') : t(turn > 0 ? 'jedes Mal {n}° weiter' : 'jedes Mal {n}° zurück', { n: degrees });
      this.text(t('{n}× wiederholen, {wie}', { n: times, wie: how }), start, y + (kids ? 9 : 5), kids ? 18 : 10, { bold: true });
    }
    const wobbly = [...this.options.hold].some((s) => s >= step.from && s <= step.to);
    if (wobbly) {
      const at = step.repeat ? y + (kids ? 16 : 10) : y + (kids ? 9 : 5);
      this.text(t('Gut festhalten!'), start, at, kids ? 18 : 10, { bold: true, color: WARN });
      if (step.repeat) top += kids ? 6 : 4;
    }
    top += this.parts(step.fresh, x, top, w, kids ? 13 : 8, kids ? 12 : 6) + 2;

    const second = step.repeat ? null : this.renderer.secondView(step.earlier, step.fresh);
    const tilted = step.fresh.some(isTilted);
    const extras: ((x: number, y: number, w: number, h: number) => void)[] = [(...r) => this.topView(step, ...r)];
    if (tilted) extras.push((...r) => this.sideView(step, ...r));
    if (second) {
      extras.push((ex, ey, ew, eh) => {
        this.image(this.renderer.picture(step.earlier, step.fresh, ew, eh, { view: second, focus: this.nearby(step) }), ex, ey, ew, eh);
        this.text(kids ? t('Von hinten') : t('Andere Seite'), ex + 1.5, ey + 4, 7, { color: MUTED });
        this.doc.setDrawColor(LINE).setLineWidth(0.2).rect(ex, ey, ew, eh);
      });
    }
    const shown = extras.slice(0, 3);
    const rest = y + h - top;
    if (wide) {
      const side = 54;
      const main = w - side - 4;
      this.image(this.renderer.picture(step.earlier, step.fresh, main, rest, { focus: this.window(step) }), x, top, main, rest);
      const each = Math.min(side, (rest - 3 * (shown.length - 1)) / shown.length);
      shown.forEach((draw, i) => draw(x + main + 4, top + i * (each + 3), side, each));
    } else {
      const strip = kids ? 62 : 34;
      const main = rest - strip - 3;
      this.image(this.renderer.picture(step.earlier, step.fresh, w, main, { focus: this.window(step) }), x, top, w, main);
      const each = Math.min(kids ? 90 : w, (w - 3 * (shown.length - 1)) / shown.length);
      const offset = (w - each * shown.length - 3 * (shown.length - 1)) / 2;
      shown.forEach((draw, i) => draw(x + offset + i * (each + 3), top + main + 3, each, strip));
    }
  }

  /** Neue Steine und was direkt um sie herum steht, für die kleinen Nebenbilder */
  private nearby(step: PlanStep): KaplaPlank[] {
    const { min, max } = boundsOf(step.fresh.map(cachedBox))!;
    const around = step.earlier.filter((p) => {
      const b = cachedBox(p);
      const near = ([0, 2] as const).every((k) => b.max[k] < max[k] + 8 && b.min[k] > min[k] - 8);
      return near && b.max[1] > min[1] - 6;
    });
    return [...step.fresh, ...around];
  }

  /** Bei hohen Bauwerken nur der obere Teil, damit neue Steine groß genug bleiben. */
  private window(step: PlanStep): KaplaPlank[] {
    const all = [...step.earlier, ...step.fresh];
    const bounds = boundsOf(all.map(cachedBox))!;
    const lowest = Math.min(...step.fresh.map((p) => cachedBox(p).min[1]));
    const spanX = Math.max(bounds.max[0] - bounds.min[0], bounds.max[2] - bounds.min[2]);
    const cut = Math.min(lowest, bounds.max[1] - Math.max(26, spanX * 0.9));
    return cut <= 0 ? all : all.filter((p) => cachedBox(p).max[1] > cut);
  }

  cover(planks: readonly KaplaPlank[], pictures: number) {
    const { doc, options } = this;
    const title = printable(options.title) || t('Mein Bauwerk');
    let size = 34;
    while (size > 16 && this.textWidth(title, size, true) > INNER) size -= 1;
    this.text(title, MARGIN, 30, size, { bold: true });
    const byline = [printable(options.author) && t('Entworfen von {name}', { name: printable(options.author) }), new Date().toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })];
    this.text(byline.filter(Boolean).join(' · '), MARGIN, 38, 11, { color: MUTED });
    const about = printable(options.description);
    if (about) this.text((doc.setFontSize(11).splitTextToSize(about, INNER) as string[]).slice(0, 3).join('\n'), MARGIN, 46, 11);
    const top = about ? 60 : 44;
    this.image(this.renderer.picture([], planks, INNER, 205 - top), MARGIN, top, INNER, 205 - top);

    const { min, max } = boundsOf(planks.map(cachedBox))!;
    const { minutes, level } = estimate(planks);
    const facts: [string, string][] = [
      [t('Steine'), formatNumber(planks.length)],
      [t('Passt in'), boxesNeeded(planks.length).map((b) => t('{n} × {groesse}er Box', { n: b.count, groesse: b.size })).join(' + ')],
      [t('Breite × Tiefe × Höhe'), `${formatCm(max[0] - min[0])} × ${formatCm(max[2] - min[2])} × ${formatCm(max[1])} cm`],
      [t('Bauzeit'), minutes < 60 ? t('etwa {n} Minuten', { n: minutes }) : t('etwa {n} Stunden', { n: formatNumber(Math.round(minutes / 30) / 2) })],
      [t('Schwierigkeit'), t(level)],
      [t('Bilder'), `${pictures}`],
    ];
    doc.setDrawColor(LINE).setLineWidth(0.3).line(MARGIN, 212, PAGE.w - MARGIN, 212);
    facts.forEach(([name, value], i) => {
      const x = MARGIN + (i % 3) * (INNER / 3);
      const y = 220 + Math.floor(i / 3) * 14;
      this.text(name, x, y, 8, { color: MUTED });
      this.text(value, x, y + 5.5, 11, { bold: true });
    });
    const colors = new Map<string, number>();
    for (const p of planks) colors.set(p.color, (colors.get(p.color) ?? 0) + 1);
    let x = MARGIN;
    let y = 256;
    for (const [color, count] of [...colors].sort((a, b) => b[1] - a[1])) {
      const label = `${count}× ${color === NATURAL_COLOR ? t('Natur') : colorName(color)}`;
      const width = this.textWidth(label, 10) + 14;
      if (x + width > PAGE.w - MARGIN) {
        x = MARGIN;
        y += 8;
      }
      doc.setFillColor(color).setDrawColor('#000000').setLineWidth(0.15).rect(x, y - 3.6, 5, 5, 'FD');
      this.text(label, x + 7, y, 10);
      x += width;
    }
  }

  overview(planks: readonly KaplaPlank[]) {
    this.text(t('Alle Ebenen'), MARGIN, 24, 20, { bold: true });
    const exploded = explode(planks, 0.5, 0);
    const area = { x: MARGIN + 14, y: 30, w: INNER - 14, h: 160 };
    const picture = this.renderer.picture([], exploded, area.w, area.h);
    this.image(picture, area.x, area.y, area.w, area.h);

    // Nummern am linken Rand, mit Linie zur Ebene. Zu dichte Nummern entfallen.
    const layers = new Map<number, KaplaPlank[]>();
    for (const p of exploded) {
      const list = layers.get(p.layer);
      if (list) list.push(p);
      else layers.set(p.layer, [p]);
    }
    let last = Infinity;
    for (const [layer, list] of [...layers].sort((a, b) => a[0] - b[0])) {
      const spots = list.map((p) => picture.locate(p.position));
      const left = spots.reduce((a, b) => (b[0] < a[0] ? b : a));
      const y = area.y + left[1] * area.h;
      if (y > last - 4.5) continue;
      last = y;
      this.doc.setDrawColor('#b9a88f').setLineWidth(0.15).line(MARGIN + 8, y, area.x + left[0] * area.w, y);
      this.text(`${layer}`, MARGIN + 6, y + 1.2, 9, { bold: true, align: 'right', color: ACCENT });
    }

    this.text(t('So liegen die Steine'), MARGIN, 204, 14, { bold: true });
    const sizes: Record<PlankOrientation, string> = { flat: formatNumber(0.78, 2), edge: formatNumber(2.34, 2), upright: formatNumber(11.7) };
    ORIENTATIONS.forEach((o, i) => {
      const x = MARGIN + (i * INNER) / 3;
      const count = planks.filter((p) => p.orientation === o.id).length;
      this.icon(o.id, NATURAL_COLOR, x, 208, 34);
      this.text(t(o.label), x + 36, 220, 12, { bold: true });
      this.text(t('{n} cm hoch', { n: sizes[o.id] }), x + 36, 226, 9, { color: MUTED });
      this.text(`${count}×`, x + 36, 234, 14, { bold: true, color: ACCENT });
    });
    const tilted = planks.filter(isTilted).length;
    const leaning = tilted === 0 ? '' : ` ${tilted === 1 ? t('Ein Stein steht schräg, der Winkel steht beim Schritt.') : t('{n} Steine stehen schräg, der Winkel steht beim Schritt.', { n: tilted })}`;
    this.text(t('Jeder Stein misst 11,7 × 2,34 × 0,78 cm.') + leaning, MARGIN, 252, 10, { color: MUTED });
    this.text(t('In den Bildern sind neue Steine kräftig gezeichnet, schon gebaute blass.'), MARGIN, 258, 10, { color: MUTED });
  }

  /** Erste Lage in Originalgröße. Blätter überlappen sich, Passkreuze liegen aufeinander. */
  template(planks: readonly KaplaPlank[]) {
    const plan = groundPlan(planks, SHEET.w, SHEET.h, SHEET.overlap);
    if (!plan) return;
    const { doc } = this;
    const name = (column: number, row: number) => `${String.fromCharCode(65 + row)}${column + 1}`;
    for (const sheet of plan.sheets) {
      doc.addPage();
      this.text(t('Legebogen {name}', { name: name(sheet.column, sheet.row) }), MARGIN, 14, 15, { bold: true });
      this.text(t('Mit 100 % drucken, nicht „an Seite anpassen“. Die Linie rechts muss genau 10 cm lang sein.'), MARGIN, 19.5, 8, { color: MUTED });
      this.text(plan.sheets.length > 1 ? t('Blätter so übereinanderlegen, dass die Kreuze aufeinandertreffen. Dann die Steine daraufstellen.') : t('Die Steine der ersten Lage direkt auf die Umrisse stellen.'), MARGIN, 24, 8, { color: MUTED });
      doc.setDrawColor('#000000').setLineWidth(0.3).line(98, 11, 198, 11).line(98, 9, 98, 13).line(198, 9, 198, 13);
      this.text('10 cm', 148, 9.5, 8, { align: 'center' });

      const map = ([x, z]: Vec2): Vec2 => [SHEET.x + x - sheet.x, SHEET.y + z - sheet.z];
      doc.saveGraphicsState();
      doc.rect(SHEET.x, SHEET.y, SHEET.w, SHEET.h, null).clip().discardPath();
      doc.setDrawColor('#000000').setLineWidth(0.35);
      for (const { points, color } of plan.outlines) {
        // Blasse Füllung spart Tinte und zeigt trotzdem die Farbe.
        const tint = this.options.style === 'print' ? '#f1f1f1' : blend(color, 0.72);
        doc.setFillColor(tint);
        this.polygon(points.map(map), 'FD');
      }
      doc.restoreGraphicsState();
      doc.setDrawColor('#c9bfb2').setLineWidth(0.1).setLineDashPattern([2, 2], 0).rect(SHEET.x, SHEET.y, SHEET.w, SHEET.h).setLineDashPattern([], 0);

      if (plan.sheets.length === 1) continue;
      doc.setDrawColor(ACCENT).setLineWidth(0.25);
      const half = SHEET.overlap / 2;
      for (const [ex, dx] of [[half, sheet.column > 0], [SHEET.w - half, sheet.column < plan.columns - 1]] as const) {
        for (const ez of [half, SHEET.h - half]) if (dx) this.cross(SHEET.x + ex, SHEET.y + ez);
      }
      for (const [ez, dz] of [[half, sheet.row > 0], [SHEET.h - half, sheet.row < plan.rows - 1]] as const) {
        for (const ex of [half, SHEET.w - half]) if (dz) this.cross(SHEET.x + ex, SHEET.y + ez);
      }
      // Lageplan: welches Blatt liegt wo?
      const cell = Math.min(7, 40 / plan.columns, 11 / plan.rows);
      for (const s of plan.sheets) {
        const cx = 198 - (plan.columns - s.column) * cell;
        const cy = 15.5 + s.row * cell;
        doc.setFillColor(s === sheet ? ACCENT : '#ffffff').setDrawColor(MUTED).setLineWidth(0.15).rect(cx, cy, cell, cell, 'FD');
        if (cell > 4) this.text(name(s.column, s.row), cx + cell / 2, cy + cell / 2 + 1, 6, { align: 'center', color: s === sheet ? '#ffffff' : INK });
      }
    }
  }

  private cross(x: number, y: number) {
    this.doc.line(x - 3, y, x + 3, y).line(x, y - 3, x, y + 3).circle(x, y, 1.5, 'S');
  }

  footers() {
    const pages = this.doc.getNumberOfPages();
    const title = printable(this.options.title) || t('Mein Bauwerk');
    for (let i = 1; i <= pages; i++) {
      this.doc.setPage(i);
      this.text(title, MARGIN, PAGE.h - 8, 8, { color: MUTED });
      this.text(t('Seite {n} von {alle}', { n: i, alle: pages }), PAGE.w - MARGIN, PAGE.h - 8, 8, { color: MUTED, align: 'right' });
    }
  }
}

/** Passt die erste Lage in Originalgröße auf eine druckbare Zahl von Blättern? */
export const templateFits = (planks: readonly KaplaPlank[]): boolean =>
  planks.every((p) => cachedBox(p).min[1] >= 0.02) || groundPlan(planks, SHEET.w, SHEET.h, SHEET.overlap) !== null;

function blend(color: string, white: number): string {
  const n = parseInt(color.slice(1), 16);
  const mix = (shift: number) => Math.round(((n >> shift) & 255) * (1 - white) + 255 * white);
  return `#${[16, 8, 0].map((s) => mix(s).toString(16).padStart(2, '0')).join('')}`;
}

const GRID: Record<PlanLayout, { columns: number; rows: number }> = {
  kids: { columns: 1, rows: 1 },
  two: { columns: 1, rows: 2 },
  four: { columns: 2, rows: 2 },
};

/** Erstellt den Bauplan. `onProgress` liefert false, um abzubrechen, dann ist das Ergebnis null. */
export async function createPlan(
  planks: readonly KaplaPlank[],
  options: PlanOptions,
  onProgress: (done: number, total: number) => boolean,
): Promise<Blob | null> {
  const { jsPDF: PDF } = await import('jspdf');
  const doc = new PDF({ unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({ title: options.title, author: options.author, creator: 'KaplaStudio 3D' });
  doc.setLineJoin('round');
  const renderer = new StepRenderer(options.style);
  try {
    const writer = new Sheetwriter(doc, renderer, options);
    const pictures = planPictures(planks);
    const pause = () => new Promise((resolve) => setTimeout(resolve));
    if (!onProgress(0, pictures.length)) return null;
    await pause();
    writer.cover(planks, pictures.length);
    doc.addPage();
    writer.overview(planks);
    if (options.template) writer.template(planks);

    const { columns, rows } = GRID[options.layout];
    const gap = 8;
    const w = (INNER - gap * (columns - 1)) / columns;
    const h = (PAGE.h - MARGIN - FOOTER - 4 - gap * (rows - 1)) / rows;
    for (const [i, picture] of pictures.entries()) {
      if (!onProgress(i, pictures.length)) return null;
      await pause();
      const slot = i % (columns * rows);
      if (slot === 0) doc.addPage();
      const x = MARGIN + (slot % columns) * (w + gap);
      const y = MARGIN + Math.floor(slot / columns) * (h + gap);
      writer.step(picture, x, y, w, h);
      doc.setDrawColor(LINE).setLineWidth(0.2);
      if (columns === 2 && slot % 2 === 1) doc.line(x - gap / 2, y, x - gap / 2, y + h);
      if (rows === 2 && slot >= columns) doc.line(x, y - gap / 2, x + w, y - gap / 2);
    }
    writer.footers();
    return doc.output('blob');
  } finally {
    renderer.dispose();
  }
}

