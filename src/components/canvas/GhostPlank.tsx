'use client';

import { stones, t } from '@/lib/i18n';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Raycaster, Vector2, type EventDispatcher } from 'three';
import { boxFromPose, cachedBox, castRay, translateBox, type Box, type Ray } from '@/lib/geometry';
import type { KaplaPlank, PlankPose } from '@/lib/kaplaConstants';
import { describeHeight, describePlace, describePose } from '@/lib/describe';
import { offerHand } from '@/lib/keyboardHand';
import { groundAxes } from '@/lib/viewAxes';
import { speak } from '@/store/speech';
import {
  cleanCoord,
  collidesWithAny,
  dropLevel,
  isBalanced,
  makeRig,
  placedPosition,
  posesCollide,
  resolvePlacement,
  type Anchor,
  type Placement,
} from '@/lib/snapping';
import { colorLabel, stockNotice } from '@/lib/stock';
import { symmetricPoses } from '@/lib/symmetry';
import { GhostVisual } from '@/lib/three/GhostVisual';
import type { BatchStyle } from '@/lib/three/PlankBatch';
import { buildLimit, pickFrom, selectedPlanks, standingPlanks, tooManyToCarry } from '@/store/editorActions';
import { lockedBy } from '@/lib/together/locks';
import { showHand } from '@/store/together';
import { createId, useKaplaStore, type KaplaState } from '@/store/useKaplaStore';
import { PlankInstances } from './PlankMesh';

/** Bewegung in Pixeln, ab der ein Klick als Ziehen gilt bzw. der nächste Stein wieder dem Zeiger folgt. */
const DRAG_THRESHOLD = 5;
const REST_THRESHOLD = 7;

const HOVER_STYLES: Record<'select' | 'delete' | 'pick', BatchStyle> = {
  select: { surface: 'none', edges: { color: '#f0a35e', width: 2.5 } },
  delete: { surface: 'none', edges: { color: '#e03a2a', width: 4 } },
  pick: { surface: 'none', edges: { color: '#2f86d8', width: 4 } },
};

interface Hand {
  inside: boolean;
  x: number;
  y: number;
  alt: boolean;
  orbiting: boolean;
  placement: Placement | null;
  anchor: (Anchor & { px: number; py: number }) | null;
  /** Steine am exakten Ziel, wie sie ein Klick setzen würde */
  target: KaplaPlank[];
  blocked: boolean;
  /** Liegt jenseits des Bauplatzes. Das geht auch dann nicht, wenn Kollisionen erlaubt sind. */
  outside: boolean;
  ids: string[];
  press: { x: number; y: number; id: string; wasSelected: boolean } | null;
  /**
   * Mit den Pfeiltasten geführt: Ort des Leitsteins und von welcher Höhe er fällt. `fixed` heißt, die Höhe ist
   * mit Bild auf oder ab gewählt und bleibt beim Schieben.
   */
  keys: { x: number; z: number; from: number; fixed: boolean } | null;
}

function toPlank(pose: PlankPose, id: string, s: KaplaState): KaplaPlank {
  return { ...pose, id, color: s.color, step: s.activeStep, layer: 1 };
}

/** Der Stein in der Hand. Verbindet Mausstrahl, Einrasten und Kollision mit dem Hologramm und führt die Werkzeuge aus. */
export function GhostPlank() {
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as EventDispatcher<{ start: object; end: object; change: object }> | null;
  const invalidate = useThree((s) => s.invalidate);
  // Dasselbe Element, an dem auch OrbitControls hängt: Es fängt beim Ziehen den Zeiger ein.
  const connected = useThree((s) => s.events.connected) as HTMLElement | undefined;
  const tool = useKaplaStore((s) => s.tool);
  const [hovered, setHovered] = useState<KaplaPlank | null>(null);

  const visual = useMemo(() => new GhostVisual(), []);
  useEffect(() => () => visual.dispose(), [visual]);

  const hand = useRef<Hand>({
    inside: false,
    x: 0,
    y: 0,
    alt: false,
    orbiting: false,
    placement: null,
    anchor: null,
    target: [],
    blocked: false,
    outside: false,
    ids: [],
    press: null,
    keys: null,
  });

  useEffect(() => {
    const h = hand.current;
    const element = connected ?? gl.domElement;
    const raycaster = new Raycaster();
    const ndc = new Vector2();
    const get = useKaplaStore.getState;

    // Immer aus dem Store, nicht aus React-Props: Auch ein Klick direkt nach dem letzten sieht den neuen Stein.
    let known: readonly KaplaPlank[] = [];
    let world: Box[] = [];
    const refreshWorld = () => {
      const standing = standingPlanks(get());
      if (standing === known) return;
      known = standing;
      world = standing.map(cachedBox);
    };

    const pointerRay = (): Ray => {
      const rect = element.getBoundingClientRect();
      ndc.set(((h.x - rect.left) / rect.width) * 2 - 1, 1 - ((h.y - rect.top) / rect.height) * 2);
      raycaster.setFromCamera(ndc, camera);
      const { origin, direction } = raycaster.ray;
      return { origin: origin.toArray(), dir: direction.toArray() };
    };

    const plankUnderPointer = (): KaplaPlank | null => {
      refreshWorld();
      const hit = castRay(pointerRay(), world);
      return hit ? known[hit.index]! : null;
    };

    const emptyHand = () => {
      h.target = [];
      h.placement = null;
      delete document.body.dataset.hand;
      showHand(null);
      if (visual.visible) {
        visual.hide();
        invalidate();
      }
    };

    /** Rechnet synchron im Mausereignis, damit der Stein im nächsten Bild am Ziel ist. */
    const update = () => {
      const s = get();
      if (!h.inside && !s.carry && !(h.keys && s.tool === 'build')) {
        emptyHand();
        setHovered(null);
        return;
      }
      if (h.orbiting && !h.keys) return;
      refreshWorld();
      if (!s.carry && s.tool !== 'build') {
        emptyHand();
        setHovered(plankUnderPointer());
        return;
      }
      setHovered(null);

      const lead: PlankPose = { position: [0, 0, 0], ...s.held };
      const limit = buildLimit(s);
      const rig = makeRig(s.carry ? s.carry.planks : [lead]);
      const placement = resolvePlacement({
        ray: pointerRay(),
        world,
        rig,
        snap: { grid: s.grid, magnet: s.magnet, free: h.alt },
        grab: s.carry?.grab,
        previous: h.placement,
        anchor: h.keys ?? (s.carry ? null : h.anchor),
        limit,
      });
      h.placement = placement;
      if (s.carry) {
        h.target = s.carry.planks.map((p, i) => ({ ...p, position: placedPosition(rig.boxes[i]!, placement.offset) }));
        h.blocked = placement.collides;
      } else {
        const poses = symmetricPoses({ ...lead, position: placedPosition(rig.boxes[0]!, placement.offset) }, s.symmetry);
        while (h.ids.length < poses.length) h.ids.push(createId());
        h.target = poses.map((pose, i) =>
          toPlank({ ...pose, position: placedPosition(boxFromPose(pose), [0, 0, 0]) }, h.ids[i]!, s),
        );
        h.blocked = posesCollide(h.target.map(cachedBox), world);
      }
      h.outside = h.target.some((p) => Math.max(Math.abs(p.position[0]), Math.abs(p.position[2])) > limit + 1);
      h.blocked ||= h.outside;
      document.body.dataset.hand = h.blocked ? 'blocked' : 'free';
      visual.show(h.target, world, h.blocked);
      showHand({ poses: h.target, color: h.target[0]!.color });
      invalidate();
    };

    const place = () => {
      const s = get();
      if (h.target.length === 0) return;
      if (h.outside) {
        s.notify(t('Hier endet der Bauplatz'), true);
        return;
      }
      if (h.blocked && s.collisionMode === 'block') {
        s.notify(t('Hier ist kein Platz'), true);
        return;
      }
      const notice = stockNotice(s.planks, [...s.planks, ...h.target], s.stock);
      if (notice) {
        s.notify(notice, true);
        return;
      }
      const top = Math.max(cachedBox(h.target[0]!).max[1], 0);
      const [x, , z] = h.target[0]!.position;
      // Der nächste Stein bleibt über diesem, bis die Maus sich wirklich bewegt: gerade Türme ohne Zielen.
      h.anchor = { x, z, from: top, px: h.x, py: h.y };
      h.ids = [];
      s.addPlanks(h.target, h.target.map((p) => p.id));
    };

    const drop = () => {
      const s = get();
      const carry = s.carry;
      if (!carry) return;
      if (h.outside || (h.blocked && s.collisionMode === 'block')) {
        s.notify(h.outside ? t('Hier endet der Bauplatz') : t('Hier ist kein Platz'), true);
        // Mit den Tasten bleibt der Stein in der Hand, es gibt ja kein Loslassen.
        if (carry.kind === 'copy' || h.keys) return;
        s.set({ carry: null });
        return;
      }
      const target = h.target;
      const after = carry.kind === 'copy' ? [...s.planks, ...target] : [...standingPlanks(s), ...target];
      const notice = stockNotice(s.planks, after, s.stock);
      if (notice) {
        s.notify(notice, true);
        return;
      }
      s.putPlanks(target);
      if (h.keys) speak(`${t('Abgesetzt.')} ${describePlace(target[0]!.position)}, ${describeHeight(target[0]!)}`);
      s.set({ carry: null, selection: target.map((p) => p.id) });
    };

    const startCarry = (id: string) => {
      const s = get();
      const selected = selectedPlanks();
      const lead = selected.find((p) => p.id === id);
      if (!lead || !h.press) return;
      if (tooManyToCarry(selected.length)) return;
      const group = [lead, ...selected.filter((p) => p !== lead)];
      // Greifpunkt auf Höhe der Auflage messen, damit der Stein beim Anheben nicht springt.
      const { x, y } = h;
      h.x = h.press.x;
      h.y = h.press.y;
      const ray = pointerRay();
      h.x = x;
      h.y = y;
      const level = Math.min(...group.map((p) => cachedBox(p).min[1]));
      const along = ray.dir[1] < -0.05 ? (level - ray.origin[1]) / ray.dir[1] : 0;
      const grab: [number, number] =
        along > 0
          ? [lead.position[0] - (ray.origin[0] + along * ray.dir[0]), lead.position[2] - (ray.origin[2] + along * ray.dir[2])]
          : [0, 0];
      const reach = Math.hypot(...grab);
      const k = reach > 9 ? 9 / reach : 1;
      const holder = group.map((p) => lockedBy(p.id)).find((name) => name !== undefined);
      if (holder) {
        s.notify(t('{name} hat den Stein gerade in der Hand', { name: holder }), true);
        return;
      }
      h.placement = null;
      s.set({ carry: { kind: 'move', planks: group, grab: [grab[0] * k, grab[1] * k] } });
    };

    /** Sagt an, wo der Stein gerade schwebt und ob er dort liegen kann. */
    const tell = () => {
      const lead = h.target[0];
      if (!lead) return;
      const s = get();
      const count = h.target.length > 1 ? `${stones(h.target.length)}, ` : '';
      const state = h.outside ? t('außerhalb des Bauplatzes') : h.blocked ? t('kein Platz') : 'frei';
      const rig = makeRig([lead]);
      const loose =
        !h.blocked && h.target.length === 1 && rig.straight && h.placement && !isBalanced(rig, [lead.position[0], h.placement.offset[1], lead.position[2]], world) ? t(', würde kippen') : '';
      speak(`${count}${describePose(lead)}, ${colorLabel(s.carry ? lead.color : s.color)}. ${describePlace(lead.position)}, ${describeHeight(lead)}, ${state}${loose}.`);
    };

    const takeKeys = () => {
      if (h.keys) return h.keys;
      const start = get().carry?.planks[0]?.position ?? h.target[0]?.position ?? [0, 0, 0];
      h.keys = { x: start[0], z: start[2], from: Infinity, fixed: false };
      return h.keys;
    };

    const canHold = () => get().tool === 'build' || get().carry !== null;

    const releaseHand = offerHand({
      show: () => {
        if (!canHold()) return;
        takeKeys();
        update();
        tell();
      },
      move: (key, far) => {
        if (!canHold()) return;
        const s = get();
        const fresh = !h.keys;
        const keys = takeKeys();
        const { forward, right } = groundAxes();
        const axis = key === 'ArrowUp' || key === 'ArrowDown' ? forward : right;
        const reach = (key === 'ArrowDown' || key === 'ArrowLeft' ? -1 : 1) * (far ? 5 : s.grid);
        const limit = buildLimit(s);
        // Der erste Druck zeigt nur, wo der Stein ist.
        if (!fresh) {
          const snapped = (v: number, by: number) => (by === 0 ? v : cleanCoord(Math.round((v + by) / s.grid) * s.grid));
          const [x, z] = [snapped(keys.x, axis[0] * reach), snapped(keys.z, axis[1] * reach)];
          if (Math.abs(x) > limit || Math.abs(z) > limit) {
            s.notify(t('Hier endet der Bauplatz'), true);
            return;
          }
          keys.x = x;
          keys.z = z;
          if (!keys.fixed) keys.from = Infinity;
        }
        update();
        tell();
      },
      level: (direction) => {
        if (!canHold()) return;
        const s = get();
        const keys = takeKeys();
        update();
        const now = h.placement?.offset[1] ?? 0;
        const rig = makeRig(s.carry ? s.carry.planks : [{ position: [0, 0, 0], ...s.held }]);
        // Nur was über oder unter dem Stein liegt, zählt. Sonst wüchse der Aufwand mit dem Quadrat der Steine.
        const near = world.filter((other) =>
          rig.boxes.some(
            (b) => other.max[0] > keys.x + b.min[0] && other.min[0] < keys.x + b.max[0] && other.max[2] > keys.z + b.min[2] && other.min[2] < keys.z + b.max[2],
          ),
        );
        const heights = [0, ...near.map((b) => b.max[1])].map(cleanCoord);
        const levels = [...new Set(heights)].filter((v) => (direction > 0 ? v > now + 0.01 : v < now - 0.01)).sort((a, b) => (a - b) * direction);
        for (const top of levels.slice(0, 300)) {
          const rest = dropLevel(rig, keys.x, keys.z, top, near);
          if (direction > 0 ? rest <= now + 0.01 : rest >= now - 0.01) continue;
          if (rig.boxes.some((b) => collidesWithAny(translateBox(b, [keys.x, rest, keys.z]), near))) continue;
          keys.from = rest;
          keys.fixed = true;
          update();
          tell();
          return;
        }
        speak(direction > 0 ? t('Darüber ist kein weiterer Platz') : t('Darunter ist kein weiterer Platz'));
      },
      place: () => {
        if (!canHold()) return;
        if (!h.keys && !h.inside) {
          takeKeys();
          update();
          tell();
          return;
        }
        update();
        if (get().carry) {
          drop();
          return;
        }
        const top = h.target[0] ? cachedBox(h.target[0]).max[1] : 0;
        const before = get().planks;
        place();
        // Der nächste Stein liegt gleich obenauf.
        if (h.keys?.fixed && get().planks !== before) {
          h.keys.from = Math.max(h.keys.from, top);
          update();
        }
      },
      pickUp: () => {
        const s = get();
        const group = selectedPlanks();
        if (group.length === 0 || s.carry || tooManyToCarry(group.length)) return;
        const holder = group.map((p) => lockedBy(p.id)).find((name) => name !== undefined);
        if (holder) {
          s.notify(t('{name} hat den Stein gerade in der Hand', { name: holder }), true);
          return;
        }
        const [x, , z] = group[0]!.position;
        h.placement = null;
        h.keys = { x, z, from: Math.min(...group.map((p) => cachedBox(p).min[1])), fixed: false };
        s.set({ carry: { kind: 'move', planks: group, grab: [0, 0] } });
        tell();
      },
    });

    const track = (e: PointerEvent) => {
      // Ein Zittern der Maus nimmt den Tasten den Stein nicht weg.
      if (h.keys && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 3) h.keys = null;
      h.x = e.clientX;
      h.y = e.clientY;
      h.alt = e.altKey;
      if (h.anchor && Math.hypot(h.x - h.anchor.px, h.y - h.anchor.py) > REST_THRESHOLD) h.anchor = null;
    };

    const onMove = (e: PointerEvent) => {
      track(e);
      h.inside = e.target instanceof Node && element.contains(e.target);
      if (h.press && (e.buttons & 1) === 1 && Math.hypot(h.x - h.press.x, h.y - h.press.y) > DRAG_THRESHOLD) {
        startCarry(h.press.id);
        h.press = null;
      }
      update();
    };

    const onLeave = () => {
      h.inside = false;
      h.anchor = null;
      update();
    };

    // Kommt eine zweite Taste dazu, feuert der Browser kein weiteres pointerdown. Während des
    // Kameradrehens kann ein Linksklick deshalb nichts setzen; die Prüfung sichert das zusätzlich ab.
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || e.buttons !== 1 || h.orbiting) return;
      // Strg+Klick ist auf dem Mac ein Rechtsklick.
      if (e.ctrlKey && /Mac/.test(navigator.userAgent)) return;
      track(e);
      h.inside = true;
      update();
      const s = get();
      if (s.carry) {
        if (s.carry.kind === 'copy') drop();
        return;
      }
      if (s.tool === 'build') {
        place();
        return;
      }
      if (s.tool === 'measure') return;
      const plank = plankUnderPointer();
      if (s.tool === 'delete') {
        if (plank) s.removePlanks([plank.id]);
        return;
      }
      if (s.tool === 'pick') {
        if (plank) pickFrom(plank);
        return;
      }
      if (!plank) {
        if (!e.shiftKey) s.set({ selection: [] });
        return;
      }
      const wasSelected = s.selection.includes(plank.id);
      if (e.shiftKey) {
        s.set({ selection: wasSelected ? s.selection.filter((id) => id !== plank.id) : [...s.selection, plank.id] });
        if (wasSelected) return;
      } else if (!wasSelected) s.set({ selection: [plank.id] });
      h.press = { x: e.clientX, y: e.clientY, id: plank.id, wasSelected: wasSelected && !e.shiftKey };
      element.setPointerCapture(e.pointerId);
    };

    const onUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const press = h.press;
      h.press = null;
      if (get().carry?.kind === 'move') {
        track(e);
        update();
        drop();
      } else if (press?.wasSelected) get().set({ selection: [press.id] });
    };

    const onAlt = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') return;
      // Unter Windows springt der Fokus sonst in die Menüleiste des Browsers.
      if (h.inside) e.preventDefault();
      h.alt = e.type === 'keydown';
      update();
    };
    const onBlur = () => {
      h.alt = false;
      h.press = null;
      if (get().carry?.kind === 'move') get().set({ carry: null });
    };

    const onOrbitStart = () => {
      h.orbiting = true;
    };
    const onOrbitEnd = () => {
      h.orbiting = false;
      update();
    };
    const onOrbitChange = () => {
      h.anchor = null;
      update();
    };

    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerleave', onLeave);
    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onAlt);
    window.addEventListener('keyup', onAlt);
    window.addEventListener('blur', onBlur);
    controls?.addEventListener('start', onOrbitStart);
    controls?.addEventListener('end', onOrbitEnd);
    controls?.addEventListener('change', onOrbitChange);

    const unsubscribe = useKaplaStore.subscribe((s, before) => {
      if (
        s.planks === before.planks &&
        s.carry === before.carry &&
        s.held === before.held &&
        s.tool === before.tool &&
        s.color === before.color &&
        s.symmetry === before.symmetry &&
        s.grid === before.grid &&
        s.magnet === before.magnet
      ) {
        return;
      }
      if (s.tool !== before.tool) h.anchor = null;
      if (!s.carry && s.tool !== 'build') h.keys = null;
      update();
      if (h.keys && s.planks === before.planks && (s.held !== before.held || s.color !== before.color || s.carry !== before.carry)) tell();
    });

    update();

    return () => {
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerleave', onLeave);
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onAlt);
      window.removeEventListener('keyup', onAlt);
      window.removeEventListener('blur', onBlur);
      controls?.removeEventListener('start', onOrbitStart);
      controls?.removeEventListener('end', onOrbitEnd);
      controls?.removeEventListener('change', onOrbitChange);
      unsubscribe();
      showHand(null);
      releaseHand();
    };
  }, [gl, connected, camera, controls, invalidate, visual]);

  useFrame((_, dt) => {
    // Nach einer Pause liefert die Uhr einen großen Schritt, die Bewegung soll trotzdem weich beginnen.
    if (visual.advance(Math.min(dt, 0.033))) invalidate();
  });

  return (
    <>
      <primitive object={visual} />
      {hovered && (tool === 'select' || tool === 'delete' || tool === 'pick') && (
        <PlankInstances planks={[hovered]} style={HOVER_STYLES[tool]} helper />
      )}
    </>
  );
}
