-- Gleichzeitige Anfragen sahen einander nicht und konnten die Höchstzahl gemeinsam überschreiten.
-- Jetzt prüft und schreibt je Konto immer nur eine nach der anderen.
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
  -- Gilt bis zum Ende der Transaktion. Die Zählung danach sieht alles, was vorher gespeichert wurde.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('projects:' || new.user_id::text, 0));
  select count(*) filter (where not deleted), count(*), coalesce(sum(pg_catalog.pg_column_size(planks)), 0)
    into existing, total, used
    from public.projects where user_id = new.user_id and id <> new.id;
  if existing >= 500 or total >= 5000 or used + pg_catalog.pg_column_size(new.planks) > 100000000 then
    raise exception 'project_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
