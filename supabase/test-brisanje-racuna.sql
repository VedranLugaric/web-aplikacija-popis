-- Test za 010_brisanje_racuna.sql. Na kraju baci iznimku s rezultatom, pa se sve poništava.
do $$
declare
  a uuid := '00000000-0000-0000-0000-0000000000a1';
  b uuid := '00000000-0000-0000-0000-0000000000b2';
  g1 uuid; g2 uuid; lp uuid; gp uuid; code text; n int; t text; res text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (a, 'a@test.invalid', '{"display_name":"Ana"}', 'authenticated', 'authenticated'),
    (b, 'b@test.invalid', '{"display_name":"Bruno"}', 'authenticated', 'authenticated');

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  g1 := public.create_group('Obitelj');
  g2 := public.create_group('Samo moja');
  lp := public.create_personal_list('Moj popis');
  select group_id into gp from public.lists where id = lp;
  insert into public.items (group_id, list_id, name, created_by)
    select g1, id, 'Mlijeko', a from public.lists where group_id = g1 limit 1;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select invite_code into code from public.groups where id = g1; -- B ne vidi, uzmi kao A
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select invite_code into code from public.groups where id = g1;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.join_group(code);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select invite_code into code from public.groups where id = gp;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.join_group(code);

  -- Koje grupe idu s računom
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select string_agg(case when x = g1 then 'g1' when x = g2 then 'g2' when x = gp then 'osobni' end, ',' order by 1)
    into t from public.groups_deleted_with_account() x;
  res := res || 'brisu se=' || coalesce(t, '-') || ' (ocekivano g2,osobni); ';

  perform public.delete_account();

  reset role;
  select count(*) into n from auth.users where id = a; res := res || 'A u auth=' || n || '; ';
  select count(*) into n from public.profiles where id = a; res := res || 'A profil=' || n || '; ';
  select count(*) into n from public.groups where id = g1 and owner_id = b; res := res || 'g1 vlasnik B=' || n || '; ';
  select count(*) into n from public.group_members where group_id = g1 and user_id = b and role = 'owner'; res := res || 'B uloga owner=' || n || '; ';
  select count(*) into n from public.groups where id in (g2, gp); res := res || 'g2+osobni ostalo=' || n || '; ';
  select count(*) into n from public.items where group_id = g1 and created_by is null; res := res || 'stavka ostala bez autora=' || n || '; ';

  -- Neprijavljen ne može
  perform set_config('request.jwt.claims', '', true);
  set local role authenticated;
  begin perform public.delete_account(); res := res || 'neprijavljen=PROSLO!; ';
  exception when others then res := res || 'neprijavljen=odbijen; '; end;

  raise exception 'REZULTAT: %', res;
end $$;
