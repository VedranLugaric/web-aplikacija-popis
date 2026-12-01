-- Test za 007_premjestanje_u_grupu.sql. Na kraju baci iznimku s rezultatom, pa se sve poništava.
do $$
declare
  a uuid := '00000000-0000-0000-0000-0000000000a1';
  b uuid := '00000000-0000-0000-0000-0000000000b2';
  c uuid := '00000000-0000-0000-0000-0000000000c3';
  d uuid := '00000000-0000-0000-0000-0000000000d4';
  lp uuid; gp uuid; gg uuid; gc uuid; code text; n int; t text; res text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (a, 'a@test.invalid', '{"display_name":"Ana"}', 'authenticated', 'authenticated'),
    (b, 'b@test.invalid', '{"display_name":"Bruno"}', 'authenticated', 'authenticated'),
    (c, 'c@test.invalid', '{"display_name":"Cvita"}', 'authenticated', 'authenticated'),
    (d, 'd@test.invalid', '{"display_name":"Dino"}', 'authenticated', 'authenticated');

  -- A: osobni popis sa stavkom (i slikom), grupa Obitelj
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  lp := public.create_personal_list('Moja kupovina');
  select group_id into gp from public.lists where id = lp;
  insert into public.items (group_id, list_id, name, created_by, image_path) values (gp, lp, 'Mlijeko', a, gp || '/s1.jpg');
  gg := public.create_group('Obitelj');
  select invite_code into code from public.groups where id = gp;

  -- B i C dobiju osobni popis; C ima svoju grupu u koju A nije član
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.join_group(code);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform public.join_group(code);
  gc := public.create_group('Tudja');

  -- B ne može premjestiti tuđi popis
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin perform public.move_personal_list(lp, gg, '{}'); res := res || 'B premjesta=PROSLO!; ';
  exception when others then res := res || 'B premjesta=odbijen; '; end;

  -- A ne može u grupu kojoj nije član ni u osobnu grupu
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin perform public.move_personal_list(lp, gc, '{}'); res := res || 'A u tudju grupu=PROSLO!; ';
  exception when others then res := res || 'A u tudju grupu=odbijen; '; end;
  begin perform public.move_personal_list(lp, gp, '{}'); res := res || 'A u osobnu=PROSLO!; ';
  exception when others then res := res || 'A u osobnu=odbijen; '; end;

  -- A premješta u Obitelj, dodaje B (i pokušava D koji nije bio na popisu), C ne
  perform public.move_personal_list(lp, gg, array[b, d]);
  select count(*) into n from public.lists where id = lp and group_id = gg; res := res || 'popis u grupi=' || n || '; ';
  select image_path into t from public.items where list_id = lp; res := res || 'slika u mapi grupe=' || (t = gg || '/s1.jpg') || '; ';
  select count(*) into n from public.group_members where group_id = gg; res := res || 'clanova grupe=' || n || ' (ocekivano 2); ';

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.lists where id = lp; res := res || 'B vidi=' || n || '; ';
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.lists where id = lp; res := res || 'C vidi=' || n || '; ';
  select count(*) into n from public.items where list_id = lp; res := res || 'C vidi stavke=' || n || '; ';
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  select count(*) into n from public.groups where id = gg; res := res || 'D u grupi=' || n || '; ';

  -- A briše praznu osobnu grupu
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  delete from public.groups where id = gp; get diagnostics n = row_count; res := res || 'A brise staru=' || n || '; ';
  select count(*) into n from public.lists where id = lp; res := res || 'popis ostao=' || n || '; ';

  raise exception 'REZULTAT: %', res;
end $$;
