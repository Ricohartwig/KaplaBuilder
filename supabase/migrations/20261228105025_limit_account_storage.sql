-- Gelöschte Einträge dürfen keine Steine mehr enthalten, sonst ließe sich die Höchstzahl damit umgehen.
alter table public.projects add constraint deleted_is_empty check (not deleted or planks = '[]'::jsonb);

-- Gilt jetzt auch beim Ändern und begrenzt den Speicherplatz je Konto auf 100 MB.
create or replace function public.limit_projects() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  existing integer;
  total integer;
  used bigint;
begin
  if new.deleted and tg_op = 'UPDATE' then
    return new;
  end if;
  select count(*) filter (where not deleted), count(*), coalesce(sum(pg_catalog.pg_column_size(planks)), 0)
    into existing, total, used
    from public.projects where user_id = new.user_id and id <> new.id;
  if existing >= 500 or total >= 5000 or used + pg_catalog.pg_column_size(new.planks) > 100000000 then
    raise exception 'project_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger limit_projects on public.projects;
create trigger limit_projects before insert or update on public.projects
  for each row execute function public.limit_projects();
