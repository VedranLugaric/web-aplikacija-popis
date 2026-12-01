-- =====================================================================
-- 009: Obavijest članu kojeg se ukloni iz grupe (ili osobnog popisa)
-- Kad se članstvo obriše, baza na privatni kanal "user:<id>" pošalje
-- poruku, pa aplikacija tog korisnika odmah zatvori grupu bez osvježavanja.
-- Kanal smije slušati samo taj korisnik.
-- =====================================================================

create function public.notify_member_removed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(
    jsonb_build_object(
      'group_id', old.group_id,
      'name', (select g.name from public.groups g where g.id = old.group_id),
      'kind', (select g.kind from public.groups g where g.id = old.group_id),
      'by', auth.uid()
    ),
    'removed',
    'user:' || old.user_id::text,
    true
  );
  return old;
exception when others then
  return old; -- obavijest nikad ne smije spriječiti brisanje
end;
$$;
revoke execute on function public.notify_member_removed() from public, anon, authenticated;

create trigger group_members_notify_removed after delete on public.group_members
  for each row execute function public.notify_member_removed();

-- Privatni kanal "user:<id>" smije slušati samo taj korisnik
create policy "korisnicki kanal: samo vlasnik" on realtime.messages for select to authenticated
  using (realtime.topic() = 'user:' || auth.uid()::text);
