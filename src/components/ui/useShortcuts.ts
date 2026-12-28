'use client';

import { useEffect } from 'react';
import { clampVolume, volumeDirection } from '@/lib/volume';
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
    case 'i':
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
      return actions.nudgeSelection(e.key);
    case 'escape':
      if (s.carry) actions.cancelCarry();
      else if (s.measure.a) s.set({ measure: { a: null, b: null } });
      else s.set({ selection: [] });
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
