-- 008: Popravak premještanja u grupu. Supabase za pozive iz aplikacije
-- odbija DELETE bez WHERE (pg_safeupdate), pa umjesto privremene tablice
-- putanje slika pamtimo u nizovima.
create or replace function public.move_personal_list(lid uuid, target uuid, add_users uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare gp uuid; ids uuid[]; files text[];
begin
  select l.group_id into gp from public.lists l join public.groups g on g.id = l.group_id
    where l.id = lid and l.deleted_at is null and g.kind = 'personal' and g.owner_id = auth.uid();
  if gp is null then raise exception 'Popis nije pronađen ili ga ne možete premjestiti'; end if;
  if not exists (select 1 from public.groups g where g.id = target and g.kind = 'group')
     or not public.is_member(target) then
    raise exception 'Niste član te grupe';
  end if;

  -- Dodaj samo osobe s kojima je popis stvarno bio podijeljen
  insert into public.group_members (group_id, user_id, role)
    select target, m.user_id, 'member' from public.group_members m
    where m.group_id = gp and m.user_id = any(coalesce(add_users, '{}'))
    on conflict do nothing;

  -- Putanje slika moraju počinjati id-jem grupe: privremeno ih makni,
  -- preseli popis (stavke se sele kaskadno), pa postavi nove putanje
  select array_agg(id), array_agg(split_part(image_path, '/', 2)) into ids, files
    from public.items where list_id = lid and image_path is not null;
  update public.items set image_path = null where list_id = lid and image_path is not null;
  update public.lists set group_id = target where id = lid;
  if ids is not null then
    update public.items i set image_path = target::text || '/' || f.file
      from unnest(ids, files) as f(id, file) where i.id = f.id;
  end if;
end;
$$;
