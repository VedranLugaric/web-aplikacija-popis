-- Kupljene stavke idu na kraj popisa i brišu se 4 sata nakon označavanja.

alter table public.items add column bought_at timestamptz;
alter table public.items add column sort_at timestamptz not null default now();
update public.items set sort_at = created_at;
update public.items set bought_at = updated_at where bought;
create index items_bought_at_idx on public.items(bought_at) where bought;

-- Vrijeme označavanja i redoslijed postavlja baza, klijent ih ne može mijenjati
-- (stupci bought_at i sort_at nisu u grantu za update).
create function public.items_bought_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.bought is distinct from old.bought then
    if new.bought then
      new.bought_at := now();
    else
      new.bought_at := null;
      -- Odznačena stavka ide na kraj neoznačenih (popis je poredan od najnovije)
      new.sort_at := least(
        now(),
        coalesce((select min(i.sort_at) from public.items i
                  where i.list_id = new.list_id and not i.bought and i.id <> new.id), now())
      ) - interval '1 millisecond';
    end if;
  end if;
  return new;
end;
$$;
create trigger items_bought_change before update on public.items
  for each row execute function public.items_bought_change();

-- Slike stavki koje baza obriše sama (cron) – aplikacija ih makne iz spremišta
create table public.orphan_images (
  path text primary key,
  group_id uuid not null references public.groups(id) on delete cascade
);
alter table public.orphan_images enable row level security;
revoke all on public.orphan_images from anon, authenticated;
grant select, delete on public.orphan_images to authenticated;
create policy "slike za brisanje: citanje" on public.orphan_images for select to authenticated
  using (public.is_member(group_id));
create policy "slike za brisanje: brisanje" on public.orphan_images for delete to authenticated
  using (public.is_member(group_id));

create function public.queue_orphan_image()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Samo kad briše baza (nema prijavljenog korisnika); aplikacija sama briše svoje slike
  if old.image_path is not null and auth.uid() is null then
    insert into public.orphan_images (path, group_id) values (old.image_path, old.group_id)
    on conflict do nothing;
  end if;
  return old;
end;
$$;
revoke execute on function public.queue_orphan_image() from public, anon, authenticated;
create trigger items_queue_orphan_image after delete on public.items
  for each row execute function public.queue_orphan_image();

-- Svakih 10 minuta obriši stavke kupljene prije više od 4 sata
select cron.schedule(
  'stavke-brisanje-kupljenih',
  '*/10 * * * *',
  $$delete from public.items where bought and bought_at < now() - interval '4 hours'$$
);
