'use client';

import { formatNumber, t } from '@/lib/i18n';
import { Eraser, Hammer, MousePointer2, Pipette, RotateCcw, RotateCw, Ruler, type LucideIcon } from 'lucide-react';
import { signedDeg } from '@/lib/geometry';
import { formatCm, ORIENTATIONS, PLANK_COLORS } from '@/lib/kaplaConstants';
import { measureSpan } from '@/lib/measure';
import { GRID_SIZES } from '@/lib/snapping';
import { exhaustedText, remainingOf } from '@/lib/stock';
import { SYMMETRY_MODES } from '@/lib/symmetry';
import { resetTilt, rotate, selectedPlanks, setColor, setOrientation, setTool, tilt } from '@/store/editorActions';
import { useKaplaStore, type AngleStep, type Tool } from '@/store/useKaplaStore';
import { ColorSwatches, IconButton, Section, Segmented, Switch } from './controls';
import { OrientationIcon } from './OrientationIcon';

const TOOLS: { id: Tool; label: string; key: string; icon: LucideIcon }[] = [
  { id: 'build', label: 'Bauen', key: 'B', icon: Hammer },
  { id: 'select', label: 'Auswählen und verschieben', key: 'V', icon: MousePointer2 },
  { id: 'delete', label: 'Löschen', key: 'X', icon: Eraser },
  { id: 'pick', label: 'Pipette', key: 'I', icon: Pipette },
  { id: 'measure', label: 'Maßband', key: 'L', icon: Ruler },
];

const ANGLE_STEPS: { value: AngleStep; label: string }[] = [
  { value: 1, label: '1°' },
  { value: 5, label: '5°' },
  { value: 15, label: '15°' },
];

const small = 'h-8 flex-1 rounded-lg bg-raised text-xs font-semibold transition-colors hover:bg-accent-soft';

/** Gemeinsamer Wert einer Eigenschaft oder null, wenn die Auswahl gemischt ist. */
function common<T, V>(items: readonly T[], read: (item: T) => V): V | null {
  if (items.length === 0) return null;
  const first = read(items[0]!);
  return items.every((item) => read(item) === first) ? first : null;
}

export function LeftToolbar() {
  const { set } = useKaplaStore.getState();
  const tool = useKaplaStore((s) => s.tool);
  const held = useKaplaStore((s) => s.held);
  const color = useKaplaStore((s) => s.color);
  const tiltAxis = useKaplaStore((s) => s.tiltAxis);
  const angleStep = useKaplaStore((s) => s.angleStep);
  const grid = useKaplaStore((s) => s.grid);
  const magnet = useKaplaStore((s) => s.magnet);
  const collisionMode = useKaplaStore((s) => s.collisionMode);
  const symmetry = useKaplaStore((s) => s.symmetry);
  const carry = useKaplaStore((s) => s.carry);
  const selectionSize = useKaplaStore((s) => s.selection).length;
  const planks = useKaplaStore((s) => s.planks);
  const stock = useKaplaStore((s) => s.stock);
  const measure = useKaplaStore((s) => s.measure);

  const subject = carry?.planks ?? (tool === 'select' ? selectedPlanks() : []);
  const editing = subject.length > 0;
  const orientation = editing ? common(subject, (p) => p.orientation) : held.orientation;
  const angle = editing ? common(subject, (p) => p.rotationY) : held.rotationY;
  const pitch = editing ? common(subject, (p) => p.tilt[0]) : held.tilt[0];
  const roll = editing ? common(subject, (p) => p.tilt[1]) : held.tilt[1];
  const shownColor = editing ? common(subject, (p) => p.color) : color;
  const left = shownColor ? remainingOf(planks, stock, shownColor) : null;
  const tilted = pitch !== 0 || roll !== 0;
  const degrees = (v: number | null) => (v === null ? t('gemischt') : `${formatNumber(v, 2)}°`);

  return (
    <div className="absolute top-16 bottom-3 left-3 z-10 flex items-start gap-2">
      <nav aria-label={t('Werkzeuge')} className="glass flex flex-col gap-1 rounded-2xl p-1.5">
        {TOOLS.map((item) => (
          <IconButton key={item.id} icon={item.icon} label={t(item.label)} shortcut={item.key} size="lg" active={tool === item.id} onClick={() => setTool(item.id)} />
        ))}
      </nav>

      <div className="glass flex max-h-full w-53 flex-col gap-3.5 overflow-y-auto rounded-2xl p-3">
        <h2 className="text-[13px] font-bold">
          {tool === 'measure'
            ? t('Maßband')
            : editing
              ? carry
                ? t('Getragene Steine')
                : selectionSize === 1
                  ? t('Gewählter Stein')
                  : t('{n} gewählte Steine', { n: selectionSize })
              : t('Stein in der Hand')}
        </h2>
        {tool === 'measure' && (
          <p className="text-xs leading-relaxed text-muted">
            {measure.a && measure.b
              ? `${formatCm(measureSpan(measure.a, measure.b).flat)} ${t('cm waagerecht')}`
              : t('Zwei Punkte anklicken. Das Maßband rastet an Kanten und Mitten ein. Alt misst frei.')}
          </p>
        )}

        <div role="group" aria-label={t('Ausrichtung')} className="grid grid-cols-3 gap-1.5">
          {ORIENTATIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={orientation === o.id}
              title={`${t(o.label)} (${o.key})`}
              onClick={() => setOrientation(o.id)}
              className={`flex flex-col items-center gap-0.5 rounded-lg border py-1.5 text-[11px] font-semibold transition-colors ${
                orientation === o.id ? 'border-accent bg-accent-soft' : 'border-transparent bg-raised hover:border-line'
              }`}
            >
              <OrientationIcon orientation={o.id} />
              {t(o.label)}
            </button>
          ))}
        </div>

        <Section title={t('Drehen')} aside={<span className="text-xs font-bold">{degrees(angle)}</span>}>
          <div className="flex gap-1">
            <button type="button" className={small} title={t('90° zurück (Strg+Q)')} onClick={() => rotate(-90)}>
              −90°
            </button>
            <button type="button" className={`${small} flex items-center justify-center`} aria-label={t('Um {n}° zurückdrehen', { n: angleStep })} title={t('Zurückdrehen (Q)')} onClick={() => rotate(-angleStep)}>
              <RotateCw size={15} />
            </button>
            <button type="button" className={`${small} flex items-center justify-center`} aria-label={t('Um {n}° weiterdrehen', { n: angleStep })} title={t('Weiterdrehen (E oder R)')} onClick={() => rotate(angleStep)}>
              <RotateCcw size={15} />
            </button>
            <button type="button" className={small} title={t('90° weiter (Strg+E)')} onClick={() => rotate(90)}>
              +90°
            </button>
          </div>
          <Segmented label={t('Drehschritt')} value={angleStep} options={ANGLE_STEPS} onChange={(angleStep) => set({ angleStep })} />
        </Section>

        <Section
          title={t('Kippen')}
          aside={
            tilted ? (
              <button type="button" onClick={resetTilt} className="rounded px-1 text-[11px] font-semibold text-accent hover:underline">
                {t('Gerade stellen')}
              </button>
            ) : undefined
          }
        >
          <div className="flex gap-1">
            <button type="button" className={small} title={t('Zurückkippen (Umschalt+T)')} onClick={() => tilt(-1)}>
              −{angleStep}°
            </button>
            <span className="flex flex-1 items-center justify-center text-xs font-bold" data-testid="neigung">
              {tiltAxis === 'pitch' ? degrees(pitch === null ? null : signedDeg(pitch)) : degrees(roll === null ? null : signedDeg(roll))}
            </span>
            <button type="button" className={small} title={t('Kippen (T)')} onClick={() => tilt(1)}>
              +{angleStep}°
            </button>
          </div>
          <Segmented
            label={t('Kipprichtung')}
            value={tiltAxis}
            options={[
              { value: 'pitch', label: 'Ende hoch', title: 'Ein Ende hebt sich (K wechselt)' },
              { value: 'roll', label: 'Seite hoch', title: 'Der Stein kippt zur Seite (K wechselt)' },
            ]}
            onChange={(tiltAxis) => set({ tiltAxis })}
          />
        </Section>

        <Section
          title={t('Farbe')}
          aside={
            left === null || !shownColor ? undefined : (
              <span className={`text-[11px] font-bold ${left <= 0 ? 'text-[#c2271c] dark:text-[#ff9b8f]' : 'text-muted'}`} data-testid="vorrat-rest">
                {left <= 0 ? t('aufgebraucht') : t('noch {n}', { n: left })}
              </span>
            )
          }
        >
          <ColorSwatches
            colors={PLANK_COLORS}
            value={shownColor}
            onChange={setColor}
            exhausted={(value) => {
              const free = remainingOf(planks, stock, value);
              return free !== null && free <= 0;
            }}
          />
          {left !== null && left <= 0 && shownColor && (
            <p role="status" className="text-[11px] leading-snug font-semibold text-[#c2271c] dark:text-[#ff9b8f]">
              {exhaustedText(shownColor)}
            </p>
          )}
        </Section>

        <Section title={t('Symmetrie')}>
          <div role="group" aria-label={t('Symmetrie')} className="grid grid-cols-6 gap-0.5 rounded-lg bg-raised p-0.5">
            {SYMMETRY_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                title={`${t(m.hint)} (${t('M wechselt')})`}
                aria-pressed={symmetry === m.id}
                onClick={() => set({ symmetry: m.id })}
                className={`h-7 rounded-md text-[11px] font-semibold transition-colors ${
                  symmetry === m.id ? 'bg-accent text-accent-ink' : 'text-muted hover:text-ink'
                }`}
              >
                {t(m.label)}
              </button>
            ))}
          </div>
        </Section>

        <Section title={t('Einrasten')} aside={<span className="text-[11px] text-muted">{t('1 = 7,8 mm')}</span>}>
          <Segmented
            label={t('Raster')}
            value={grid}
            options={GRID_SIZES.map((g) => ({ value: g as number, label: formatNumber(g, 2) }))}
            onChange={(grid) => set({ grid })}
          />
          <Switch label={t('An Steinen ausrichten')} checked={magnet} onChange={(magnet) => set({ magnet })} />
          <Switch
            label={t('Kollision verhindern')}
            checked={collisionMode === 'block'}
            onChange={(on) => set({ collisionMode: on ? 'block' : 'warn' })}
          />
        </Section>
      </div>
    </div>
  );
}
