-- Sigurnosni test pravila (RLS). Pokreće se u Supabase SQL editoru.
-- Napravi 3 privremena korisnika (A, B, C), isproba što smiju, i na kraju
-- baci iznimku s rezultatom – time se SVE poništava, u bazi ništa ne ostaje.
--
-- Očekivano: sve s "=odbijen", "uredi/izbaci/brisi tudje=0", C ne vidi ništa tuđe.
do $$
declare
  a uuid := '00000000-0000-0000-0000-0000000000a1';
  b uuid := '00000000-0000-0000-0000-0000000000b2';
  c uuid := '00000000-0000-0000-0000-0000000000c3';
  g uuid; g2 uuid; lst uuid; lst2 uuid; lst3 uuid; code text; n int; res text := '';
  item_a uuid;
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (a, 'a@test.invalid', '{"display_name":"Ana"}', 'authenticated', 'authenticated'),
    (b, 'b@test.invalid', '{"display_name":"Bruno"}', 'authenticated', 'authenticated'),
    (c, 'c@test.invalid', '{"display_name":"Cvita"}', 'authenticated', 'authenticated');
  select count(*) into n from public.profiles where id in (a,b,c);
  res := res || 'profili=' || n || '; ';

  -- A
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  g := public.create_group('Test');
  select invite_code into code from public.groups where id = g;
  res := res || 'A vidi kod=' || (code is not null) || '; ';
  select id into lst from public.lists where group_id = g;
  res := res || 'A prvi popis=' || (lst is not null) || '; ';
  insert into public.items (group_id, list_id, name, created_by) values (g, lst, 'Mlijeko', a) returning id into item_a;

  -- B (nije član)
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.items where group_id = g;  res := res || 'B stavke prije=' || n || '; ';
  select count(*) into n from public.groups;                     res := res || 'B grupe prije=' || n || '; ';
  select count(*) into n from public.lists;                      res := res || 'B popisi prije=' || n || '; ';
  begin insert into public.lists (group_id, name, created_by) values (g, 'Uljez', b); res := res || 'B popis bez clanstva=PROSLO!; ';
  exception when others then res := res || 'B popis bez clanstva=odbijen; '; end;
  begin insert into public.items (group_id, list_id, name, created_by) values (g, lst, 'X', b); res := res || 'B upis bez clanstva=PROSLO!; ';
  exception when others then res := res || 'B upis bez clanstva=odbijen; '; end;
  begin insert into public.group_members (group_id, user_id) values (g, b); res := res || 'B samoupis=PROSLO!; ';
  exception when others then res := res || 'B samoupis=odbijen; '; end;
  begin perform public.join_group('pogresan'); res := res || 'krivi kod=PROSLO!; ';
  exception when others then res := res || 'krivi kod=odbijen; '; end;
  update public.items set name = 'hack' where id = item_a; get diagnostics n = row_count; res := res || 'B uredi tudje=' || n || '; ';
  perform public.join_group(code);
  select count(*) into n from public.items where group_id = g;  res := res || 'B stavke nakon poziva=' || n || '; ';
  insert into public.items (group_id, list_id, name, created_by) values (g, lst, 'Kruh', b);
  insert into public.lists (group_id, name, created_by) values (g, 'Roštilj', b) returning id into lst3;
  select count(*) into n from public.lists where group_id = g; res := res || 'B popisi nakon poziva=' || n || '; ';
  delete from public.lists where id = lst3; get diagnostics n = row_count; res := res || 'B brisi mimo smeca=' || n || '; ';
  perform public.trash_list(lst3);
  select count(*) into n from public.lists where id = lst3 and deleted_at is not null; res := res || 'B u smecu=' || n || '; ';
  perform public.restore_list(lst3);
  perform public.trash_list(lst3);
  delete from public.lists where id = lst3; get diagnostics n = row_count; res := res || 'B brisi iz smeca=' || n || '; ';
  update public.items set bought = true where id = item_a; get diagnostics n = row_count; res := res || 'B oznaci kupljeno=' || n || '; ';
  begin update public.items set group_id = gen_random_uuid() where id = item_a; res := res || 'B premjesti stavku=PROSLO!; ';
  exception when others then res := res || 'B premjesti stavku=odbijen; '; end;
  begin update public.groups set owner_id = b where id = g; res := res || 'B preuzmi vlasnistvo=PROSLO!; ';
  exception when others then res := res || 'B preuzmi vlasnistvo=odbijen; '; end;
  begin insert into public.items (group_id, list_id, name, created_by) values (g, lst, 'Lazni autor', a); res := res || 'B lazni autor=PROSLO!; ';
  exception when others then res := res || 'B lazni autor=odbijen; '; end;
  begin perform public.regenerate_invite(g); res := res || 'B nova pozivnica=PROSLO!; ';
  exception when others then res := res || 'B nova pozivnica=odbijen; '; end;
  delete from public.group_members where group_id = g and user_id = a; get diagnostics n = row_count; res := res || 'B izbaci vlasnika=' || n || '; ';
  select count(*) into n from public.profiles; res := res || 'B vidi profila=' || n || '; ';
  res := res || 'B slika svoje grupe=' || public.is_member_path(g::text || '/x.jpg') || '; ';

  -- C (nije član)
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.items;          res := res || 'C stavke=' || n || '; ';
  select count(*) into n from public.group_members;  res := res || 'C clanstva=' || n || '; ';
  select count(*) into n from public.profiles;       res := res || 'C profili=' || n || '; ';
  res := res || 'C slika tudje grupe=' || public.is_member_path(g::text || '/x.jpg') || '; ';
  res := res || 'C losa putanja=' || public.is_member_path('../nesto') || '; ';
  delete from public.items where group_id = g; get diagnostics n = row_count; res := res || 'C brisi tudje=' || n || '; ';
  delete from public.lists where group_id = g; get diagnostics n = row_count; res := res || 'C brisi tudje popise=' || n || '; ';
  begin perform public.trash_list(lst); res := res || 'C tudji popis u smece=PROSLO!; ';
  exception when others then res := res || 'C tudji popis u smece=odbijen; '; end;
  g2 := public.create_group('C grupa');
  select id into lst2 from public.lists where group_id = g2;
  begin insert into public.items (group_id, list_id, name, created_by) values (g2, lst, 'Podmetnuto', c); res := res || 'C stavka na tudji popis=PROSLO!; ';
  exception when others then res := res || 'C stavka na tudji popis=odbijen; '; end;

  -- A uklanja B
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  delete from public.group_members where group_id = g and user_id = b; get diagnostics n = row_count; res := res || 'A ukloni B=' || n || '; ';

  -- anonimni
  reset role;
  set local role anon;
  begin select count(*) into n from public.items; res := res || 'anon citanje=PROSLO(' || n || ')!; ';
  exception when others then res := res || 'anon citanje=odbijen; '; end;
  begin select count(*) into n from public.lists; res := res || 'anon popisi=PROSLO(' || n || ')!; ';
  exception when others then res := res || 'anon popisi=odbijen; '; end;
  begin perform public.create_group('anon'); res := res || 'anon grupa=PROSLO!; ';
  exception when others then res := res || 'anon grupa=odbijen; '; end;

  reset role;
  raise exception 'REZULTAT: %', res;
end $$;
