import type { SupabaseClient } from '@supabase/supabase-js';
import { sanitizePlanks } from '../persistence';
import type { Remote, RemoteProject } from './sync';

/** Das Konto hat die Höchstzahl an Bauwerken oder den Speicherplatz ausgeschöpft. */
export class AccountFullError extends Error {}

const row = (p: RemoteProject) => ({
  name: p.name,
  planks: p.planks,
  active_step: p.activeStep,
  changed_at: p.changedAt,
  deleted: p.deleted,
});

/** Die Zeilenrechte der Datenbank sorgen dafür, dass jedes Konto nur seine eigenen Bauwerke sieht. */
export function supabaseRemote(client: SupabaseClient, userId: string): Remote {
  const table = () => client.from('projects');
  return {
    async list() {
      const { data, error } = await table().select('id, changed_at, deleted').eq('user_id', userId);
      if (error) throw error;
      return data.map((r) => ({ id: String(r.id), changedAt: Number(r.changed_at), deleted: r.deleted === true }));
    },
    async load(id) {
      const { data, error } = await table()
        .select('id, name, planks, active_step, changed_at, deleted')
        .eq('user_id', userId)
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        id,
        name: String(data.name),
        planks: sanitizePlanks(data.planks),
        activeStep: Number(data.active_step),
        changedAt: Number(data.changed_at),
        deleted: data.deleted === true,
      };
    },
    async insert(project) {
      const { error } = await table().insert({ id: project.id, user_id: userId, ...row(project) });
      if (!error) return true;
      if (error.code === '23505') return false;
      if (error.message.includes('project_limit')) throw new AccountFullError();
      throw error;
    },
    async update(project, base) {
      const { data, error } = await table().update(row(project)).eq('user_id', userId).eq('id', project.id).eq('changed_at', base).select('id');
      if (error?.message.includes('project_limit')) throw new AccountFullError();
      if (error) throw error;
      return data.length > 0;
    },
  };
}
