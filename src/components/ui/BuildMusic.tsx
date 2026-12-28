'use client';

import { useEffect, useState } from 'react';
import { buildMusicPlaying, startBuildMusic, stopBuildMusic, unlockBuildMusic, setBuildMusicVolume } from '@/lib/buildMusic';
import { useKaplaStore } from '@/store/useKaplaStore';

/** Startet die entspannte Hintergrundmusik, solange der Bauplatz offen ist. */
export function BuildMusic() {
  const volume = useKaplaStore((s) => s.musicVolume);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    startBuildMusic(useKaplaStore.getState().musicVolume);
    const unlock = () => {
      unlockBuildMusic();
      setWaiting(!buildMusicPlaying());
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') unlockBuildMusic();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    document.addEventListener('visibilitychange', onVisibility);
    const probe = window.setTimeout(() => setWaiting(!buildMusicPlaying()), 700);
    return () => {
      window.clearTimeout(probe);
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      document.removeEventListener('visibilitychange', onVisibility);
      stopBuildMusic();
    };
  }, []);

  useEffect(() => {
    setBuildMusicVolume(volume);
  }, [volume]);

  useEffect(() => {
    if (!waiting) return;
    useKaplaStore.getState().notify('Einmal klicken, dann läuft die Hintergrundmusik');
  }, [waiting]);

  return null;
}
