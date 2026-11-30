-- =====================================================================
-- 003: Smeće za popise
-- Obrisani popis ide u smeće i može se vratiti 1 dan, nakon toga se
-- trajno briše iz baze (zajedno sa svojim stavkama).
-- =====================================================================

alter table public.lists add column deleted_at timestamptz;
create index lists_deleted_idx on public.lists(deleted_at) where deleted_at is not null;

-- Vrijeme brisanja postavlja baza (now()), ne aplikacija
create function public.trash_list(lid uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.lists set deleted_at = now()
    where id = lid and deleted_at is null and public.is_member(group_id);
  if not found then raise exception 'Popis nije pronađen'; end if;
end;
$$;

create function public.restore_list(lid uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.lists set deleted_at = null
    where id = lid and deleted_at is not null and public.is_member(group_id);
  if not found then raise exception 'Popis nije u smeću'; end if;
end;
$$;

revoke execute on function public.trash_list(uuid), public.restore_list(uuid) from public, anon;
grant execute on function public.trash_list(uuid), public.restore_list(uuid) to authenticated;

-- Trajno se može obrisati samo popis koji je već u smeću
drop policy "popisi: brisanje" on public.lists;
create policy "popisi: brisanje iz smeca" on public.lists for delete to authenticated
  using (public.is_member(group_id) and deleted_at is not null);

-- Svaki sat trajno obriši popise koji su u smeću dulje od 1 dana
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule(
  'popisi-brisanje-smeca',
  '7 * * * *',
  $$delete from public.lists where deleted_at < now() - interval '1 day'$$
);
