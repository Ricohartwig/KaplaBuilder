import { Vector2, type Camera, type Object3D, type OrthographicCamera, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { HELPER_LAYER } from './three/GhostVisual';
import { PlankBatch } from './three/PlankBatch';
import { linePixelRatio, lineResolution } from './three/plankMaterials';

export type ImageBackground = 'scene' | 'white' | 'transparent';

/** Größe der Teilbilder. Jede Grafikkarte kann mindestens so viel auf einmal zeichnen. */
const TILE = 2048;

/** Die laufende 3D-Szene, damit der Dialog ein Bild davon machen kann. */
export const liveScene: { current: { gl: WebGLRenderer; scene: Scene; camera: Camera; refresh: () => void } | null } = { current: null };

/** Seitenlängen in Pixeln für die gewünschte lange Seite, im Seitenverhältnis der Ansicht. */
export function imageSize(viewWidth: number, viewHeight: number, longSide: number): [number, number] {
  const scale = longSide / Math.max(viewWidth, viewHeight);
  return [Math.max(1, Math.round(viewWidth * scale)), Math.max(1, Math.round(viewHeight * scale))];
}

/** Aufteilung in Kacheln, die zusammen genau das Bild ergeben. */
export function tilesOf(width: number, height: number, tile = TILE): { x: number; y: number; w: number; h: number }[] {
  const tiles = [];
  for (let y = 0; y < height; y += tile) {
    for (let x = 0; x < width; x += tile) tiles.push({ x, y, w: Math.min(tile, width - x), h: Math.min(tile, height - y) });
  }
  return tiles;
}

function hideSurroundings(scene: Scene): () => void {
  const hidden: Object3D[] = [];
  const visit = (o: Object3D) => {
    if (o instanceof PlankBatch) return;
    if (o.visible && ('isMesh' in o || 'isLine' in o || 'isPoints' in o || 'isSprite' in o)) {
      o.visible = false;
      hidden.push(o);
      return;
    }
    o.children.forEach(visit);
  };
  visit(scene);
  return () => hidden.forEach((o) => (o.visible = true));
}

/** Ausschnitt der Ansicht, Anteile von 0 bis 1 */
export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

const WHOLE: Region = { x: 0, y: 0, w: 1, h: 1 };
/** Rand um das Bauwerk, Anteil seiner langen Seite */
const MARGIN = 0.05;

/** Kleinster Ausschnitt mit allem, was nicht durchsichtig ist, plus Rand. */
export function filledRegion(pixels: Uint8ClampedArray, width: number, height: number): Region {
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3]! < 8) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
  }
  if (x1 < 0) return WHOLE;
  const margin = Math.max(x1 - x0, y1 - y0) * MARGIN + 1;
  const left = Math.max(0, x0 - margin);
  const top = Math.max(0, y0 - margin);
  return {
    x: left / width,
    y: top / height,
    w: (Math.min(width, x1 + 1 + margin) - left) / width,
    h: (Math.min(height, y1 + 1 + margin) - top) / height,
  };
}

/** Zeichnet die aktuelle Ansicht in beliebiger Größe, ohne Raster, Auswahl und andere Hilfen. */
export function takePicture(longSide: number, background: ImageBackground): HTMLCanvasElement {
  if (background === 'scene') return render(longSide, background, WHOLE);
  // Ohne Umgebung soll das Bauwerk das Bild füllen.
  const draft = render(800, 'transparent', WHOLE);
  const { data } = draft.getContext('2d')!.getImageData(0, 0, draft.width, draft.height);
  return render(longSide, background, filledRegion(data, draft.width, draft.height));
}

function render(longSide: number, background: ImageBackground, region: Region): HTMLCanvasElement {
  const live = liveScene.current;
  if (!live) throw new Error('Keine 3D-Szene');
  const { gl, scene, refresh } = live;
  const camera = live.camera as PerspectiveCamera | OrthographicCamera;
  const view = gl.getSize(new Vector2());
  const ratio = gl.getPixelRatio();
  const [width, height] = imageSize(view.x * region.w, view.y * region.h, longSide);
  const scale = width / (view.x * region.w);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Das Bild ist zu groß für dieses Gerät');
  if (background === 'white') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  const backdrop = scene.background;
  const { value: resolution } = lineResolution;
  const { value: lineRatio } = linePixelRatio;
  const layers = camera.layers.mask;
  const alpha = gl.getClearAlpha();
  const restore = background === 'scene' ? () => {} : hideSurroundings(scene);
  try {
    camera.layers.disable(HELPER_LAYER);
    if (background !== 'scene') {
      scene.background = null;
      gl.setClearAlpha(0);
    }
    gl.setPixelRatio(1);
    linePixelRatio.value = scale;
    for (const { x, y, w, h } of tilesOf(width, height)) {
      gl.setSize(w, h, false);
      lineResolution.value = new Vector2(w, h);
      camera.setViewOffset(view.x * scale, view.y * scale, region.x * view.x * scale + x, region.y * view.y * scale + y, w, h);
      gl.render(scene, camera);
      ctx.drawImage(gl.domElement, x, y);
    }
  } finally {
    camera.clearViewOffset();
    camera.layers.mask = layers;
    scene.background = backdrop;
    gl.setClearAlpha(alpha);
    restore();
    lineResolution.value = resolution;
    linePixelRatio.value = lineRatio;
    gl.setPixelRatio(ratio);
    gl.setSize(view.x, view.y, false);
    refresh();
  }
  return canvas;
}

export function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Das Bild ist zu groß für dieses Gerät'))), 'image/png');
  });
}
