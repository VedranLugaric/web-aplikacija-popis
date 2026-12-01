-- =====================================================================
-- 005: Osobni popisi ("Moji popisi")
-- Osobni popis je skrivena grupa vrste 'personal' s točno jednim popisom.
-- Dijeljenjem se netko pridružuje toj skrivenoj grupi, pa vidi samo taj
-- popis. Sva postojeća pravila (RLS, slike, smeće) vrijede i dalje.
-- =====================================================================

alter table public.groups add column kind text not null default 'group'
  check (kind in ('group', 'personal'));

-- Novi osobni popis: skrivena grupa + vlasnik + jedini popis; vraća id popisa
create function public.create_personal_list(list_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare gid uuid; lid uuid; n text := trim(list_name);
begin
  if auth.uid() is null then raise exception 'Niste prijavljeni'; end if;
  insert into public.groups (name, owner_id, kind) values (left(n, 60), auth.uid(), 'personal')
    returning id into gid;
  insert into public.group_members (group_id, user_id, role) values (gid, auth.uid(), 'owner');
  insert into public.lists (group_id, name, created_by) values (gid, n, auth.uid())
    returning id into lid;
  return lid;
end;
$$;
revoke execute on function public.create_personal_list(text) from public, anon;
grant execute on function public.create_personal_list(text) to authenticated;

-- Osobna grupa ne može dobiti dodatne popise
drop policy "popisi: dodavanje" on public.lists;
create policy "popisi: dodavanje" on public.lists for insert to authenticated
  with check (
    public.is_member(group_id) and created_by = auth.uid()
    and exists (select 1 from public.groups g where g.id = group_id and g.kind = 'group')
  );

-- Osobni popis u smeće stavlja, vraća i trajno briše samo vlasnik;
-- ostali s kojima je podijeljen mogu ga samo napustiti.
create or replace function public.trash_list(lid uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.lists l set deleted_at = now()
    where l.id = lid and l.deleted_at is null and public.is_member(l.group_id)
      and exists (select 1 from public.groups g
                  where g.id = l.group_id and (g.kind = 'group' or g.owner_id = auth.uid()));
  if not found then raise exception 'Popis nije pronađen ili ga ne možete obrisati'; end if;
end;
$$;

create or replace function public.restore_list(lid uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.lists l set deleted_at = null
    where l.id = lid and l.deleted_at is not null and public.is_member(l.group_id)
      and exists (select 1 from public.groups g
                  where g.id = l.group_id and (g.kind = 'group' or g.owner_id = auth.uid()));
  if not found then raise exception 'Popis nije u smeću'; end if;
end;
$$;

drop policy "popisi: brisanje iz smeca" on public.lists;
create policy "popisi: brisanje iz smeca" on public.lists for delete to authenticated
  using (
    public.is_member(group_id) and deleted_at is not null
    and exists (select 1 from public.groups g
                where g.id = group_id and (g.kind = 'group' or g.owner_id = auth.uid()))
  );

-- Osobne grupe čiji je popis trajno obrisan (a slike su već počišćene) brišu se same
select cron.schedule(
  'osobni-prazne-grupe',
  '17 * * * *',
  $$delete from public.groups g where g.kind = 'personal'
      and not exists (select 1 from public.lists l where l.group_id = g.id)
      and not exists (select 1 from public.orphan_images o where o.group_id = g.id)$$
);
