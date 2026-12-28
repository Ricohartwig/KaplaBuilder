'use client';

import { useEffect } from 'react';
import { audioState, setScene, setVolumes, SILENCE, unlockAudio } from '@/lib/audio';
import { STORAGE_KEY } from '@/lib/projects';
import { buildSound, playBuildSound, playClick, sceneFor } from '@/lib/soundEffects';
import { loadSettings, useKaplaStore } from '@/store/useKaplaStore';

declare global {
  interface Window {
    /** Was gerade spielt. Nur für die Prüfung im Browser. */
    kaplaKlang?: typeof audioState;
  }
}

/** Musik, Umgebung und Geräusche für die Startseite oder den Editor. */
export function Sound({ place }: { place: 'start' | 'editor' }) {
  useEffect(() => {
    let active = true;
    let stop = () => {};
    const begin = () => {
      const sync = () => {
        const s = useKaplaStore.getState();
        setVolumes(s.muted ? 0 : s.musicVolume, s.muted ? 0 : s.soundVolume);
        const next = sceneFor(place === 'editor' ? s : null);
        setScene(next);
      };
      sync();
      stop = useKaplaStore.subscribe((now, before) => {
        const audible = ['muted', 'musicVolume', 'soundVolume', 'backdrop', 'world', 'theme', 'walkMode', 'stage', 'sim'] as const;
        if (audible.some((key) => now[key] !== before[key])) sync();
        if (place !== 'editor') return;
        const sound = buildSound(now, before);
        if (sound) playBuildSound(sound);
      });
      // Wer schon auf der Seite geklickt hat, hört die Musik sofort.
      if (navigator.userActivation?.hasBeenActive) unlockAudio();
    };
    if (place === 'editor') begin();
    else {
      // Erst die gespeicherte Lautstärke, sonst spielt es kurz auch bei Leuten, die stumm geschaltet haben.
      useKaplaStore.persist.setOptions({ name: STORAGE_KEY });
      void loadSettings().then(() => active && begin());
    }

    const onClick = (e: MouseEvent) => {
      unlockAudio();
      if (e.target instanceof Element && e.target.closest('button, a[href], [role="switch"]')) playClick();
    };
    // Am Handy gilt erst das Loslassen als Eingabe, mit der Maus schon das Drücken.
    const inputs = ['pointerdown', 'pointerup', 'keydown'] as const;
    for (const type of inputs) window.addEventListener(type, unlockAudio, true);
    window.addEventListener('click', onClick, true);
    window.kaplaKlang = audioState;
    return () => {
      active = false;
      stop();
      for (const type of inputs) window.removeEventListener(type, unlockAudio, true);
      window.removeEventListener('click', onClick, true);
      setScene(SILENCE);
    };
  }, [place]);

  return null;
}
