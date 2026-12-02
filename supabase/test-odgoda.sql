-- Test za 016_odgoda_brisanja.sql. Na kraju baci iznimku s rezultatom, pa se sve poništava.
do $$
declare
  a uuid := '00000000-0000-0000-0000-0000000000a1';
  b uuid := '00000000-0000-0000-0000-0000000000b2';
  g uuid; lst uuid; n int; res text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (a, 'a@test.invalid', '{"display_name":"Ana"}', 'authenticated', 'authenticated'),
    (b, 'b@test.invalid', '{"display_name":"Bruno"}', 'authenticated', 'authenticated');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  g := public.create_group('Test');
  select id into lst from public.lists where group_id = g;

  insert into public.cleanup_snooze (user_id, list_id, until) values (a, lst, now() + interval '1 day')
    on conflict (user_id, list_id) do update set until = excluded.until;
  insert into public.cleanup_snooze (user_id, list_id, until) values (a, lst, now() + interval '2 days')
    on conflict (user_id, list_id) do update set until = excluded.until;
  select count(*) into n from public.cleanup_snooze where until > now() + interval '1 day 1 hour';
  res := res || 'A upsert dvaput, vidi novu odgodu=' || n || '; ';

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.cleanup_snooze;
  res := res || 'B vidi tudje=' || n || '; ';
  begin insert into public.cleanup_snooze (user_id, list_id, until) values (a, lst, now()); res := res || 'B upis za A=PROSLO!; ';
  exception when insufficient_privilege then res := res || 'B upis za A=odbijen; '; end;
  update public.cleanup_snooze set until = now() where user_id = a; get diagnostics n = row_count;
  res := res || 'B mijenja A=' || n || '; ';
  begin delete from public.cleanup_snooze; res := res || 'brisanje=PROSLO!; ';
  exception when insufficient_privilege then res := res || 'brisanje=odbijeno; '; end;

  raise exception 'REZULTAT: %', res;
end $$;
