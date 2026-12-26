import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  InstancedMesh,
  LinearSRGBColorSpace,
  MeshBasicMaterial,
  OrthographicCamera,
  SRGBColorSpace,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { boxCorners, cachedBox, dot, type Box } from '../geometry';
import type { KaplaPlank, Vec3 } from '../kaplaConstants';
import { PlankBatch, writeMatrix, type BatchStyle } from '../three/PlankBatch';
import { linePixelRatio, lineResolution } from '../three/plankMaterials';

export type PlanStyle = 'wood' | 'color' | 'print';

/** Blickrichtung als Winkel: theta um die Hochachse, phi ab der Senkrechten. */
export interface View {
  theta: number;
  phi: number;
}

const ISO_PHI = Math.acos(1 / Math.sqrt(3));
export const MAIN_VIEW: View = { theta: Math.PI / 4, phi: ISO_PHI };
const OTHER_VIEWS: View[] = [
  { theta: (5 * Math.PI) / 4, phi: ISO_PHI },
  { theta: (3 * Math.PI) / 4, phi: ISO_PHI },
  { theta: (7 * Math.PI) / 4, phi: ISO_PHI },
  { theta: Math.PI / 4, phi: 0.25 },
];
/** Ist von einem neuen Stein weniger als dieser Anteil zu sehen, braucht der Schritt eine zweite Ansicht. */
const MIN_VISIBLE = 0.15;
/** Strichstärke 1 in Millimetern auf dem Papier */
const LINE_MM = 0.11;
const JPEG_QUALITY = 0.92;
const ID_SIZE = 320;

const EARLIER = '#efebe4';
const EARLIER_PRINT = '#ffffff';
const FRESH_PRINT = '#c4c4c4';

export interface Picture {
  data: string;
  width: number;
  height: number;
  /** Lage eines Punktes im Bild, 0 bis 1 von links oben */
  locate: (point: Vec3) => [number, number];
}

interface Frame {
  right: Vec3;
  up: Vec3;
  back: Vec3;
  centre: Vec3;
  halfWidth: number;
  halfHeight: number;
}

function axesOf({ theta, phi }: View): Pick<Frame, 'right' | 'up' | 'back'> {
  const back = new Vector3().setFromSphericalCoords(1, phi, theta);
  const right = new Vector3(Math.cos(theta), 0, -Math.sin(theta));
  const up = new Vector3().crossVectors(back, right);
  return { right: right.toArray(), up: up.toArray(), back: back.toArray() };
}

/** Kleinster Bildausschnitt, der alle Boxen zeigt. */
function frameOf(boxes: readonly Box[], view: View, aspect: number, margin = 1.06): Frame {
  const axes = axesOf(view);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const box of boxes) {
    for (const corner of boxCorners(box)) {
      [axes.right, axes.up, axes.back].forEach((axis, i) => {
        const d = dot(corner, axis);
        lo[i] = Math.min(lo[i]!, d);
        hi[i] = Math.max(hi[i]!, d);
      });
    }
  }
  const mid = [0, 1, 2].map((i) => (lo[i]! + hi[i]!) / 2);
  const centre = [0, 1, 2].map((k) => axes.right[k]! * mid[0]! + axes.up[k]! * mid[1]! + axes.back[k]! * mid[2]!) as Vec3;
  let halfWidth = ((hi[0]! - lo[0]!) / 2) * margin;
  let halfHeight = ((hi[1]! - lo[1]!) / 2) * margin;
  if (halfWidth / halfHeight < aspect) halfWidth = halfHeight * aspect;
  else halfHeight = halfWidth / aspect;
  return { ...axes, centre, halfWidth, halfHeight };
}

/** Zeichnet Bauplan-Bilder in einen eigenen WebGL-Kontext, unabhängig von der Ansicht im Editor. */
export class StepRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly idTarget = new WebGLRenderTarget(ID_SIZE, ID_SIZE);
  private readonly camera = new OrthographicCamera();

  constructor(
    readonly style: PlanStyle,
    private readonly dotsPerMm = 10,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setClearColor('#ffffff', 1);
  }

  private aim(frame: Frame) {
    const { camera } = this;
    camera.left = -frame.halfWidth;
    camera.right = frame.halfWidth;
    camera.top = frame.halfHeight;
    camera.bottom = -frame.halfHeight;
    camera.near = 1;
    camera.far = 4000;
    camera.position.set(...frame.centre).addScaledVector(new Vector3(...frame.back), 2000);
    camera.up.set(...frame.up);
    camera.lookAt(...frame.centre);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** Frühere Steine blass mit dünnen Linien, neue kräftig mit dicken. Maße in mm auf dem Papier. */
  picture(
    earlier: readonly KaplaPlank[],
    fresh: readonly KaplaPlank[],
    width: number,
    height: number,
    options: { view?: View; focus?: readonly KaplaPlank[] } = {},
  ): Picture {
    const { view = MAIN_VIEW, focus = [...earlier, ...fresh] } = options;
    const px = Math.min(3000, Math.round(width * this.dotsPerMm));
    const py = Math.round((px * height) / width);
    const frame = frameOf(focus.map(cachedBox), view, width / height);
    this.aim(frame);

    const scene = new Scene();
    const wood = this.style === 'wood';
    if (wood) {
      const sun = new DirectionalLight('#fff6ea', 2.1);
      sun.position.set(0.35, 1, 0.75);
      scene.add(sun, new AmbientLight('#ffffff', 1.7));
    }
    const print = this.style === 'print';
    const faded: BatchStyle = { surface: 'flat', edges: { color: print ? '#8c8c8c' : '#a59c90', width: 1 } };
    const strong: BatchStyle = { surface: wood ? 'wood' : 'flat', edges: { color: '#000000', width: 2.4 } };
    const old = new PlankBatch(Math.max(1, earlier.length), faded);
    old.setPlanks(earlier.map((p) => ({ ...p, color: print ? EARLIER_PRINT : EARLIER })));
    const now = new PlankBatch(Math.max(1, fresh.length), strong);
    now.setPlanks(print ? fresh.map((p) => ({ ...p, color: FRESH_PRINT })) : fresh);
    scene.add(old, now);

    // Die Linienbreite teilen sich alle Materialien, auch die im Editor. Danach zurückstellen.
    const resolution = lineResolution.value;
    const ratio = linePixelRatio.value;
    try {
      lineResolution.value = new Vector2(px, py);
      linePixelRatio.value = (px / width) * LINE_MM;
      this.renderer.setRenderTarget(null);
      this.renderer.outputColorSpace = SRGBColorSpace;
      this.renderer.setSize(px, py, false);
      this.renderer.render(scene, this.camera);
    } finally {
      lineResolution.value = resolution;
      linePixelRatio.value = ratio;
      old.dispose();
      now.dispose();
    }
    const locate = (point: Vec3): [number, number] => {
      const d: Vec3 = [point[0] - frame.centre[0], point[1] - frame.centre[1], point[2] - frame.centre[2]];
      return [0.5 + dot(d, frame.right) / (2 * frame.halfWidth), 0.5 - dot(d, frame.up) / (2 * frame.halfHeight)];
    };
    return { data: this.renderer.domElement.toDataURL('image/jpeg', JPEG_QUALITY), width: px, height: py, locate };
  }

  /** Sichtbarer Anteil des am stärksten verdeckten neuen Steins, 0 bis 1. */
  private visibility(earlier: readonly KaplaPlank[], fresh: readonly KaplaPlank[], view: View): number {
    const all = [...fresh, ...earlier];
    const geometry = new BoxGeometry(3, 1, 15);
    const material = new MeshBasicMaterial({ toneMapped: false });
    const mesh = new InstancedMesh(geometry, material, all.length);
    mesh.frustumCulled = false;
    const color = new Color();
    all.forEach((p, i) => {
      writeMatrix(mesh.instanceMatrix.array as Float32Array, i, cachedBox(p), p.orientation);
      const id = i < fresh.length ? i + 1 : 0;
      mesh.setColorAt(i, color.setRGB((id & 255) / 255, (id >> 8) / 255, 0, LinearSRGBColorSpace));
    });
    const scene = new Scene();
    scene.background = new Color(0, 0, 0);
    scene.add(mesh);
    this.aim(frameOf(fresh.map(cachedBox), view, 1));
    const pixels = new Uint8Array(ID_SIZE * ID_SIZE * 4);
    const count = () => {
      this.renderer.setRenderTarget(this.idTarget);
      this.renderer.render(scene, this.camera);
      this.renderer.readRenderTargetPixels(this.idTarget, 0, 0, ID_SIZE, ID_SIZE, pixels);
      const seen = new Array<number>(fresh.length).fill(0);
      for (let i = 0; i < pixels.length; i += 4) {
        const id = pixels[i]! + pixels[i + 1]! * 256;
        if (id > 0 && id <= fresh.length) seen[id - 1]!++;
      }
      return seen;
    };
    const visible = count();
    // Vergleichswert ohne die früheren Steine. Neue Steine dürfen sich untereinander verdecken.
    mesh.count = fresh.length;
    const alone = count();
    this.renderer.setRenderTarget(null);
    mesh.dispose();
    geometry.dispose();
    material.dispose();
    const area = (p: KaplaPlank) => {
      const { back } = axesOf(view);
      const box = cachedBox(p);
      const [a, b, c] = box.h;
      return 4 * (Math.abs(dot(box.ax[0], back)) * b * c + Math.abs(dot(box.ax[1], back)) * a * c + Math.abs(dot(box.ax[2], back)) * a * b);
    };
    // Pixel je Fläche schätzen, damit auch ganz verdeckte Steine auffallen.
    const scale = Math.max(...alone.map((n, i) => n / area(fresh[i]!)), 1e-6);
    return Math.min(...visible.map((n, i) => n / (scale * area(fresh[i]!))));
  }

  /** Zweiter Blickwinkel, falls neue Steine in der Hauptansicht kaum zu sehen sind. */
  secondView(earlier: readonly KaplaPlank[], fresh: readonly KaplaPlank[]): View | null {
    const main = this.visibility(earlier, fresh, MAIN_VIEW);
    if (main >= MIN_VISIBLE) return null;
    const rated = OTHER_VIEWS.map((view) => ({ view, seen: this.visibility(earlier, fresh, view) }));
    const best = rated.reduce((a, b) => (b.seen > a.seen + 0.02 ? b : a));
    return best.seen > main + 0.05 ? best.view : null;
  }

  dispose() {
    this.idTarget.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
