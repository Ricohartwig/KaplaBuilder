'use client';

import { formatNumber, t } from '@/lib/i18n';
import { Copy, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { boundsOf, cachedBox, signedDeg } from '@/lib/geometry';
import { NATURAL_COLOR, ORIENTATIONS, PLANK_COLORS, boxesNeeded, formatCm, type KaplaPlank } from '@/lib/kaplaConstants';
import { deleteSelection, duplicateSelection, setStep } from '@/store/editorActions';
import { useKaplaStore, type FloorGrid } from '@/store/useKaplaStore';
import { MAX_WATCHED } from '../StabilityWatch';
import { BuildFileActions } from './BuildFileActions';
import { StockFields } from './StockFields';
import { OrientationIcon } from './OrientationIcon';
import { Kbd, Section, Segmented, Stepper } from './controls';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-0.5 text-xs">
      <span className="text-muted">{label}</span>
      <span className="text-right font-semibold">{children}</span>
    </div>
  );
}

function SelectionCard({ selected }: { selected: KaplaPlank[] }) {
  const bounds = boundsOf(selected.map(cachedBox))!;
  const first = selected[0]!;
  const step = selected.every((p) => p.step === first.step) ? first.step : null;
  const action =
    'flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-raised text-xs font-semibold hover:bg-accent-soft';
  return (
    <Section title={selected.length === 1 ? t('Gewählter Stein') : t('{n} Steine gewählt', { n: selected.length })}>
      {selected.length === 1 && (
        <>
          <Row label={t('Ausrichtung')}>{t(ORIENTATIONS.find((o) => o.id === first.orientation)!.label)}</Row>
          <Row label={t('Drehung')}>{formatNumber(first.rotationY)}°</Row>
          {(first.tilt[0] !== 0 || first.tilt[1] !== 0) && (
            <Row label={t('Neigung längs / quer')}>
              {formatNumber(signedDeg(first.tilt[0]))}° / {formatNumber(signedDeg(first.tilt[1]))}°
            </Row>
          )}
          <Row label={t('Ebene')}>{first.layer}</Row>
        </>
      )}
      <Row label={t('Unterkante')}>{formatCm(bounds.min[1])}{' '}{t('cm')}</Row>
      <Row label={t('Oberkante')}>{formatCm(bounds.max[1])}{' '}{t('cm')}</Row>
      <Row label={t('Bauschritt')}>
        <Stepper label={t('Bauschritt der Auswahl')} value={step} onChange={setStep} />
      </Row>
      <div className="flex gap-1.5 pt-1">
        <button type="button" className={action} title={t('Duplizieren (Strg+D)')} onClick={duplicateSelection}>
          <Copy size={14} />{' '}{t('Duplizieren')}
        </button>
        <button type="button" className={action} title={t('Löschen (Entf)')} onClick={deleteSelection}>
          <Trash2 size={14} />{' '}{t('Löschen')}
        </button>
      </div>
    </Section>
  );
}

function Steadiness() {
  const on = useKaplaStore((s) => s.showWobble && s.stage === 'edit');
  const planks = useKaplaStore((s) => s.planks);
  const stability = useKaplaStore((s) => s.stability);
  if (!on) return null;
  const count = stability?.moved.length ?? 0;
  return (
    <div role="status" data-testid="standfestigkeit">
      <Row label={t('Standfestigkeit')}>
        {planks.length > MAX_WATCHED ? (
          t('zu groß, bitte testen')
        ) : stability?.planks !== planks ? (
          <span className="text-muted">{t('wird geprüft …')}</span>
        ) : count === 0 ? (
          <span className="text-[#23763f] dark:text-[#8fd6a3]">{t('steht fest')}</span>
        ) : (
          <span className="text-[#c2271c] dark:text-[#ff9b8f]">{count === 1 ? t('1 Stein wackelt') : t('{n} Steine wackeln', { n: count })}</span>
        )}
      </Row>
      {stability?.planks === planks && count > 0 && <p className="text-[11px] leading-snug text-muted">{t('Rot: hier fängt es an. Orange: geht mit.')}</p>}
    </div>
  );
}

function Inspector() {
  const planks = useKaplaStore((s) => s.planks);
  const selection = useKaplaStore((s) => s.selection);
  const selected = useMemo(() => {
    const ids = new Set(selection);
    return planks.filter((p) => ids.has(p.id));
  }, [planks, selection]);

  const stats = useMemo(() => {
    const colors = new Map<string, number>();
    const orientations = new Map<string, number>();
    let layers = 0;
    let tilted = 0;
    for (const p of planks) {
      colors.set(p.color, (colors.get(p.color) ?? 0) + 1);
      orientations.set(p.orientation, (orientations.get(p.orientation) ?? 0) + 1);
      layers = Math.max(layers, p.layer);
      if (p.tilt[0] !== 0 || p.tilt[1] !== 0) tilted++;
    }
    return { colors, orientations, layers, tilted, bounds: boundsOf(planks.map(cachedBox)) };
  }, [planks]);

  if (planks.length === 0 || !stats.bounds) {
    return (
      <div className="space-y-3">
        <p className="py-2 text-xs leading-relaxed text-muted">
          {t('Noch kein Stein gesetzt. Fahre mit der Maus auf den Boden und klicke, der erste Stein liegt schon in deiner Hand.')}
        </p>
        <BuildFileActions />
        <Section title={t('Steinvorrat')}>
          <StockFields />
        </Section>
      </div>
    );
  }
  const { min, max } = stats.bounds;
  return (
    <div className="space-y-4">
      {selected.length > 0 && <SelectionCard selected={selected} />}
      <Section title={t('Bauwerk')}>
        <BuildFileActions />
        <Row label={t('Steine')}>{formatNumber(planks.length)}</Row>
        <Row label={t('Breite')}>{formatCm(max[0] - min[0])}{' '}{t('cm')}</Row>
        <Row label={t('Tiefe')}>{formatCm(max[2] - min[2])}{' '}{t('cm')}</Row>
        <Row label={t('Höhe')}>{formatCm(max[1])}{' '}{t('cm')}</Row>
        <Steadiness />
        <Row label={t('Ebenen')}>{stats.layers}</Row>
        <Row label={t('Passt in')}>{boxesNeeded(planks.length).map((b) => t('{n} × {groesse}er Box', { n: b.count, groesse: b.size })).join(' + ')}</Row>
      </Section>
      <Section title={t('Teileliste')}>
        {ORIENTATIONS.filter((o) => stats.orientations.has(o.id)).map((o) => (
          <div key={o.id} className="flex items-center gap-2 text-xs">
            <OrientationIcon orientation={o.id} width={26} />
            <span className="flex-1">{t(o.label)}</span>
            <span className="font-semibold">{stats.orientations.get(o.id)}</span>
          </div>
        ))}
        {stats.tilted > 0 && <Row label={t('davon geneigt')}>{stats.tilted}</Row>}
      </Section>
      <Section title={t('Farben')}>
        {PLANK_COLORS.filter((c) => stats.colors.has(c.value)).map((c) => (
          <div key={c.value} className="flex items-center gap-2 text-xs">
            <span className="size-4 rounded border border-black/20" style={{ backgroundColor: c.value }} />
            <span className="flex-1">{c.value === NATURAL_COLOR ? t('Natur') : t(c.label)}</span>
            <span className="font-semibold">{stats.colors.get(c.value)}</span>
          </div>
        ))}
      </Section>
      <Section title={t('Steinvorrat')}>
        <StockFields />
      </Section>
    </div>
  );
}

const FLOORS: { value: FloorGrid; label: string; title: string }[] = [
  { value: 'kapla', label: 'Kapla', title: 'Feine Linie = Steindicke, kräftige Linie = Steinlänge' },
  { value: 'cm', label: 'cm', title: 'Feine Linie = 1 cm, kräftige Linie = 10 cm' },
  { value: 'none', label: 'Aus', title: 'Kein Bodenraster' },
];

function ViewSettings() {
  const { set } = useKaplaStore.getState();
  const floorGrid = useKaplaStore((s) => s.floorGrid);
  const light = useKaplaStore((s) => s.light);
  const viewMode = useKaplaStore((s) => s.viewMode);
  const activeStep = useKaplaStore((s) => s.activeStep);
  return (
    <div className="space-y-4">
      <Section title={t('Bodenraster')}>
        <Segmented label={t('Bodenraster')} value={floorGrid} options={FLOORS} onChange={(floorGrid) => set({ floorGrid })} />
        <p className="text-[11px] leading-snug text-muted">{t(FLOORS.find((f) => f.value === floorGrid)!.title)}</p>
      </Section>
      <Section title={t('Beleuchtung')} aside={<span className="text-xs font-bold">{Math.round(light * 100)} %</span>}>
        <input
          type="range"
          aria-label={t('Beleuchtung')}
          min={0.4}
          max={1.6}
          step={0.05}
          value={light}
          disabled={viewMode === 'blueprint'}
          onChange={(e) => set({ light: Number(e.target.value) })}
          onPointerUp={(e) => e.currentTarget.blur()}
          className="w-full accent-(--accent) disabled:opacity-40"
        />
        {viewMode === 'blueprint' && <p className="text-[11px] text-muted">{t('Der Bauplan-Modus zeichnet ohne Licht.')}</p>}
      </Section>
      <Section title={t('Aktiver Bauschritt')}>
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] leading-snug text-muted">{t('Neue Steine gehören zu diesem Schritt. „Röntgen“ hebt ihn hervor.')}</p>
          <Stepper label={t('Aktiver Bauschritt')} value={activeStep} onChange={(activeStep) => set({ activeStep })} />
        </div>
      </Section>
      <Section title={t('Kamera')}>
        <Row label={t('Drehen')}>
          <Kbd>{t('Rechtsklick')}</Kbd>
        </Row>
        <Row label={t('Schwenken')}>
          <Kbd>{t('Mittelklick')}</Kbd>
        </Row>
        <Row label={t('Zoomen')}>
          <Kbd>{t('Mausrad')}</Kbd>
        </Row>
      </Section>
    </div>
  );
}

const TABS = [
  { id: 'inspector', label: 'Inspektor' },
  { id: 'view', label: 'Ansicht' },
] as const;

export function RightPanel() {
  const open = useKaplaStore((s) => s.panelOpen);
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('inspector');
  if (!open) return null;
  return (
    <aside className="glass rise absolute top-16 right-3 z-10 flex max-h-[calc(100%-7.5rem)] w-64 flex-col rounded-2xl">
      <div role="tablist" aria-label={t('Bereich')} className="flex gap-4 border-b border-line px-3">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`reiter-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls="reiter-inhalt"
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => setTab(item.id)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              // Die Pfeile gehören hier den Reitern, nicht dem Stein.
              e.preventDefault();
              const other = TABS[(TABS.indexOf(item) + 1) % TABS.length]!;
              setTab(other.id);
              document.getElementById(`reiter-${other.id}`)?.focus();
            }}
            className={`-mb-px border-b-2 py-2.5 text-xs font-bold ${
              tab === item.id ? 'border-accent' : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            {t(item.label)}
          </button>
        ))}
      </div>
      <div id="reiter-inhalt" role="tabpanel" aria-labelledby={`reiter-${tab}`} className="overflow-y-auto p-3">
        {tab === 'inspector' ? <Inspector /> : <ViewSettings />}
      </div>
    </aside>
  );
}
