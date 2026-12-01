-- Test za 005_osobni_popisi.sql. Na kraju baci iznimku s rezultatom, pa se sve poništava.
-- Očekivano: sve "=odbijen" ili "=0" gdje piše PROSLO/tudje, B vidi samo podijeljeni popis.
do $$
declare
  a uuid := '00000000-0000-0000-0000-0000000000a1';
  b uuid := '00000000-0000-0000-0000-0000000000b2';
  c uuid := '00000000-0000-0000-0000-0000000000c3';
  lp uuid; gp uuid; lp2 uuid; gg uuid; code text; n int; res text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (a, 'a@test.invalid', '{"display_name":"Ana"}', 'authenticated', 'authenticated'),
    (b, 'b@test.invalid', '{"display_name":"Bruno"}', 'authenticated', 'authenticated'),
    (c, 'c@test.invalid', '{"display_name":"Cvita"}', 'authenticated', 'authenticated');

  -- A: osobni popis i obična grupa
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  lp := public.create_personal_list('Moja kupovina');
  select group_id into gp from public.lists where id = lp;
  select count(*) into n from public.groups where id = gp and kind = 'personal' and owner_id = a;
  res := res || 'A osobni=' || n || '; ';
  lp2 := public.create_personal_list('Drugi osobni');
  gg := public.create_group('Obitelj');
  begin insert into public.lists (group_id, name, created_by) values (gp, 'Dodatni', a); res := res || 'A drugi popis u osobnoj=PROSLO!; ';
  exception when insufficient_privilege then res := res || 'A drugi popis u osobnoj=odbijen; '; end;
  insert into public.lists (group_id, name, created_by) values (gg, 'Vikend', a);
  res := res || 'A popis u grupi=ok; ';
  insert into public.items (group_id, list_id, name, created_by) values (gp, lp, 'Mlijeko', a);
  select invite_code into code from public.groups where id = gp;

  -- B prije pozivnice ne vidi ništa
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.lists; res := res || 'B popisi prije=' || n || '; ';
  begin perform public.create_personal_list(''); res := res || 'B prazan naziv=PROSLO!; ';
  exception when others then res := res || 'B prazan naziv=odbijen; '; end;

  -- B se pridruži preko pozivnice osobnog popisa
  perform public.join_group(code);
  select count(*) into n from public.lists; res := res || 'B popisi nakon=' || n || ' (ocekivano 1); ';
  select count(*) into n from public.items where list_id = lp; res := res || 'B vidi stavke=' || n || '; ';
  insert into public.items (group_id, list_id, name, created_by) values (gp, lp, 'Kruh', b);
  res := res || 'B dodaje=ok; ';
  begin perform public.trash_list(lp); res := res || 'B u smece=PROSLO!; ';
  exception when others then res := res || 'B u smece=odbijen; '; end;
  delete from public.groups where id = gp; get diagnostics n = row_count; res := res || 'B brise grupu=' || n || '; ';
  begin perform public.regenerate_invite(gp); res := res || 'B nova pozivnica=PROSLO!; ';
  exception when others then res := res || 'B nova pozivnica=odbijen; '; end;

  -- C nema pristup
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.lists; res := res || 'C popisi=' || n || '; ';
  select count(*) into n from public.groups; res := res || 'C grupe=' || n || '; ';

  -- A stavlja u smeće; B ne može trajno obrisati, A može
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.trash_list(lp);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin perform public.restore_list(lp); res := res || 'B vrati=PROSLO!; ';
  exception when others then res := res || 'B vrati=odbijen; '; end;
  delete from public.lists where id = lp; get diagnostics n = row_count; res := res || 'B trajno brise=' || n || '; ';
  -- B napušta popis
  delete from public.group_members where group_id = gp and user_id = b; get diagnostics n = row_count;
  res := res || 'B napusta=' || n || '; ';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.restore_list(lp); res := res || 'A vrati=ok; ';
  perform public.trash_list(lp);
  delete from public.lists where id = lp; get diagnostics n = row_count; res := res || 'A trajno brise=' || n || '; ';

  -- Cron: prazna osobna grupa se briše, ostale ostaju
  reset role;
  perform set_config('request.jwt.claims', '', true);
  delete from public.groups g where g.kind = 'personal'
      and not exists (select 1 from public.lists l where l.group_id = g.id)
      and not exists (select 1 from public.orphan_images o where o.group_id = g.id);
  select count(*) into n from public.groups where owner_id = a; res := res || 'A grupe nakon crona=' || n || ' (ocekivano 2); ';

  raise exception 'REZULTAT: %', res;
end $$;
