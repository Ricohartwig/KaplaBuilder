'use client';

import { t } from '@/lib/i18n';
import { Check, CircleAlert, CircleDashed, Cloud, CloudOff, LoaderCircle } from 'lucide-react';
import { downloadBuild } from '@/lib/buildFile';
import { useAccount, type SyncState } from '@/store/account';
import { retrySave } from '@/store/projectSession';
import { useKaplaStore, type SaveStatus as Status } from '@/store/useKaplaStore';

const LOOK: Record<Status, { icon: typeof Check; text: string; title: string }> = {
  new: { icon: CircleDashed, text: 'Noch leer', title: 'Wird ab der ersten Änderung automatisch gespeichert' },
  saving: { icon: LoaderCircle, text: 'Speichert …', title: 'Speichert …' },
  saved: { icon: Check, text: 'Gespeichert', title: 'In diesem Browser gespeichert' },
  error: { icon: CircleAlert, text: 'Nicht gespeichert', title: 'Das Speichern ist fehlgeschlagen' },
};

/** Angemeldet sagt die Anzeige, ob das Bauwerk schon im Konto liegt. */
const CLOUD: Record<SyncState, { icon: typeof Check; text: string; title: string }> = {
  waiting: { icon: Check, text: 'Gespeichert', title: 'In diesem Browser gespeichert, wird gleich ins Konto übertragen' },
  syncing: { icon: Check, text: 'Gespeichert', title: 'Wird ins Konto übertragen' },
  synced: { icon: Cloud, text: 'Im Konto', title: 'In deinem Konto gespeichert, auf allen Geräten verfügbar' },
  offline: { icon: CloudOff, text: 'Nur hier', title: 'In diesem Browser gespeichert. Das Konto ist gerade nicht erreichbar, es wird später übertragen' },
  full: { icon: CloudOff, text: 'Nur hier', title: 'Dein Konto ist voll. Lösche alte Bauwerke, um weitere zu übertragen' },
};

/** Kleine Anzeige neben dem Projektnamen. */
export function SaveStatus() {
  const status = useKaplaStore((s) => s.saveStatus);
  const filled = useKaplaStore((s) => s.planks.length > 0);
  const sync = useAccount((s) => (s.status === 'in' ? s.sync : null));
  if (!status) return null;
  const look = status === 'saved' && sync ? CLOUD[sync] : LOOK[status];
  const { icon: Glyph, title } = look;
  const text = status === 'new' && filled ? t('Unverändert') : t(look.text);
  return (
    <span
      role="status"
      data-testid="speicherstatus"
      data-status={status}
      title={t(title)}
      className={`flex shrink-0 items-center gap-1 px-1 text-[11px] max-[560px]:px-0 font-semibold ${status === 'error' ? 'text-[#c2271c] dark:text-[#ff9b8f]' : 'text-muted'}`}
    >
      <Glyph size={14} strokeWidth={2.2} aria-hidden className={status === 'saving' ? 'animate-spin motion-reduce:animate-none' : ''} />
      <span className="w-21 whitespace-nowrap max-[1239px]:sr-only">{text}</span>
    </span>
  );
}

/** Deutliche Warnung, solange Änderungen nur noch im Fenster stehen. */
export function SaveWarning() {
  const failed = useKaplaStore((s) => s.saveStatus === 'error');
  if (!failed) return null;
  const button = 'h-9 flex-1 rounded-lg px-3 text-xs font-bold whitespace-nowrap';
  return (
    <div
      role="alert"
      className="rise absolute top-16 left-1/2 z-20 w-[min(440px,94vw)] -translate-x-1/2 rounded-2xl border border-[#c2271c] bg-(--stage) p-4 shadow-2xl"
    >
      <p className="text-sm font-bold">{t('Dein Bauwerk ist nicht gespeichert')}</p>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        {t('Der Speicher dieses Browsers ist voll oder gesperrt. Sichere das Bauwerk als Datei oder lösche alte Projekte, bevor du das Fenster schließt.')}
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className={`${button} bg-accent text-accent-ink`}
          onClick={() => {
            const { projectName, planks } = useKaplaStore.getState();
            downloadBuild(projectName, planks);
          }}
        >
          {t('Als Datei sichern')}
        </button>
        <button type="button" className={`${button} bg-raised`} onClick={retrySave}>
          {t('Erneut versuchen')}
        </button>
      </div>
    </div>
  );
}
