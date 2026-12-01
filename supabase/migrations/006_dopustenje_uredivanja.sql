-- =====================================================================
-- 006: Dopuštenje uređivanja osobnog popisa
-- Vlasnik osobnog popisa za svaku osobu s kojom ga je podijelio bira
-- smije li uređivati (dodavati, mijenjati, označavati, brisati stavke).
-- Bez dopuštenja osoba popis samo vidi. U običnim grupama svi uređuju.
-- =====================================================================

alter table public.group_members add column can_edit boolean not null default false;

create function public.can_edit(gid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members m join public.groups g on g.id = m.group_id
    where m.group_id = gid and m.user_id = auth.uid()
      and (g.kind = 'group' or m.role = 'owner' or m.can_edit)
  );
$$;

create function public.can_edit_path(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return public.can_edit(split_part(object_name, '/', 1)::uuid);
exception when others then
  return false;
end;
$$;

revoke execute on function public.can_edit(uuid), public.can_edit_path(text) from public, anon;
grant execute on function public.can_edit(uuid), public.can_edit_path(text) to authenticated;

-- Vlasnik osobnog popisa dopušta ili zabranjuje uređivanje
create function public.set_member_can_edit(gid uuid, uid uuid, allow boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.group_members m set can_edit = allow
    where m.group_id = gid and m.user_id = uid and m.role <> 'owner'
      and exists (select 1 from public.groups g
                  where g.id = gid and g.kind = 'personal' and g.owner_id = auth.uid());
  if not found then raise exception 'Ne možete promijeniti dopuštenje'; end if;
end;
$$;
revoke execute on function public.set_member_can_edit(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_member_can_edit(uuid, uuid, boolean) to authenticated;

-- Stavke: čitaju svi članovi, mijenjaju samo oni koji smiju uređivati
drop policy "stavke: dodavanje" on public.items;
drop policy "stavke: uredivanje" on public.items;
drop policy "stavke: brisanje" on public.items;
create policy "stavke: dodavanje" on public.items for insert to authenticated
  with check (public.can_edit(group_id) and created_by = auth.uid());
create policy "stavke: uredivanje" on public.items for update to authenticated
  using (public.can_edit(group_id)) with check (public.can_edit(group_id));
create policy "stavke: brisanje" on public.items for delete to authenticated
  using (public.can_edit(group_id));

-- Preimenovanje popisa
drop policy "popisi: preimenovanje" on public.lists;
create policy "popisi: preimenovanje" on public.lists for update to authenticated
  using (public.can_edit(group_id)) with check (public.can_edit(group_id));

-- Slike: dodavanje i brisanje samo uz dopuštenje
drop policy "slike: upload" on storage.objects;
drop policy "slike: brisanje" on storage.objects;
create policy "slike: upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'item-images' and public.can_edit_path(name));
create policy "slike: brisanje" on storage.objects for delete to authenticated
  using (bucket_id = 'item-images' and public.can_edit_path(name));

drop policy "slike za brisanje: brisanje" on public.orphan_images;
create policy "slike za brisanje: brisanje" on public.orphan_images for delete to authenticated
  using (public.can_edit(group_id));

-- Promjena dopuštenja odmah stiže do otvorenog popisa
alter publication supabase_realtime add table public.group_members;
