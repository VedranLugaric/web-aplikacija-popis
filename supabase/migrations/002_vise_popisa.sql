-- =====================================================================
-- 002: Više popisa u jednoj grupi
-- Pokreće se jednom u Supabase SQL editoru, nakon schema.sql.
-- Postojeće stavke svake grupe premještaju se na popis "Popis za kupovinu".
-- =====================================================================

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (id, group_id)
);
create index lists_group_idx on public.lists(group_id);

-- Svaka postojeća grupa dobiva jedan popis, a njezine stavke idu na njega
insert into public.lists (group_id, name, created_by)
  select id, 'Popis za kupovinu', owner_id from public.groups;

alter table public.items add column list_id uuid;
update public.items i set list_id = l.id from public.lists l where l.group_id = i.group_id;
alter table public.items alter column list_id set not null;
-- Složeni ključ: stavka i njezin popis moraju biti u istoj grupi
alter table public.items add constraint items_list_fk
  foreign key (list_id, group_id) references public.lists(id, group_id) on delete cascade;
create index items_list_idx on public.items(list_id);

-- Nova grupa odmah dobiva prvi popis
create or replace function public.create_group(group_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'Niste prijavljeni'; end if;
  insert into public.groups (name, owner_id) values (trim(group_name), auth.uid())
    returning id into gid;
  insert into public.group_members (group_id, user_id, role) values (gid, auth.uid(), 'owner');
  insert into public.lists (group_id, name, created_by) values (gid, 'Popis za kupovinu', auth.uid());
  return gid;
end;
$$;

-- Ovlasti: članovi grupe mogu dodavati, preimenovati i brisati popise
revoke all on public.lists from anon, authenticated;
grant select, insert, delete on public.lists to authenticated;
grant update (name) on public.lists to authenticated;

alter table public.lists enable row level security;

create policy "popisi: citanje" on public.lists for select to authenticated
  using (public.is_member(group_id));
create policy "popisi: dodavanje" on public.lists for insert to authenticated
  with check (public.is_member(group_id) and created_by = auth.uid());
create policy "popisi: preimenovanje" on public.lists for update to authenticated
  using (public.is_member(group_id)) with check (public.is_member(group_id));
create policy "popisi: brisanje" on public.lists for delete to authenticated
  using (public.is_member(group_id));

alter publication supabase_realtime add table public.lists;
