-- =====================================================================
-- 011: Kad netko napusti grupu, bude uklonjen ili obriše račun, ostali
-- članovi to vide odmah: baza im na privatni kanal "user:<id>" pošalje
-- poruku "members-changed", a aplikacija ponovno učita članove.
-- (Brisanja iz tablice Realtime ne može filtrirati po grupi, pa ide ovim putem.)
-- =====================================================================

create or replace function public.notify_member_removed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare m record;
begin
  -- Uklonjenom korisniku: zatvori grupu
  perform realtime.send(
    jsonb_build_object(
      'group_id', old.group_id,
      'name', (select g.name from public.groups g where g.id = old.group_id),
      'kind', (select g.kind from public.groups g where g.id = old.group_id),
      'by', auth.uid()
    ),
    'removed', 'user:' || old.user_id::text, true);

  -- Ostalim članovima: osvježi popis članova
  for m in select user_id from public.group_members where group_id = old.group_id and user_id <> old.user_id loop
    perform realtime.send(jsonb_build_object('group_id', old.group_id), 'members-changed', 'user:' || m.user_id::text, true);
  end loop;
  return old;
exception when others then
  return old; -- obavijest nikad ne smije spriječiti brisanje
end;
$$;
