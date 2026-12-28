import { t } from '@/lib/i18n';
import { temporal } from 'zundo';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Strength } from '@/lib/forces';
import type { Vec2 } from '@/lib/geometry';
import { NATURAL_COLOR, type KaplaPlank, type PlankOrientation, type PlankPose, type Tilt, type Vec3 } from '@/lib/kaplaConstants';
import { sanitizeStock } from '@/lib/stock';
import { withLayers } from '@/lib/layers';
import { clampVolume, DEFAULT_MUSIC_VOLUME, DEFAULT_SOUND_VOLUME } from '@/lib/volume';
import { createDebouncedStorage } from '@/lib/persistence';
import { STORAGE_KEY } from '@/lib/projects';
import { lockedBy } from '@/lib/together/locks';
import { isPlotSize, isWorld, type PlotSize, type WorldId } from '@/lib/worlds';
import type { SymmetryMode } from '@/lib/symmetry';

export type Tool = 'build' | 'select' | 'delete' | 'pick' | 'measure';
export type ViewMode = 'wood' | 'blueprint' | 'xray';
export type Theme = 'light' | 'dark';
export type Backdrop = 'studio' | 'world';
export type FloorGrid = 'kapla' | 'cm' | 'none';
export type CollisionMode = 'block' | 'warn';
/** pitch: ein Ende hebt sich, roll: der Stein kippt um seine lange Achse */
export type TiltAxis = 'pitch' | 'roll';
export type AngleStep = 1 | 5 | 15;
/** edit: bauen, steps: Bauschritte ansehen, sim: Schwerkraft */
export type Stage = 'edit' | 'steps' | 'sim';
/** new: noch kein Projekt, null: wird gar nicht gespeichert (Testszene) */
export type SaveStatus = 'new' | 'saving' | 'saved' | 'error';
export type SimTool = 'push' | 'drag' | 'remove' | 'drop' | 'ball';
export type ViewPreset = 'iso' | 'front' | 'side' | 'top' | 'focus' | 'toggleTop' | 'turnLeft' | 'turnRight' | 'closer' | 'farther';

export interface HeldPose {
  orientation: PlankOrientation;
  rotationY: number;
  tilt: Tilt;
}

/** Steine, die gerade mit der Maus getragen werden. Der erste ist der Leitstein. */
export interface Carry {
  kind: 'move' | 'copy';
  planks: KaplaPlank[];
  grab: Vec2;
}

/** Das Bauwerk selbst. `projectSession` speichert es, jedes Projekt für sich. */
interface DocumentState {
  planks: KaplaPlank[];
  projectName: string;
  activeStep: number;
}

export interface PlanSettings {
  author: string;
  description: string;
  style: 'wood' | 'color' | 'print';
  layout: 'kids' | 'two' | 'four';
  template: boolean;
  check: boolean;
}

interface SettingsState {
  held: HeldPose;
  color: string;
  tiltAxis: TiltAxis;
  angleStep: AngleStep;
  grid: number;
  magnet: boolean;
  collisionMode: CollisionMode;
  symmetry: SymmetryMode;
  viewMode: ViewMode;
  theme: Theme;
  backdrop: Backdrop;
  /** Welt und Bauplatzgröße gelten, wenn `backdrop` auf „world“ steht. */
  world: WorldId;
  plotSize: PlotSize;
  floorGrid: FloorGrid;
  /** 0 stumm bis 1 voll, in Zehntelschritten. */
  musicVolume: number;
  /** Geräusche und Umgebung, wie `musicVolume`. */
  soundVolume: number;
  muted: boolean;
  light: number;
  orthographic: boolean;
  /** Oben und von vorn nebeneinander. Aus heißt die normale Einzelansicht. */
  splitView: boolean;
  /** Schwerpunkt des Bauwerks einblenden. */
  showCenter: boolean;
  /** Beim Bauen im Hintergrund prüfen und wackelige Steine färben. */
  showWobble: boolean;
  panelOpen: boolean;
  maxPerStep: number;
  plan: PlanSettings;
  /** Vorhandene Steine je Farbe. Ohne Eintrag gilt: genug da. */
  stock: Record<string, number>;
}

export interface SimControls {
  running: boolean;
  slow: boolean;
  tool: SimTool;
  /** Erhöht sich beim Zurücksetzen */
  run: number;
  /** Stärke von Erdbeben und Wind */
  strength: Strength;
  wind: boolean;
  /** Erhöht sich mit jedem ausgelösten Beben */
  quakes: number;
}

interface TransientState {
  /** Offenes Projekt. Null, solange es noch keines gibt. */
  projectId: string | null;
  saveStatus: SaveStatus | null;
  stage: Stage;
  shownStep: number;
  /** 0 bis 1 */
  explosion: number;
  spread: number;
  guides: boolean;
  sim: SimControls;
  simStatus: { moved: string[]; resting: boolean; quaking: boolean };
  /** Ergebnis der letzten Prüfung aller Zwischenstände, gültig für genau diese Steine */
  stepCheck: { planks: KaplaPlank[]; wobbling: Map<number, string[]> } | null;
  /** Letztes Urteil beim Bauen. Es gilt für `planks`, bis das nächste kommt. */
  stability: { planks: KaplaPlank[]; moved: string[] } | null;
  tool: Tool;
  selection: string[];
  /** Erster und zweiter Messpunkt. Null, solange noch nicht geklickt wurde. */
  measure: { a: Vec3 | null; b: Vec3 | null };
  carry: Carry | null;
  helpOpen: boolean;
  planOpen: boolean;
  /** Bild in hoher Auflösung speichern */
  imageOpen: boolean;
  /** Nachfrage, bevor alles abgeräumt wird. */
  clearDialogOpen: boolean;
  /** Ego-Lauf durch die 3D-Welt. */
  walkMode: boolean;
  /** refused: Etwas ging nicht. Dann klingt es auch so. */
  toast: { text: string; nonce: number; refused: boolean } | null;
  viewCommand: { preset: ViewPreset; nonce: number } | null;
}

interface Actions {
  /** `ids` erlaubt es, dass genau der Stein aus der Hand (samt Maserung) gesetzt wird. */
  addPlanks: (poses: readonly PlankPose[], ids?: readonly string[]) => KaplaPlank[];
  removePlanks: (ids: readonly string[]) => void;
  /** Ersetzt oder ergänzt Steine anhand ihrer ID in genau einem Schritt. */
  putPlanks: (planks: readonly KaplaPlank[]) => void;
  clearPlanks: () => void;
  set: (patch: Partial<DocumentName & SettingsState & TransientState>) => void;
  notify: (text: string, refused?: boolean) => void;
  view: (preset: ViewPreset) => void;
}

type DocumentName = Pick<DocumentState, 'projectName' | 'activeStep'>;
export type KaplaState = DocumentState & SettingsState & TransientState & Actions;
type Persisted = SettingsState;

export function createId(): string {
  return Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
}

const HISTORY_LIMIT = 200;

function tellLocked(ids: readonly string[], notify: KaplaState['notify']) {
  const holder = ids.map(lockedBy).find((name) => name !== undefined);
  if (holder) notify(t('{name} hat den Stein gerade in der Hand', { name: holder }), true);
}

export const useKaplaStore = create<KaplaState>()(
  // `persist` liegt außen, denn nur dann laufen auch Undo und Redo durch das Speichern.
  persist(
    temporal(
      (set, get) => ({
        planks: [],
        projectName: 'Mein Bauwerk',

        held: { orientation: 'flat', rotationY: 0, tilt: [0, 0] },
        color: NATURAL_COLOR,
        tiltAxis: 'pitch',
        angleStep: 15,
        grid: 1,
        magnet: true,
        collisionMode: 'block',
        symmetry: 'none',
        activeStep: 1,
        viewMode: 'wood',
        theme: 'dark',
        backdrop: 'studio',
        world: 'wald',
        plotSize: 'mittel',
        floorGrid: 'kapla',
        musicVolume: DEFAULT_MUSIC_VOLUME,
        soundVolume: DEFAULT_SOUND_VOLUME,
        muted: false,
        light: 1,
        orthographic: false,
        splitView: false,
        showCenter: false,
        showWobble: true,
        panelOpen: true,
        maxPerStep: 8,
        plan: { author: '', description: '', style: 'color', layout: 'kids', template: true, check: true },
        stock: {},

        projectId: null,
        saveStatus: null,
        stage: 'edit',
        shownStep: 1,
        explosion: 0,
        spread: 0,
        guides: true,
        sim: { running: true, slow: false, tool: 'push', run: 0, strength: 2, wind: false, quakes: 0 },
        simStatus: { moved: [], resting: false, quaking: false },
        stepCheck: null,
        stability: null,

        tool: 'build',
        selection: [],
        measure: { a: null, b: null },
        carry: null,
        helpOpen: false,
        planOpen: false,
        imageOpen: false,
        clearDialogOpen: false,
        walkMode: false,
        toast: null,
        viewCommand: null,

        addPlanks: (poses, ids) => {
          const { color, activeStep, planks } = get();
          const added = poses.map(
            (pose, i): KaplaPlank => ({
              id: ids?.[i] ?? createId(),
              position: pose.position,
              rotationY: pose.rotationY,
              tilt: pose.tilt,
              orientation: pose.orientation,
              color,
              step: activeStep,
              layer: 1,
            }),
          );
          set({ planks: withLayers([...planks, ...added]) });
          return added;
        },
        removePlanks: (ids) => {
          const gone = new Set(ids.filter((id) => !lockedBy(id)));
          tellLocked(ids, get().notify);
          const { planks, selection } = get();
          const rest = planks.filter((p) => !gone.has(p.id));
          if (rest.length === planks.length) return;
          set({ planks: withLayers(rest), selection: selection.filter((id) => !gone.has(id)) });
        },
        putPlanks: (wanted) => {
          const changed = wanted.filter((p) => !lockedBy(p.id));
          tellLocked(wanted.map((p) => p.id), get().notify);
          if (changed.length === 0) return;
          const byId = new Map(changed.map((p) => [p.id, p]));
          const planks = get().planks.map((p) => {
            const next = byId.get(p.id);
            byId.delete(p.id);
            return next ?? p;
          });
          set({ planks: withLayers([...planks, ...byId.values()]) });
        },
        clearPlanks: () => {
          if (get().planks.length > 0) set({ planks: [], selection: [], activeStep: 1 });
        },
        set: (patch) => set(patch),
        notify: (text, refused = false) => set((s) => ({ toast: { text, refused, nonce: (s.toast?.nonce ?? 0) + 1 } })),
        view: (preset) => set((s) => ({ viewCommand: { preset, nonce: (s.viewCommand?.nonce ?? 0) + 1 } })),
      }),
      {
        limit: HISTORY_LIMIT,
        partialize: (s) => ({ planks: s.planks }),
        equality: (a, b) => a.planks === b.planks,
      },
    ),
    {
      name: STORAGE_KEY,
      version: 2,
      skipHydration: true,
      storage: createDebouncedStorage<Persisted>(),
      partialize: (s): Persisted => ({
        held: s.held,
        color: s.color,
        tiltAxis: s.tiltAxis,
        angleStep: s.angleStep,
        grid: s.grid,
        magnet: s.magnet,
        collisionMode: s.collisionMode,
        symmetry: s.symmetry,
        viewMode: s.viewMode,
        theme: s.theme,
        backdrop: s.backdrop,
        world: s.world,
        plotSize: s.plotSize,
        floorGrid: s.floorGrid,
        musicVolume: s.musicVolume,
        soundVolume: s.soundVolume,
        muted: s.muted,
        light: s.light,
        orthographic: s.orthographic,
        splitView: s.splitView,
        showCenter: s.showCenter,
        showWobble: s.showWobble,
        panelOpen: s.panelOpen,
        maxPerStep: s.maxPerStep,
        plan: s.plan,
        stock: s.stock,
      }),
      migrate: (stored, version): Persisted => {
        const data = stored as Persisted;
        // Vor Version 2 war das helle Studio der Standard. Der wird einmal auf dunkel gestellt.
        if (version < 2) return { ...data, theme: 'dark' };
        return data;
      },
      merge: (stored, current) => {
        // Ein Bauwerk aus alten Daten übernimmt `adoptLegacyProject`, hier zählen nur Einstellungen.
        const data = (stored ?? {}) as Partial<Persisted>;
        return {
          ...current,
          ...data,
          theme: data.theme === 'light' ? 'light' : 'dark',
          splitView: data.splitView === true,
          showCenter: data.showCenter === true,
          showWobble: data.showWobble !== false,
          backdrop: data.backdrop === 'world' ? 'world' : 'studio',
          world: isWorld(data.world) ? data.world : 'wald',
          plotSize: isPlotSize(data.plotSize) ? data.plotSize : 'mittel',
          musicVolume: clampVolume(data.musicVolume, DEFAULT_MUSIC_VOLUME),
          soundVolume: clampVolume(data.soundVolume, DEFAULT_SOUND_VOLUME),
          muted: data.muted === true,
          stock: sanitizeStock(data.stock),
          planks: current.planks,
          projectName: current.projectName,
          activeStep: current.activeStep,
        };
      },
    },
  ),
);

/** Lädt die Einstellungen des Editors. Das Bauwerk öffnet `projectSession`. */
export async function loadSettings(): Promise<void> {
  await useKaplaStore.persist.rehydrate();
}
