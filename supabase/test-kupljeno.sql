-- Test za 004_kupljeno.sql. Pokreće se u Supabase SQL editoru; na kraju baci
-- iznimku s rezultatom, pa se sve poništava.
do $$
declare
  a uuid := '00000000-0000-0000-0000-0000000000a1';
  c uuid := '00000000-0000-0000-0000-0000000000c3';
  g uuid; lst uuid; x1 uuid; x2 uuid; x3 uuid; n int; t timestamptz; res text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (a, 'a@test.invalid', '{"display_name":"Ana"}', 'authenticated', 'authenticated'),
    (c, 'c@test.invalid', '{"display_name":"Cvita"}', 'authenticated', 'authenticated');

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  g := public.create_group('Test');
  select id into lst from public.lists where group_id = g;
  insert into public.items (group_id, list_id, name) values (g, lst, 'X1') returning id into x1;
  insert into public.items (group_id, list_id, name, image_path) values (g, lst, 'X2', g || '/x2.jpg') returning id into x2;
  insert into public.items (group_id, list_id, name, image_path) values (g, lst, 'X3', g || '/x3.jpg') returning id into x3;

  update public.items set bought = true where id = x1;
  select count(*) into n from public.items where id = x1 and bought_at is not null;
  res := res || 'oznaci postavi bought_at=' || n || '; ';

  begin update public.items set bought_at = now() - interval '1 day' where id = x2; res := res || 'klijent mijenja bought_at=PROSLO!; ';
  exception when insufficient_privilege then res := res || 'klijent mijenja bought_at=odbijen; '; end;
  begin update public.items set sort_at = now() where id = x2; res := res || 'klijent mijenja sort_at=PROSLO!; ';
  exception when insufficient_privilege then res := res || 'klijent mijenja sort_at=odbijen; '; end;

  update public.items set bought = false where id = x1;
  select count(*) into n from public.items
    where id = x1 and bought_at is null and sort_at < (select min(sort_at) from public.items where id in (x2, x3));
  res := res || 'odznaci na kraj neoznacenih=' || n || '; ';

  -- A sam briše stavku sa slikom: ne ide u red (aplikacija sama briše sliku)
  delete from public.items where id = x3;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  select count(*) into n from public.orphan_images where group_id = g;
  res := res || 'red nakon brisanja korisnika=' || n || '; ';

  -- Cron: X2 kupljen prije 5 h
  update public.items set bought = true where id = x2;
  update public.items set bought_at = now() - interval '5 hours' where id = x2;
  update public.items set bought = true where id = x1; -- tek kupljeno, ostaje
  delete from public.items where bought and bought_at < now() - interval '4 hours';
  select count(*) into n from public.items where list_id = lst;
  res := res || 'stavki nakon crona=' || n || ' (ocekivano 1); ';
  select count(*) into n from public.orphan_images where group_id = g;
  res := res || 'slika u redu=' || n || '; ';

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.orphan_images where group_id = g;
  res := res || 'A vidi red=' || n || '; ';
  begin insert into public.orphan_images values ('x', g); res := res || 'A upis u red=PROSLO!; ';
  exception when insufficient_privilege then res := res || 'A upis u red=odbijen; '; end;

  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.orphan_images;
  res := res || 'C vidi red=' || n || '; ';
  delete from public.orphan_images; get diagnostics n = row_count;
  res := res || 'C brise red=' || n || '; ';

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  delete from public.orphan_images where group_id = g; get diagnostics n = row_count;
  res := res || 'A brise red=' || n || '; ';

  raise exception 'REZULTAT: %', res;
end $$;
