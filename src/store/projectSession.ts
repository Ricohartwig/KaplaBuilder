import { t } from '@/lib/i18n';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { withLayers } from '@/lib/layers';
import {
  cleanName,
  createProjectId,
  currentAccount,
  DEFAULT_NAME,
  nextVersion,
  ownership,
  PROJECT_PREFIX,
  readProject,
  readStoredProject,
  subscribeProjects,
  writeProject,
  type Project,
} from '@/lib/projects';
import { useKaplaStore } from './useKaplaStore';

const WRITE_DELAY = 300;

interface Content {
  planks: KaplaPlank[];
  projectName: string;
  activeStep: number;
}

/** Zuletzt gespeicherter Stand. Ohne offenes Projekt wird nichts gespeichert, etwa in der Testszene. */
let saved: Content | null = null;
/** Version, die dieses Fenster zuletzt gelesen oder geschrieben hat */
let version = 0;
/** Konto des offenen Bauwerks. Bleibt gemerkt, auch wenn der Eintrag beim Abmelden schon weg ist. */
let owner: string | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Beim gemeinsamen Bauen zählt der Stand der Gruppe, nicht der eines anderen Fensters oder Geräts. */
let shared = false;
let leaveShared: () => void = () => {};
export function shareProject(onOpen: (() => void) | null): void {
  shared = onOpen !== null;
  leaveShared = onOpen ?? (() => {});
}

const content = (): Content => {
  const { planks, projectName, activeStep } = useKaplaStore.getState();
  return { planks, projectName, activeStep };
};

function open(name: string, planks: KaplaPlank[], activeStep: number, id: string | null) {
  flushProject();
  // Wer etwas anderes öffnet, verlässt den gemeinsamen Bauplatz. Sonst verschwände das Bauwerk bei allen.
  leaveShared();
  saved = null;
  owner = undefined;
  useKaplaStore.setState({
    planks: withLayers(planks),
    projectName: name,
    activeStep,
    projectId: id,
    saveStatus: id ? 'saved' : 'new',
    selection: [],
    carry: null,
    measure: { a: null, b: null },
    stepCheck: null,
  });
  // Das Öffnen selbst ist kein Schritt, den man rückgängig machen kann.
  useKaplaStore.temporal.getState().clear();
  saved = content();
  showAddress(id);
}

/** Die Adresse nennt das Projekt. So öffnet Neuladen dasselbe Bauwerk, auch bei mehreren Fenstern. */
function showAddress(id: string | null) {
  if (typeof window === 'undefined' || !id || window.location.pathname !== '/bauen') return;
  const debug = new URLSearchParams(window.location.search).has('debug') ? '&debug' : '';
  window.history.replaceState(null, '', `/bauen?projekt=${encodeURIComponent(id)}${debug}${shared ? window.location.hash : ''}`);
}

export function openProject(p: Project) {
  open(p.name, p.planks, p.activeStep, p.id);
  owner = p.owner;
  version = p.updatedAt;
}

/** Leeres Bauwerk oder Vorlage. Ein Projekt wird daraus erst mit der ersten Änderung. */
export const openDraft = (name = t(DEFAULT_NAME), planks: KaplaPlank[] = [], activeStep = 1) => open(name, planks, activeStep, null);

function save() {
  clearTimeout(timer);
  timer = undefined;
  if (!saved) return;
  const now = content();
  const id = useKaplaStore.getState().projectId ?? createProjectId();
  const before = readStoredProject(id);
  const updatedAt = nextVersion(before?.updatedAt ?? version);
  // Ein Bauwerk des Kontos wird nie zu einem ohne Konto, sonst sähe es jeder an diesem Gerät.
  const belongsTo = before ? before.owner : (owner ?? ownership().owner);
  try {
    writeProject({
      ...before,
      ...(belongsTo !== undefined && { owner: belongsTo }),
      id,
      name: cleanName(now.projectName),
      planks: now.planks,
      activeStep: now.activeStep,
      updatedAt,
    });
  } catch (error) {
    console.warn('KaplaStudio: Speichern im Browser fehlgeschlagen.', error);
    useKaplaStore.setState({ saveStatus: 'error' });
    return;
  }
  saved = now;
  version = updatedAt;
  owner = belongsTo;
  useKaplaStore.setState({ projectId: id, saveStatus: 'saved' });
  showAddress(id);
}

/** Schreibt eine wartende Änderung sofort. */
export function flushProject(): void {
  if (timer !== undefined) save();
}

export const retrySave = save;

const isOpen = (id: string) => saved !== null && useKaplaStore.getState().projectId === id;

/** Ein anderes Gerät war schneller: den neuen Stand zeigen. */
export function showNewerVersion(project: Project): void {
  if (!isOpen(project.id)) return;
  if (shared) {
    clearTimeout(timer);
    timer = setTimeout(save, WRITE_DELAY);
    return;
  }
  openProject(project);
  useKaplaStore.getState().notify(t('Auf einem anderen Gerät geändert'));
}

/** Beide Geräte haben geändert: Hier geht es in der eigenen Kopie weiter. */
export function continueInCopy(id: string, copy: Project): void {
  if (!isOpen(id)) return;
  if (shared) {
    version = copy.updatedAt;
    owner = copy.owner;
    useKaplaStore.setState({ projectId: copy.id });
    showAddress(copy.id);
    return;
  }
  openProject(copy);
  useKaplaStore.getState().notify(t('Auch woanders geändert. Du baust in einer Kopie weiter'));
}

/** Woanders gelöscht. Was auf dem Bildschirm steht, bleibt und wird mit der nächsten Änderung neu gespeichert. */
export function detachProject(id: string): void {
  if (!isOpen(id)) return;
  useKaplaStore.setState({ projectId: null, saveStatus: 'new' });
  useKaplaStore.getState().notify(t('Auf einem anderen Gerät gelöscht'));
}

/**
 * Nach dem Abmelden darf kein Fenster das Bauwerk des Kontos weiter zeigen. Eine offene Änderung wird noch
 * gesichert, sie bleibt verborgen und wird nach der nächsten Anmeldung übertragen.
 */
export function hidePrivateProject(): void {
  const { projectId } = useKaplaStore.getState();
  if (!saved) return;
  // Ein anderswo gelöschtes Bauwerk hat hier keine Nummer mehr, gehört aber weiter zum Konto.
  if (projectId !== null) owner = readStoredProject(projectId)?.owner ?? owner;
  if (owner === undefined || owner === currentAccount()) return;
  flushProject();
  clearTimeout(timer);
  timer = undefined;
  useKaplaStore.setState({ stage: 'edit', walkMode: false, planOpen: false, imageOpen: false, tool: 'build', explosion: 0, spread: 0 });
  openDraft();
  if (typeof window !== 'undefined') window.history.replaceState(null, '', '/bauen?neu');
  useKaplaStore.getState().notify(t('Abgemeldet. Das Bauwerk liegt in deinem Konto'));
}

/** Beendet das offene Projekt, etwa beim Verlassen des Editors. */
export function closeProject(): void {
  flushProject();
  leaveShared();
  saved = null;
  if (owner === undefined) return;
  // Was zu einem Konto gehört, bleibt nicht im Speicher der Seite liegen.
  owner = undefined;
  useKaplaStore.setState({ planks: [], projectId: null, saveStatus: null, stepCheck: null, selection: [], carry: null });
  useKaplaStore.temporal.getState().clear();
}

useKaplaStore.subscribe((s, before) => {
  if (!saved) return;
  if (s.planks === before.planks && s.projectName === before.projectName && s.activeStep === before.activeStep) return;
  const sameBuild = s.planks === saved.planks && s.projectName === saved.projectName;
  // Eine nur angesehene Vorlage soll die Projektliste nicht füllen.
  if (sameBuild && (s.projectId === null || s.activeStep === saved.activeStep)) {
    clearTimeout(timer);
    timer = undefined;
    if (s.saveStatus === 'saving') useKaplaStore.setState({ saveStatus: s.projectId ? 'saved' : 'new' });
    return;
  }
  clearTimeout(timer);
  timer = setTimeout(save, WRITE_DELAY);
  // Nach einem Fehler bleibt die Warnung stehen, bis das Speichern wieder gelingt.
  if (s.saveStatus !== 'saving' && s.saveStatus !== 'error') useKaplaStore.setState({ saveStatus: 'saving' });
});

if (typeof window !== 'undefined') {
  // Erst nach dem laufenden Speichern, das diese Meldung selbst auslösen kann.
  subscribeProjects(() => queueMicrotask(hidePrivateProject));
  // Eine aus dem Verlauf zurückgeholte Seite hat die Abmeldung nicht mitbekommen.
  window.addEventListener('pageshow', hidePrivateProject);
  window.addEventListener('pagehide', flushProject);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushProject();
    else hidePrivateProject();
  });
  window.addEventListener('beforeunload', (e) => {
    if (saved && useKaplaStore.getState().saveStatus === 'error') e.preventDefault();
  });
  // Dasselbe Bauwerk in einem zweiten Fenster: den neueren Stand übernehmen, statt ihn zu überschreiben.
  window.addEventListener('storage', (e) => {
    const { projectId, notify } = useKaplaStore.getState();
    if (!saved || shared || !projectId || timer !== undefined || e.key !== PROJECT_PREFIX + projectId || e.newValue === null) return;
    const project = readProject(projectId);
    // Der Abgleich mit der Cloud schreibt auch, ohne dass sich am Bauwerk etwas ändert.
    if (!project || project.updatedAt === version) return;
    openProject(project);
    notify(t('In einem anderen Fenster geändert'));
  });
}
