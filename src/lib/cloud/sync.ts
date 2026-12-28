import { t } from '@/lib/i18n';
import type { KaplaPlank } from '../kaplaConstants';
import {
  cleanName,
  clearDeletion,
  createProjectId,
  currentAccount,
  forgetProject,
  listDeletions,
  listProjects,
  markSynced,
  nextVersion,
  readProject,
  writeProject,
  type Project,
} from '../projects';

export interface RemoteInfo {
  id: string;
  changedAt: number;
  deleted: boolean;
}

export interface RemoteProject extends RemoteInfo {
  name: string;
  planks: KaplaPlank[];
  activeStep: number;
}

/** Zugriff auf die Bauwerke des Kontos. Eine Schnittstelle, damit sich der Abgleich ohne Netz testen lässt. */
export interface Remote {
  list(): Promise<RemoteInfo[]>;
  load(id: string): Promise<RemoteProject | null>;
  /** false, wenn es das Bauwerk schon gibt */
  insert(project: RemoteProject): Promise<boolean>;
  /** Ändert nur, wenn die Cloud noch bei `base` steht. Sonst false. */
  update(project: RemoteProject, base: number): Promise<boolean>;
}

export interface SyncHooks {
  /** Schreibt wartende Änderungen des Editors, bevor über eine Fassung entschieden wird. */
  flush(): void;
  replaced(project: Project): void;
  copied(id: string, copy: Project): void;
  removed(id: string): void;
}

const outgoing = (p: Project): RemoteProject => ({
  id: p.id,
  name: p.name,
  planks: p.planks,
  activeStep: p.activeStep,
  changedAt: p.updatedAt,
  deleted: false,
});

/**
 * Gleicht dieses Gerät mit der Cloud ab. Verglichen werden Versionsnummern, nie Uhrzeiten.
 * Wurde ein Bauwerk an zwei Orten geändert, bleiben beide Fassungen erhalten.
 */
export async function syncProjects(remote: Remote, owner: string, hooks: SyncHooks): Promise<void> {
  hooks.flush();
  // Meldet sich jemand in einem anderen Fenster ab, darf dieser Abgleich nichts mehr in den Browser schreiben.
  const left = () => currentAccount() !== owner;
  const infos = new Map((await remote.list()).map((info) => [info.id, info]));
  if (left()) return;

  for (const { id, synced } of listDeletions(owner)) {
    const info = infos.get(id);
    // Wer woanders weitergebaut hat, soll das nicht verlieren. Dann kommt das Bauwerk zurück.
    if (info && !info.deleted && info.changedAt === synced) {
      const gone = { id, name: 'Gelöscht', planks: [], activeStep: 1, changedAt: nextVersion(synced), deleted: true };
      if (!(await remote.update(gone, synced))) continue;
      infos.set(id, gone);
    }
    clearDeletion(id);
  }

  const deletedHere = (id: string) => listDeletions(owner).some((d) => d.id === id);

  /**
   * Übernimmt die Fassung der Cloud, außer hier wurde inzwischen weitergebaut oder gelöscht.
   * `keep` ist die eigene Fassung, die als Kopie erhalten bleibt.
   */
  const download = async (id: string, expected: number | undefined, keep?: Project) => {
    const found = await remote.load(id);
    if (!found || found.deleted) return;
    if (left()) return;
    hooks.flush();
    if (readProject(id)?.updatedAt !== expected || deletedHere(id)) return;
    if (keep) {
      // Die Kopie zuerst: Reicht der Speicher nicht, bleibt die eigene Fassung unangetastet.
      writeProject(keep);
      hooks.copied(id, keep);
    }
    const project: Project = {
      id,
      name: cleanName(found.name),
      planks: found.planks,
      activeStep: found.activeStep,
      updatedAt: found.changedAt,
      synced: found.changedAt,
      owner,
    };
    writeProject(project);
    hooks.replaced(project);
    if (keep && (await remote.insert(outgoing(keep))) && !left()) markSynced(keep.id, keep.updatedAt, owner);
  };

  const uploaded = (id: string, at: number) => {
    if (!left()) markSynced(id, at, owner);
  };

  for (const local of [...listProjects()]) {
    if (left()) return;
    const { id, updatedAt, synced } = local;
    const info = infos.get(id);
    const dirty = updatedAt !== synced;
    if (!info) {
      if (await remote.insert(outgoing(local))) uploaded(id, updatedAt);
    } else if (info.changedAt === updatedAt) {
      if (dirty) uploaded(id, updatedAt);
    } else if (info.deleted) {
      if (dirty) {
        if (await remote.update(outgoing(local), info.changedAt)) uploaded(id, updatedAt);
      } else {
        forgetProject(id);
        hooks.removed(id);
      }
    } else if (info.changedAt === synced) {
      if (await remote.update(outgoing(local), info.changedAt)) uploaded(id, updatedAt);
    } else if (!dirty) {
      await download(id, updatedAt);
    } else {
      const copy: Project = { ...local, id: createProjectId(), name: cleanName(t('{name} (dieses Gerät)', { name: local.name.slice(0, 44) })), owner };
      delete copy.synced;
      await download(id, updatedAt, copy);
    }
  }

  for (const info of infos.values()) {
    if (left()) return;
    if (!info.deleted && !readProject(info.id)) await download(info.id, undefined);
  }
}

export const hasUnsynced = (owner: string): boolean =>
  listDeletions(owner).length > 0 || listProjects().some((p) => p.updatedAt !== p.synced);
