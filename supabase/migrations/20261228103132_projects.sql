-- Bauwerke der angemeldeten Nutzer. Jeder sieht und ändert nur seine eigenen.
create table public.projects (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 8 and 64),
  name text not null check (char_length(name) between 1 and 60),
  planks jsonb not null default '[]'::jsonb
    check (jsonb_typeof(planks) = 'array' and jsonb_array_length(planks) <= 20000),
  active_step integer not null default 1 check (active_step between 1 and 100000),
  -- Zeitstempel des Geräts in Millisekunden. Dient als Versionsnummer, nicht zum Sortieren nach Uhrzeit.
  changed_at bigint not null,
  -- Gelöschte Bauwerke bleiben als leerer Eintrag stehen, damit andere Geräte sie auch entfernen.
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint planks_size check (pg_column_size(planks) <= 4000000)
);

alter table public.projects enable row level security;

revoke all on public.projects from anon, authenticated;
grant select, insert, update on public.projects to authenticated;

create policy "Eigene Bauwerke lesen" on public.projects
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Eigene Bauwerke anlegen" on public.projects
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Eigene Bauwerke ändern" on public.projects
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Schutz vor Missbrauch: höchstens 500 Einträge je Konto.
create function public.limit_projects() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if (select count(*) from public.projects where user_id = new.user_id) >= 500 then
    raise exception 'project_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.limit_projects() from public, anon, authenticated;
create trigger limit_projects before insert on public.projects
  for each row execute function public.limit_projects();

-- Konto löschen: Die eigentliche Funktion liegt in einem Schema, das die Data API nicht zeigt.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create function private.delete_current_user() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;
revoke execute on function private.delete_current_user() from public, anon;
grant execute on function private.delete_current_user() to authenticated;

create function public.delete_account() returns void
language sql security invoker set search_path = '' as $$ select private.delete_current_user(); $$;
revoke execute on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
