'use client';

import { formatNumber, t } from '@/lib/i18n';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { createTestScene } from '@/lib/testScene';
import { adoptLegacyProject, listProjects, readProject, STORAGE_KEY } from '@/lib/projects';
import { lastStep } from '@/lib/stepPlanner';
import { getTemplate } from '@/lib/templates';
import { readCode, togetherAvailable } from '@/lib/together/wire';
import { joinRoom, roomAccepted, roomProject, useTogether } from '@/store/together';
import { closeProject, openDraft, openProject } from '@/store/projectSession';
import { loadSettings, useKaplaStore } from '@/store/useKaplaStore';
import type { PerformanceReport } from './canvas/PerformanceProbe';
import { StabilityWatch } from './StabilityWatch';
import { Announcer } from './ui/Announcer';
import { ClearConfirm } from './ui/ClearConfirm';
import { TogetherDialog, TogetherStatus } from './ui/Together';
import { ImageDialog } from './ui/ImageDialog';
import { HintBar } from './ui/HintBar';
import { WalkHud } from './ui/WalkHud';
import { LeftToolbar } from './ui/LeftToolbar';
import { SimulationBar } from './ui/SimulationBar';
import { TimelineBar } from './ui/TimelineBar';
import { RightPanel } from './ui/RightPanel';
import { SaveWarning } from './ui/SaveStatus';
import { Sound } from './ui/Sound';
import { ShortcutsModal } from './ui/ShortcutsModal';
import { Toast } from './ui/Toast';
import { TopBar } from './ui/TopBar';
import { useShortcuts } from './ui/useShortcuts';

const BlueprintModal = dynamic(() => import('./pdf/BlueprintModal').then((m) => m.BlueprintModal), { ssr: false });
const KaplaScene = dynamic(() => import('./canvas/KaplaScene'), { ssr: false });

type Stage = { state: 'loading' } | { state: 'unsupported' } | { state: 'ready'; debug: boolean };

function supportsWebGL(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

const roomCode = () => (togetherAvailable && window.location.hash.startsWith('#zusammen=') ? readCode(window.location.hash) : null);

/** Öffnet, was die Adresse nennt, sonst das zuletzt geänderte Bauwerk. */
function openFromAddress(params: URLSearchParams) {
  const code = roomCode();
  if (code) {
    // Eine Einladung beginnt immer auf einem leeren Platz, damit kein eigenes Bauwerk dazwischengerät.
    const known = roomProject(code);
    const project = known ? readProject(known) : null;
    if (project) openProject(project);
    else openDraft();
    return;
  }
  const id = params.get('projekt');
  const template = getTemplate(params.get('vorlage') ?? '');
  const project = id ? readProject(id) : params.has('neu') || template ? null : listProjects()[0];
  if (project) openProject(project);
  else if (template) openDraft(t(template.name), template.planks, lastStep(template.planks));
  else openDraft();
  if (id && !project) useKaplaStore.getState().notify(t('Dieses Bauwerk gibt es in diesem Browser nicht'));
}

async function start(isActive: () => boolean): Promise<Stage> {
  const params = new URLSearchParams(window.location.search);
  const testCount = Number(params.get('testszene'));
  if (testCount > 0) {
    // Eigener Speicherplatz, damit die Testszene nie das echte Projekt überschreibt.
    useKaplaStore.persist.setOptions({ name: 'kaplastudio-testszene' });
    closeProject();
    await loadSettings();
    useKaplaStore.setState({
      planks: createTestScene(Math.min(5000, Math.round(testCount))),
      projectName: 'Testszene',
      projectId: null,
      saveStatus: null,
    });
    useKaplaStore.temporal.getState().clear();
  } else {
    // Nach einer Testszene wieder die echten Einstellungen laden, nicht deren eigenen Speicher.
    useKaplaStore.persist.setOptions({ name: STORAGE_KEY });
    adoptLegacyProject();
    await loadSettings();
    if (isActive()) openFromAddress(params);
  }
  if (!supportsWebGL()) return { state: 'unsupported' };
  // Die Seite kann ohne Neuladen zurückkommen. Dann darf keine alte Schritt- oder Explosionsansicht bleiben.
  useKaplaStore.setState({
    stage: 'edit',
    shownStep: 1,
    explosion: 0,
    spread: 0,
    selection: [],
    carry: null,
    planOpen: false,
    imageOpen: false,
    clearDialogOpen: false,
    walkMode: false,
  });
  // Fertige Bauwerke, auch die Vorlagen, sollen ganz ins Bild passen.
  // In den Welten stellt die Kamera Platz und Umgebung selbst ein.
  const { planks, backdrop, view } = useKaplaStore.getState();
  if (planks.length > 0 && backdrop === 'studio') view('iso');
  return { state: 'ready', debug: params.has('debug') };
}

function DebugPanel({ report }: { report: PerformanceReport | null }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="glass absolute right-3 bottom-3 z-20 w-60 space-y-1 rounded-xl p-3 text-xs">
      <button
        type="button"
        disabled={busy}
        className="h-8 w-full rounded-lg bg-accent font-semibold text-accent-ink disabled:opacity-50"
        onClick={() => {
          setBusy(true);
          void window.kaplaMessung?.(5).finally(() => setBusy(false));
        }}
      >
        {busy ? t('Misst …') : t('5 Sekunden messen')}
      </button>
      {report && (
        <p className="leading-relaxed" data-testid="messung">
          {formatNumber(report.averageFps)}{' '}{t('Bilder/s, Median')}{' '}{formatNumber(report.medianMs)}{' '}{t('ms, p95')}{' '}
          {formatNumber(report.p95Ms)}{' '}{t('ms')}
          <br />
          {t('CPU je Bild')}{' '}{formatNumber(report.submitMs)}{' '}{t('ms,')}{' '}{report.drawCalls}{' '}{t('Draw Calls,')}{' '}
          {formatNumber(report.triangles)}{' '}{t('Dreiecke')}
          <br />
          <span className="text-muted">{report.renderer}</span>
        </p>
      )}
    </div>
  );
}

export function Editor() {
  const [stage, setStage] = useState<Stage>({ state: 'loading' });
  const [report, setReport] = useState<PerformanceReport | null>(null);
  const planOpen = useKaplaStore((s) => s.planOpen);
  const imageOpen = useKaplaStore((s) => s.imageOpen);
  const togetherOpen = useTogether((s) => s.dialogOpen);
  const mode = useKaplaStore((s) => s.stage);
  const splitView = useKaplaStore((s) => s.splitView) && mode !== 'sim';
  const walkMode = useKaplaStore((s) => s.walkMode);
  const theme = useKaplaStore((s) => s.theme);
  useShortcuts();

  useEffect(() => {
    let active = true;
    // Vorher lesen: Das Öffnen eines Bauwerks schreibt die Adresse neu.
    const code = roomCode();
    if (code && !roomAccepted(code)) {
      window.location.replace(`/zusammen#${code}`);
      return;
    }
    void start(() => active).then((next) => {
      if (!active) return;
      setStage(next);
      if (code && next.state === 'ready') void joinRoom(code);
    });
    return () => {
      active = false;
      closeProject();
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  if (stage.state !== 'ready') {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-3 p-8 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element -- statisches SVG, Bildoptimierung bringt nichts */}
        <img src="/icon.svg" alt="" width={52} height={52} />
        <p className="max-w-sm text-sm font-medium">
          {stage.state === 'loading'
            ? t('Der Bauplatz wird vorbereitet …')
            : t('Dein Browser zeigt keine 3D-Grafik an. Bitte schalte die Hardwarebeschleunigung ein oder nutze einen aktuellen Chrome, Edge, Firefox oder Safari.')}
        </p>
      </main>
    );
  }

  return (
    <main className="relative h-dvh w-full overflow-hidden">
      <h1 className="sr-only">KaplaStudio 3D</h1>
      <div className="absolute inset-0">
        {splitView ? (
          <div className="grid size-full grid-cols-2">
            <div className="relative min-w-0 border-r border-line">
              <p className="pointer-events-none absolute top-16 left-1/2 z-10 -translate-x-1/2 rounded-full bg-(--panel) px-3 py-1 text-xs font-semibold text-ink">
                {t('Von vorn')}
              </p>
              <KaplaScene lock="front" />
            </div>
            <div className="relative min-w-0">
              <p className="pointer-events-none absolute top-16 left-1/2 z-10 -translate-x-1/2 rounded-full bg-(--panel) px-3 py-1 text-xs font-semibold text-ink">
                {t('Von oben')}
              </p>
              <KaplaScene lock="top" simulate={false} onReport={stage.debug ? setReport : undefined} />
            </div>
          </div>
        ) : (
          <KaplaScene onReport={stage.debug ? setReport : undefined} />
        )}
      </div>
      <Sound place="editor" />
      <TopBar />
      <SaveWarning />
      {mode === 'edit' && (
        <>
          {!walkMode && <LeftToolbar />}
          {!walkMode && <RightPanel />}
          <WalkHud />
          <HintBar />
        </>
      )}
      {mode === 'steps' && <TimelineBar />}
      {mode === 'sim' && <SimulationBar />}
      <Toast />
      <Announcer />
      {stage.debug && <DebugPanel report={report} />}
      <ClearConfirm />
      <ShortcutsModal />
      {planOpen && <BlueprintModal />}
      {imageOpen && <ImageDialog />}
      {togetherOpen && <TogetherDialog />}
      <TogetherStatus />
      <StabilityWatch />
    </main>
  );
}
