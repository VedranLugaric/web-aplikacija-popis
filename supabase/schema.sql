-- =====================================================================
-- Popis za kupovinu – shema baze i sigurnosna pravila (Supabase)
-- Pokreće se jednom u Supabase SQL editoru.
--
-- Načelo: aplikacija u pregledniku je nepouzdana. Sve dozvole provodi
-- baza (Row Level Security): korisnik vidi i mijenja samo podatke
-- grupa kojih je član. Grupe i članstva nastaju samo kroz funkcije
-- create_group / join_group, nikad izravnim upisom u tablice.
-- =====================================================================

-- ---------- Tablice ----------

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 50),
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  -- 122 bita slučajnosti: kod se ne može pogoditi
  invite_code text not null unique default replace(gen_random_uuid()::text, '-', ''),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members(user_id);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  description text check (char_length(description) <= 500),
  quantity text check (char_length(quantity) <= 50),
  store text check (char_length(store) <= 60),
  image_path text,
  bought boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- slika mora biti u mapi vlastite grupe
  constraint image_in_group check (image_path is null or image_path like group_id::text || '/%')
);
create index items_group_idx on public.items(group_id);

-- ---------- Pomoćne funkcije ----------

create function public.is_member(gid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members
    where group_id = gid and user_id = auth.uid()
  );
$$;

-- Za Storage: prvi dio putanje ("<group_id>/<datoteka>.jpg") mora biti grupa korisnika
create function public.is_member_path(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  return public.is_member(split_part(object_name, '/', 1)::uuid);
exception when others then
  return false;
end;
$$;

create function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger items_updated_at before update on public.items
  for each row execute function public.set_updated_at();

-- Profil se kreira automatski kod registracije
create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(trim(left(new.raw_user_meta_data ->> 'display_name', 50)), ''), 'Korisnik')
  );
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Funkcije koje poziva aplikacija ----------

create function public.create_group(group_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'Niste prijavljeni'; end if;
  insert into public.groups (name, owner_id) values (trim(group_name), auth.uid())
    returning id into gid;
  insert into public.group_members (group_id, user_id, role) values (gid, auth.uid(), 'owner');
  return gid;
end;
$$;

create function public.join_group(code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare gid uuid;
begin
  if auth.uid() is null then raise exception 'Niste prijavljeni'; end if;
  select id into gid from public.groups where invite_code = code;
  if gid is null then raise exception 'Pozivnica nije valjana ili je istekla'; end if;
  insert into public.group_members (group_id, user_id) values (gid, auth.uid())
    on conflict do nothing;
  return gid;
end;
$$;

-- Novi kod poništava stare pozivnice (samo vlasnik)
create function public.regenerate_invite(gid uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare new_code text := replace(gen_random_uuid()::text, '-', '');
begin
  update public.groups set invite_code = new_code
    where id = gid and owner_id = auth.uid();
  if not found then raise exception 'Samo vlasnik grupe može promijeniti pozivnicu'; end if;
  return new_code;
end;
$$;

revoke execute on function
  public.is_member(uuid), public.is_member_path(text), public.handle_new_user(),
  public.create_group(text), public.join_group(text), public.regenerate_invite(uuid)
  from public, anon;
grant execute on function
  public.is_member(uuid), public.is_member_path(text),
  public.create_group(text), public.join_group(text), public.regenerate_invite(uuid)
  to authenticated;

-- ---------- Ovlasti nad stupcima ----------
-- Anonimni korisnici nemaju pristup ničemu; prijavljeni mogu mijenjati samo navedene stupce.

revoke all on public.profiles, public.groups, public.group_members, public.items from anon;
revoke insert, update on public.profiles, public.groups, public.group_members from authenticated;
revoke update on public.items from authenticated;

grant usage on schema public to authenticated;
grant select on public.profiles, public.groups, public.group_members, public.items to authenticated;
grant insert, delete on public.items to authenticated;
grant delete on public.groups, public.group_members to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant update (name) on public.groups to authenticated;
grant update (name, description, quantity, store, image_path, bought) on public.items to authenticated;

-- ---------- Row Level Security ----------

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.items enable row level security;

-- Profili: svoj i profili članova zajedničkih grupa
create policy "profili: citanje" on public.profiles for select to authenticated
  using (
    id = auth.uid() or exists (
      select 1 from public.group_members a
      join public.group_members b on a.group_id = b.group_id
      where a.user_id = auth.uid() and b.user_id = profiles.id
    )
  );
create policy "profili: uredivanje svog" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Grupe
create policy "grupe: citanje clanova" on public.groups for select to authenticated
  using (public.is_member(id));
create policy "grupe: preimenovanje (vlasnik)" on public.groups for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "grupe: brisanje (vlasnik)" on public.groups for delete to authenticated
  using (owner_id = auth.uid());

-- Članstva
create policy "clanstva: citanje clanova" on public.group_members for select to authenticated
  using (public.is_member(group_id));
create policy "clanstva: izlazak ili uklanjanje" on public.group_members for delete to authenticated
  using (
    (user_id = auth.uid() and role <> 'owner')   -- član izlazi sam (vlasnik briše grupu)
    or (role <> 'owner' and exists (              -- vlasnik uklanja člana
      select 1 from public.groups g where g.id = group_id and g.owner_id = auth.uid()
    ))
  );

-- Stavke: svi članovi grupe mogu sve
create policy "stavke: citanje" on public.items for select to authenticated
  using (public.is_member(group_id));
create policy "stavke: dodavanje" on public.items for insert to authenticated
  with check (public.is_member(group_id) and created_by = auth.uid());
create policy "stavke: uredivanje" on public.items for update to authenticated
  using (public.is_member(group_id)) with check (public.is_member(group_id));
create policy "stavke: brisanje" on public.items for delete to authenticated
  using (public.is_member(group_id));

-- ---------- Slike (privatni Storage bucket) ----------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-images', 'item-images', false, 2097152, array['image/jpeg']);

create policy "slike: citanje" on storage.objects for select to authenticated
  using (bucket_id = 'item-images' and public.is_member_path(name));
create policy "slike: upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'item-images' and public.is_member_path(name));
create policy "slike: brisanje" on storage.objects for delete to authenticated
  using (bucket_id = 'item-images' and public.is_member_path(name));

-- ---------- Promjene uživo ----------

alter publication supabase_realtime add table public.items;
