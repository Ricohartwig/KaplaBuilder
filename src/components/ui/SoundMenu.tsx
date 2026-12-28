'use client';

import { t } from '@/lib/i18n';
import { Volume2, VolumeX } from 'lucide-react';
import { useKaplaStore } from '@/store/useKaplaStore';
import { Switch } from './controls';
import { Menu } from './Menu';

function VolumeSlider({ label, value, disabled, testId, onChange }: { label: string; value: number; disabled: boolean; testId: string; onChange: (value: number) => void }) {
  return (
    <label className={`flex h-9 items-center gap-2 text-xs font-semibold ${disabled ? 'opacity-45' : ''}`}>
      <span className="w-16">{label}</span>
      <input
        type="range"
        data-testid={testId}
        min={0}
        max={1}
        step={0.1}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Math.round(Number(e.target.value) * 10) / 10)}
        onPointerUp={(e) => e.currentTarget.blur()}
        className="min-w-0 flex-1 accent-(--accent)"
      />
      <span className="w-10 text-right font-bold tabular-nums">{Math.round(value * 100)} %</span>
    </label>
  );
}

export function SoundControls() {
  const muted = useKaplaStore((s) => s.muted);
  const music = useKaplaStore((s) => s.musicVolume);
  const sound = useKaplaStore((s) => s.soundVolume);
  const { set } = useKaplaStore.getState();
  return (
    <div className="px-2.5 py-1">
      <Switch label={t('Ton an')} checked={!muted} onChange={(on) => set({ muted: !on })} />
      <VolumeSlider label={t('Musik')} testId="lautstaerke-musik" value={music} disabled={muted} onChange={(musicVolume) => set({ musicVolume })} />
      <VolumeSlider label={t('Geräusche')} testId="lautstaerke-geraeusche" value={sound} disabled={muted} onChange={(soundVolume) => set({ soundVolume })} />
    </div>
  );
}

export function SoundMenu() {
  const silent = useKaplaStore((s) => s.muted || (s.musicVolume === 0 && s.soundVolume === 0));
  return (
    <Menu icon={silent ? VolumeX : Volume2} label={t('Musik und Geräusche')} align="right">
      {() => <SoundControls />}
    </Menu>
  );
}
