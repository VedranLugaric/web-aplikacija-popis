-- =====================================================================
-- 007: Premještanje osobnog popisa u grupu
-- Vlasnik osobnog popisa ga premješta u grupu čiji je član. Osobe s kojima
-- je popis bio podijeljen, a nisu u toj grupi, po izboru se dodaju u grupu;
-- ostale ga više ne vide. Slike (datoteke) aplikacija prije toga kopira u
-- mapu nove grupe, a staru osobnu grupu nakon toga briše zajedno sa slikama.
-- =====================================================================

-- Promjena grupe popisa automatski seli i njegove stavke
alter table public.items drop constraint items_list_fk;
alter table public.items add constraint items_list_fk
  foreign key (list_id, group_id) references public.lists(id, group_id)
  on delete cascade on update cascade;

create or replace function public.move_personal_list(lid uuid, target uuid, add_users uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare gp uuid;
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
  create temporary table if not exists pg_temp.moved_images (id uuid, file text) on commit drop;
  delete from pg_temp.moved_images;
  insert into pg_temp.moved_images
    select id, split_part(image_path, '/', 2) from public.items where list_id = lid and image_path is not null;
  update public.items set image_path = null where list_id = lid and image_path is not null;
  update public.lists set group_id = target where id = lid;
  update public.items i set image_path = target::text || '/' || m.file
    from pg_temp.moved_images m where i.id = m.id;
end;
$$;
revoke execute on function public.move_personal_list(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.move_personal_list(uuid, uuid, uuid[]) to authenticated;
