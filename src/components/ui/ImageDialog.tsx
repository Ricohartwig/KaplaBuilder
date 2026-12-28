'use client';

import { formatNumber, t } from '@/lib/i18n';
import { Download, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { imageSize, takePicture, toPng, type ImageBackground } from '@/lib/snapshot';
import { useKaplaStore } from '@/store/useKaplaStore';
import { IconButton, Section, Segmented } from './controls';

const SIZES = [
  { value: 1920, label: 'Bildschirm' },
  { value: 3840, label: 'Druck A4' },
  { value: 7680, label: 'Poster' },
] as const;
const BACKGROUNDS: { value: ImageBackground; label: string; title: string }[] = [
  { value: 'scene', label: 'Wie im Editor', title: 'Mit Studio oder Welt' },
  { value: 'white', label: 'Weiß', title: 'Nur das Bauwerk auf Weiß' },
  { value: 'transparent', label: 'Durchsichtig', title: 'Nur das Bauwerk, zum Einfügen in andere Bilder' },
];

export function ImageDialog() {
  const { set, notify } = useKaplaStore.getState();
  const projectName = useKaplaStore((s) => s.projectName);
  const dialog = useRef<HTMLDialogElement>(null);
  const [size, setSize] = useState<number>(3840);
  const [background, setBackground] = useState<ImageBackground>('scene');
  const [preview, setPreview] = useState<string | null>(null);
  const [shape, setShape] = useState<[number, number] | null>(null);
  const pixels = shape && imageSize(...shape, size);
  const [busy, setBusy] = useState(false);
  const close = () => set({ imageOpen: false });

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  useEffect(() => {
    // Zwei Bilder warten: Erst dann ist die Markierung wackeliger Steine aus der Szene verschwunden.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        try {
          const canvas = takePicture(960, background);
          setPreview(canvas.toDataURL('image/png'));
          setShape([canvas.width, canvas.height]);
        } catch (error) {
          console.error(error);
          setPreview(null);
        }
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [background]);

  const save = async () => {
    setBusy(true);
    try {
      const blob = await toPng(takePicture(size, background));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${projectName.replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim() || t('Bauwerk')}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      close();
    } catch (error) {
      console.error(error);
      notify(t('So groß schafft es dieses Gerät nicht. Wähle eine kleinere Größe'), true);
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      onClose={close}
      onClick={(e) => e.target === e.currentTarget && close()}
      aria-labelledby="bild-titel"
      className="m-auto w-[min(620px,94vw)] rounded-2xl border border-line bg-(--stage) p-0 text-ink shadow-2xl backdrop:bg-black/45"
    >
      <div className="space-y-4 p-5">
        <div className="flex items-center justify-between">
          <h2 id="bild-titel" className="text-lg font-bold">
            {t('Bild speichern')}
          </h2>
          <IconButton icon={X} label={t('Schließen')} shortcut="Esc" onClick={close} />
        </div>
        <div className={`flex min-h-40 items-center justify-center overflow-hidden rounded-xl border border-line ${background === 'transparent' ? 'checkerboard' : ''}`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- frisch gezeichnetes Bild aus der Szene */}
          {preview && <img src={preview} alt={t('Vorschau des Bildes')} className="max-h-[42vh] w-full object-contain" />}
        </div>
        <Section title={t('Hintergrund')}>
          <Segmented label={t('Hintergrund')} value={background} options={BACKGROUNDS} onChange={setBackground} />
        </Section>
        <Section title={t('Größe')} aside={pixels && <span className="text-[11px] font-semibold text-muted">{pixels.map((n) => formatNumber(n)).join(' × ')}{' '}{t('Pixel')}</span>}>
          <Segmented label={t('Größe')} value={size} options={SIZES} onChange={setSize} />
        </Section>
        <p className="text-xs text-muted">{background === 'scene' ? t('Das Bild zeigt genau deine Ansicht.') : t('Das Bauwerk füllt das Bild, gesehen aus deiner Blickrichtung.')}{' '}{t('Drehe es vorher so, wie du es haben willst.')}</p>
        <button type="button" disabled={busy || !preview} onClick={() => void save()} className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-accent text-sm font-semibold text-accent-ink disabled:opacity-60">
          <Download size={16} aria-hidden /> {busy ? t('Zeichnet …') : t('Als PNG speichern')}
        </button>
      </div>
    </dialog>
  );
}
