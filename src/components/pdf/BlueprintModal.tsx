'use client';

import { count, formatNumber, t } from '@/lib/i18n';
import { Download, FileText, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PlanStyle } from '@/lib/pdf/StepRenderer';
import { MAX_PICTURES, missingStones, planPictures } from '@/lib/pdf/plan';
import { checkSteps } from '@/lib/physics';
import { findProblems, lastStep, planSteps } from '@/lib/stepPlanner';
import { colorLabel } from '@/lib/stock';
import { useKaplaStore } from '@/store/useKaplaStore';
import { StockFields } from '../ui/StockFields';
import { IconButton, Section, Segmented, Stepper, Switch } from '../ui/controls';
import { createPlan, templateFits, type PlanLayout } from './pdfExporter';

const LAYOUTS: { value: PlanLayout; label: string; title: string }[] = [
  { value: 'kids', label: 'Kinder', title: 'Ein großes Bild pro Seite, kaum Text' },
  { value: 'two', label: '2 pro Seite', title: 'Zwei Schritte pro Seite' },
  { value: 'four', label: '4 pro Seite', title: 'Vier Schritte pro Seite' },
];
const STYLES: { value: PlanStyle; label: string; title: string }[] = [
  { value: 'color', label: 'Farbig', title: 'Klare Farben mit schwarzen Kanten' },
  { value: 'wood', label: 'Holz', title: 'Neue Steine mit Holzmaserung' },
  { value: 'print', label: 'Tinte sparen', title: 'Schwarz-weiß' },
];
const field = 'w-full rounded-lg border border-line bg-raised px-2.5 py-1.5 text-xs font-medium select-text focus:border-accent focus:outline-none';

export function BlueprintModal() {
  const { set, notify } = useKaplaStore.getState();
  const planks = useKaplaStore((s) => s.planks);
  const projectName = useKaplaStore((s) => s.projectName);
  const plan = useKaplaStore((s) => s.plan);
  const stock = useKaplaStore((s) => s.stock);
  const maxPerStep = useKaplaStore((s) => s.maxPerStep);
  const stepCheck = useKaplaStore((s) => s.stepCheck);
  const dialog = useRef<HTMLDialogElement>(null);
  const running = useRef(0);
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; size: number; key: string } | null>(null);

  const change = (patch: Partial<typeof plan>) => set({ plan: { ...plan, ...patch } });
  const close = () => set({ planOpen: false });

  useEffect(() => {
    const d = dialog.current;
    const runs = running;
    if (d && !d.open) d.showModal();
    return () => {
      runs.current++;
    };
  }, []);
  useEffect(() => () => void (result && URL.revokeObjectURL(result.url)), [result]);

  const problems = useMemo(() => findProblems(planks), [planks]);
  const missing = useMemo(() => missingStones(planks, stock), [planks, stock]);
  const pictures = useMemo(() => planPictures(planks).length, [planks]);
  const tooMany = pictures > MAX_PICTURES;
  const tooWide = useMemo(() => !templateFits(planks), [planks]);
  const wobbling = stepCheck?.planks === planks ? stepCheck.wobbling : null;
  const total = lastStep(planks);
  const key = JSON.stringify([projectName, plan, planks]);
  const stale = result !== null && result.key !== key;

  const replan = (max: number) => {
    // Ein laufender Export gehört noch zur alten Einteilung und darf danach nicht als aktuell gelten.
    running.current++;
    setProgress(null);
    set({ maxPerStep: max });
    useKaplaStore.getState().putPlanks(planSteps(useKaplaStore.getState().planks, max));
    setResult(null);
  };

  const create = async () => {
    const run = ++running.current;
    const alive = () => running.current === run;
    try {
      let hold = wobbling;
      if (plan.check && !hold) {
        hold = await checkSteps(planks, (done, all) => {
          if (alive()) setProgress(t('Prüft Schritt {n} von {alle}', { n: Math.min(done + 1, all), alle: all }));
          return alive();
        });
        if (!hold) return;
        set({ stepCheck: { planks, wobbling: hold } });
      }
      const blob = await createPlan(
        planks,
        { ...plan, title: projectName, hold: new Set(plan.check ? hold?.keys() : []) },
        (done, all) => {
          if (alive()) setProgress(t('Zeichnet Bild {n} von {alle}', { n: Math.min(done + 1, all), alle: all }));
          return alive();
        },
      );
      if (blob && alive() && useKaplaStore.getState().planks === planks) setResult({ url: URL.createObjectURL(blob), size: blob.size, key });
    } catch (error) {
      console.error(error);
      notify(t('Der Bauplan ließ sich nicht erstellen'));
    }
    if (alive()) setProgress(null);
  };

  const warnings = [
    tooMany && t('Das ergäbe {n} Bilder, mehr als {grenze} gehen nicht. Erhöhe die Steine pro Schritt.', { n: formatNumber(pictures), grenze: formatNumber(MAX_PICTURES) }),
    tooWide && plan.template && t('Für einen Legebogen ist die erste Lage zu groß. Er fehlt im Plan.'),
    problems.floating.length > 0 && `${count(problems.floating.length, 'Stein schwebt in der Luft', 'Steine schweben in der Luft')}.`,
    problems.colliding.length > 0 && `${count(problems.colliding.length, 'Stein steckt in anderen', 'Steine stecken in anderen')}.`,
    wobbling?.has(total) && t('Das fertige Bauwerk hält nicht von allein.'),
    wobbling && wobbling.size > 0 && !wobbling.has(total) && t('Bei Schritt {schritte} muss jemand festhalten. Das steht auch im Plan.', { schritte: [...wobbling.keys()].join(', ') }),
    ...missing.map((m) => t('Es fehlen {n} × {farbe}.', { n: m.missing, farbe: colorLabel(m.color) })),
  ].filter((w): w is string => typeof w === 'string');

  return (
    <dialog
      ref={dialog}
      onClose={close}
      aria-labelledby="bauplan-titel"
      className="m-auto h-[min(860px,94vh)] w-[min(1080px,96vw)] rounded-2xl border border-line bg-(--stage) p-0 text-ink shadow-2xl backdrop:bg-black/45"
    >
      <div className="flex h-full">
        <div className="flex w-80 shrink-0 flex-col gap-4 overflow-y-auto border-r border-line p-5">
          <div className="flex items-center justify-between">
            <h2 id="bauplan-titel" className="text-lg font-bold">
              {t('Bauplan')}
            </h2>
            <IconButton icon={X} label={t('Schließen')} shortcut="Esc" onClick={close} />
          </div>
          <Section title={t('Titel')}>
            <input type="text" aria-label={t('Titel')} className={field} maxLength={60} value={projectName} onChange={(e) => set({ projectName: e.target.value })} />
          </Section>
          <Section title={t('Entworfen von')}>
            <input type="text" aria-label={t('Entworfen von')} className={field} maxLength={60} value={plan.author} onChange={(e) => change({ author: e.target.value })} />
          </Section>
          <Section title={t('Beschreibung')}>
            <textarea aria-label={t('Beschreibung')} className={`${field} resize-none`} rows={2} maxLength={240} value={plan.description} onChange={(e) => change({ description: e.target.value })} />
          </Section>
          <Section title={t('Seiten')}>
            <Segmented label={t('Seiten')} value={plan.layout} options={LAYOUTS} onChange={(layout) => change({ layout })} />
          </Section>
          <Section title={t('Aussehen')}>
            <Segmented label={t('Aussehen')} value={plan.style} options={STYLES} onChange={(style) => change({ style })} />
          </Section>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium">
              {t('Steine pro Schritt, höchstens')}
              <Stepper label={t('Steine pro Schritt')} value={maxPerStep} onChange={replan} />
            </div>
            <Switch label={t('Legebogen in Originalgröße')} checked={plan.template} onChange={(template) => change({ template })} />
            <Switch label={t('Vorher prüfen, ob alles hält')} checked={plan.check} onChange={(check) => change({ check })} />
          </div>
          <details className="text-xs">
            <summary className="cursor-pointer font-semibold">{t('Unser Steinvorrat')}</summary>
            <div className="mt-1.5">
              <StockFields compact />
            </div>
          </details>
          {warnings.length > 0 && (
            <ul role="alert" className="space-y-1 rounded-lg bg-[#c2271c]/10 p-2.5 text-xs font-semibold text-[#a81f15] dark:text-[#ff9b8f]">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <div className="mt-auto space-y-2">
            <p className="text-[11px] text-muted">
              {count(planks.length, 'Stein', 'Steine')}, {count(total, 'Schritt', 'Schritte')}, {count(pictures, 'Bild', 'Bilder')}
            </p>
            <button
              type="button"
              disabled={progress !== null || tooMany}
              onClick={() => void create()}
              className={`flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold disabled:opacity-60 ${result && !stale ? 'bg-raised' : 'bg-accent text-accent-ink'}`}
            >
              <FileText size={16} aria-hidden /> {progress ?? (result ? t('Neu erstellen') : t('Bauplan erstellen'))}
            </button>
            {result && progress === null && (
              <a
                href={result.url}
                download={`${projectName.replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim() || t('Bauplan')}.pdf`}
                className={`flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold ${stale ? 'bg-raised' : 'bg-accent text-accent-ink'}`}
              >
                <Download size={16} aria-hidden />{' '}{t('PDF speichern')} ({formatNumber(result.size / 1e6)} MB)
              </a>
            )}
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center bg-black/10">
          {result ? (
            <iframe title={t('Vorschau des Bauplans')} src={result.url} className="size-full" />
          ) : (
            <p className="max-w-64 text-center text-sm text-muted">{t('Klicke auf „Bauplan erstellen“. Hier siehst du dann genau das, was gedruckt wird.')}</p>
          )}
        </div>
      </div>
    </dialog>
  );
}
