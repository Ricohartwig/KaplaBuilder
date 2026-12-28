-- Gelöschte Einträge zählen nicht zu den 500 Bauwerken. Eine höhere Gesamtgrenze schützt trotzdem vor Missbrauch.
create or replace function public.limit_projects() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  existing integer;
  total integer;
begin
  select count(*) filter (where not deleted), count(*) into existing, total
  from public.projects where user_id = new.user_id;
  if existing >= 500 or total >= 5000 then
    raise exception 'project_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
