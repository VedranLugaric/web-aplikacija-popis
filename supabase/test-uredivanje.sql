-- Test za 006_dopustenje_uredivanja.sql. Na kraju baci iznimku s rezultatom, pa se sve poništava.
do $$
declare
  a uuid := '00000000-0000-0000-0000-0000000000a1';
  b uuid := '00000000-0000-0000-0000-0000000000b2';
  c uuid := '00000000-0000-0000-0000-0000000000c3';
  lp uuid; gp uuid; gg uuid; x uuid; code text; n int; res text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (a, 'a@test.invalid', '{"display_name":"Ana"}', 'authenticated', 'authenticated'),
    (b, 'b@test.invalid', '{"display_name":"Bruno"}', 'authenticated', 'authenticated'),
    (c, 'c@test.invalid', '{"display_name":"Cvita"}', 'authenticated', 'authenticated');

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  lp := public.create_personal_list('Moja kupovina');
  select group_id into gp from public.lists where id = lp;
  insert into public.items (group_id, list_id, name, created_by) values (gp, lp, 'Mlijeko', a) returning id into x;
  res := res || 'A dodaje=ok; ';
  select invite_code into code from public.groups where id = gp;
  gg := public.create_group('Obitelj');

  -- B se pridruži: bez dopuštenja samo gleda
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.join_group(code);
  select count(*) into n from public.items where list_id = lp; res := res || 'B vidi=' || n || '; ';
  begin insert into public.items (group_id, list_id, name, created_by) values (gp, lp, 'Kruh', b); res := res || 'B dodaje bez dopustenja=PROSLO!; ';
  exception when insufficient_privilege then res := res || 'B dodaje bez dopustenja=odbijen; '; end;
  update public.items set bought = true where id = x; get diagnostics n = row_count; res := res || 'B oznacava bez=' || n || '; ';
  update public.lists set name = 'X' where id = lp; get diagnostics n = row_count; res := res || 'B preimenuje bez=' || n || '; ';
  delete from public.items where id = x; get diagnostics n = row_count; res := res || 'B brise bez=' || n || '; ';
  res := res || 'B slika bez=' || public.can_edit_path(gp::text || '/x.jpg') || '; ';
  begin perform public.set_member_can_edit(gp, b, true); res := res || 'B sam sebi dopusta=PROSLO!; ';
  exception when others then res := res || 'B sam sebi dopusta=odbijen; '; end;
  begin update public.group_members set can_edit = true where user_id = b; res := res || 'B update clanstva=PROSLO!; ';
  exception when insufficient_privilege then res := res || 'B update clanstva=odbijen; '; end;

  -- C (nije član) ne može mijenjati dopuštenje
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin perform public.set_member_can_edit(gp, b, true); res := res || 'C dopusta=PROSLO!; ';
  exception when others then res := res || 'C dopusta=odbijen; '; end;

  -- A dopušta B-u
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.set_member_can_edit(gp, b, true); res := res || 'A dopusta=ok; ';
  begin perform public.set_member_can_edit(gg, a, true); res := res || 'A u grupi=PROSLO!; ';
  exception when others then res := res || 'A u grupi=odbijen; '; end;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into public.items (group_id, list_id, name, created_by) values (gp, lp, 'Kruh', b);
  res := res || 'B dodaje s dopustenjem=ok; ';
  update public.items set bought = true where id = x; get diagnostics n = row_count; res := res || 'B oznacava s=' || n || '; ';
  res := res || 'B slika s=' || public.can_edit_path(gp::text || '/x.jpg') || '; ';

  -- A zabranjuje
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.set_member_can_edit(gp, b, false);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  delete from public.items where id = x; get diagnostics n = row_count; res := res || 'B brise nakon zabrane=' || n || '; ';

  -- Obična grupa: član uređuje bez dopuštenja
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select invite_code into code from public.groups where id = gg;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.join_group(code);
  insert into public.items (group_id, list_id, name, created_by)
    select gg, id, 'Jaja', b from public.lists where group_id = gg limit 1;
  res := res || 'B u grupi dodaje=ok; ';

  raise exception 'REZULTAT: %', res;
end $$;
