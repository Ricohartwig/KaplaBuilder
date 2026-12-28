'use client';

import { stones, t } from '@/lib/i18n';
import { useEffect } from 'react';
import { clampVolume, volumeDirection } from '@/lib/volume';
import { keyboardHand } from '@/lib/keyboardHand';
import { speak } from '@/store/speech';
import * as actions from '@/store/editorActions';
import { leaveStage, showStep } from '@/store/stageActions';
import { useTogether } from '@/store/together';
import { useKaplaStore, type ViewPreset } from '@/store/useKaplaStore';

const NUMPAD_VIEWS: Record<string, ViewPreset> = {
  Numpad0: 'iso',
  Numpad1: 'front',
  Numpad3: 'side',
  Numpad7: 'top',
  NumpadDecimal: 'focus',
};

const TEXT_INPUTS = new Set(['text', 'search', 'email', 'number', 'password', 'tel', 'url']);

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && TEXT_INPUTS.has(target.type);
}

function changeVolume(direction: 1 | -1) {
  const s = useKaplaStore.getState();
  s.set({ musicVolume: clampVolume(s.musicVolume + direction * 0.1, s.musicVolume), muted: false });
}

/** Komma und Punkt drehen die Kamera, mit Umschalt holen sie heran. Für Tastaturen ohne Ziffernblock. */
function turnCamera(e: KeyboardEvent): boolean {
  if (e.altKey || (e.code !== 'Comma' && e.code !== 'Period')) return false;
  const next = e.code === 'Period';
  useKaplaStore.getState().view(e.shiftKey ? (next ? 'closer' : 'farther') : next ? 'turnRight' : 'turnLeft');
  return true;
}

const isControl = (target: EventTarget | null) => target instanceof Element && target.closest('button, a, input, select, summary, [role=switch]') !== null;

/** Beim Ansehen der Schritte und in der Simulation wird nicht gebaut. Es gelten nur Ansicht und Blättern. */
function handleStage(e: KeyboardEvent): boolean {
  const s = useKaplaStore.getState();
  if (e.ctrlKey || e.metaKey) return ['z', 'y', 'd', 'e', 'r', 'q'].includes(e.key.toLowerCase());
  const volume = volumeDirection(e);
  if (volume) {
    changeVolume(volume);
    return true;
  }
  const view = NUMPAD_VIEWS[e.code];
  if (view) s.view(view);
  else if (e.code === 'Numpad5') s.set({ orthographic: !s.orthographic });
  else if (turnCamera(e)) return true;
  else if (e.key === 'Escape') leaveStage();
  else if (e.key === '?') s.set({ helpOpen: true });
  else if (e.key.toLowerCase() === 'f') s.view('focus');
  else if (s.stage === 'steps' && e.key === 'ArrowLeft') showStep(s.shownStep - 1);
  else if (s.stage === 'steps' && e.key === 'ArrowRight') showStep(s.shownStep + 1);
  else if (e.key === ' ') {
    if (!e.repeat) s.view('toggleTop');
  } else return false;
  return true;
}

/** Gibt true zurück, wenn die Taste belegt ist. Dann wird die Browser-Funktion unterdrückt. */
function handle(e: KeyboardEvent): boolean {
  const s = useKaplaStore.getState();
  const mod = e.ctrlKey || e.metaKey;

  if (s.planOpen || s.imageOpen || useTogether.getState().dialogOpen) return false;
  // Der Abräumen-Dialog entscheidet selbst. Escape schließt ihn, Tab bleibt für die Knöpfe, alles andere bleibt draußen.
  if (s.clearDialogOpen) return e.key === 'Escape';
  if (s.helpOpen) {
    if (e.key !== 'Escape' && e.key !== '?') return false;
    s.set({ helpOpen: false });
    return true;
  }

  if (s.walkMode) {
    const volume = volumeDirection(e);
    if (volume) {
      changeVolume(volume);
      return true;
    }
    if (e.key === 'Escape') {
      s.set({ walkMode: false });
      return true;
    }
    if (e.key === '?') {
      s.set({ helpOpen: true, walkMode: false });
      return true;
    }
    // Laufen, Springen und Umsehen gehören der Figur. Bautasten bleiben aus.
    const walkKey = e.key.toLowerCase();
    return (
      ['w', 'a', 's', 'd', ' ', 'shift', 'control', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(walkKey) ||
      e.code.startsWith('Key') ||
      e.code.startsWith('Arrow') ||
      e.code === 'Space' ||
      e.code === 'ControlLeft' ||
      e.code === 'ControlRight'
    );
  }

  if (s.stage !== 'edit') return handleStage(e);

  // Mit Alt liefert der Mac Sonderzeichen, dort zählt die Tastenposition.
  const key = e.altKey && e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : e.key.toLowerCase();

  const turn = mod ? 90 : e.shiftKey ? 45 : s.angleStep;
  if (key === 'q') {
    actions.rotate(-turn);
    return true;
  }
  if (key === 'e' || key === 'r') {
    actions.rotate(turn);
    return true;
  }

  const volume = volumeDirection(e);
  if (volume) {
    changeVolume(volume);
    return true;
  }

  if (mod && key === 'a') {
    if (s.planks.length === 0) return true;
    actions.setTool('select');
    s.set({ selection: s.planks.map((p) => p.id) });
    speak(t('Alle ausgewählt, {steine}', { steine: stones(s.planks.length) }));
    return true;
  }
  if (mod) {
    // Beim Gedrückthalten sollen Einmal-Aktionen nicht wiederholen, die Browser-Funktion bleibt trotzdem aus.
    if (key === 'z') {
      if (e.shiftKey) actions.redo();
      else actions.undo();
      return true;
    }
    if (key === 'y') {
      actions.redo();
      return true;
    }
    if (key === 'd') {
      if (!e.repeat) actions.duplicateSelection();
      return true;
    }
    return false;
  }

  const view = NUMPAD_VIEWS[e.code];
  if (view) {
    s.view(view);
    return true;
  }
  if (e.code === 'Numpad5') {
    s.set({ orthographic: !s.orthographic });
    return true;
  }

  if (turnCamera(e)) return true;

  switch (key) {
    case '1':
      actions.setOrientation('flat');
      return true;
    case '2':
      actions.setOrientation('edge');
      return true;
    case '3':
      actions.setOrientation('upright');
      return true;
    case 't':
      actions.tilt(e.shiftKey ? -1 : 1);
      return true;
    case 'k':
      s.set({ tiltAxis: s.tiltAxis === 'pitch' ? 'roll' : 'pitch' });
      return true;
    case 'b':
      actions.setTool('build');
      return true;
    case 'v':
      actions.setTool('select');
      return true;
    case 'x':
      actions.setTool('delete');
      return true;
    case 'n':
      actions.selectNext(e.shiftKey ? -1 : 1);
      return true;
    case 'h':
      actions.describeBuild();
      return true;
    case 'enter':
      if (isControl(e.target)) return false;
      if (e.repeat) return true;
      if (s.tool === 'select' && !s.carry) keyboardHand()?.pickUp();
      else keyboardHand()?.place();
      return true;
    case 'pageup':
    case 'pagedown':
      if (s.tool !== 'build' && !s.carry) return false;
      keyboardHand()?.level(key === 'pageup' ? 1 : -1);
      return true;
    case 'i':
      // Mit einem gewählten Stein braucht es kein Zielen.
      if (s.tool === 'select' && s.selection.length === 1) {
        actions.pickFrom(s.planks.find((p) => p.id === s.selection[0])!);
        return true;
      }
      actions.setTool('pick');
      return true;
    case 'l':
      actions.setTool('measure');
      return true;
    case 'm':
      if (!e.repeat) actions.cycleSymmetry();
      return true;
    case 'f':
      s.view('focus');
      return true;
    case ' ':
      if (!e.repeat) s.view('toggleTop');
      return true;
    case 'delete':
    case 'backspace':
      if (s.selection.length === 0) return false;
      actions.deleteSelection();
      return true;
    case 'arrowup':
    case 'arrowdown':
    case 'arrowleft':
    case 'arrowright':
      if (s.tool === 'build' || s.carry) {
        keyboardHand()?.move(e.key, e.shiftKey);
        return true;
      }
      return actions.nudgeSelection(e.key, e.shiftKey);
    case 'escape':
      if (s.carry) actions.cancelCarry();
      else if (s.measure.a) s.set({ measure: { a: null, b: null } });
      else if (s.selection.length > 0) {
        s.set({ selection: [] });
        speak(t('Auswahl aufgehoben'));
      }
      return true;
    case '?':
      s.set({ helpOpen: true });
      return true;
    default:
      return false;
  }
}

export function useShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || isTyping(e.target)) return;
      // Regler behalten ihre Pfeiltasten.
      if (e.target instanceof HTMLInputElement && e.target.type === 'range' && /^(Arrow|Page|Home|End)/.test(e.key)) return;
      // Per Tab angesteuerte Knöpfe behalten ihre Leertaste.
      if (e.key === ' ' && e.target instanceof HTMLElement && e.target.matches('button:focus-visible')) return;
      if (handle(e)) e.preventDefault();
    };
    // Mausklicks auf Knöpfe sollen den Fokus nicht verschieben, sonst löst die Leertaste sie erneut aus.
    const onMouseDown = (e: MouseEvent) => {
      if (!(e.target instanceof Element) || e.target.closest('input, textarea, select')) return;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if (e.target.closest('button')) e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, []);
}
