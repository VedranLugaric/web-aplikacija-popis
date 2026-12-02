-- =====================================================================
-- 016: Odgoda upita za brisanje starog odrađenog (općeniti popis) pamti
-- se po korisniku i popisu, pa jedno odbijanje vrijedi na svim uređajima.
-- =====================================================================

create table public.cleanup_snooze (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  list_id uuid not null references public.lists on delete cascade,
  until timestamptz not null,
  primary key (user_id, list_id)
);

alter table public.cleanup_snooze enable row level security;
revoke all on public.cleanup_snooze from anon, authenticated;
grant select, insert, update on public.cleanup_snooze to authenticated;
create policy "odgoda: citanje" on public.cleanup_snooze for select to authenticated
  using (user_id = auth.uid());
create policy "odgoda: upis" on public.cleanup_snooze for insert to authenticated
  with check (user_id = auth.uid());
create policy "odgoda: izmjena" on public.cleanup_snooze for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
