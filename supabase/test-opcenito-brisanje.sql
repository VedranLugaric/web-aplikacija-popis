-- Test za 015_opcenito_ne_brise_cron.sql. Pokreće stvarnu naredbu cron posla
-- i na kraju baci iznimku s rezultatom, pa se sve poništava.
do $$
declare
  a uuid := '00000000-0000-0000-0000-0000000000a1';
  g uuid; shop uuid; gen uuid; n int; res text := '';
begin
  insert into auth.users (id, email, raw_user_meta_data, aud, role) values
    (a, 'a@test.invalid', '{"display_name":"Ana"}', 'authenticated', 'authenticated');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  g := public.create_group('Test');
  reset role;
  perform set_config('request.jwt.claims', '', true);

  select id into shop from public.lists where group_id = g;
  insert into public.lists (group_id, name, created_by, kind) values (g, 'Opcenito', a, 'general') returning id into gen;
  insert into public.items (group_id, list_id, name) values
    (g, shop, 'K-staro'), (g, shop, 'K-danas'), (g, shop, 'K-otvoreno'),
    (g, gen, 'O-staro'), (g, gen, 'O-danas'), (g, gen, 'O-otvoreno');
  update public.items set bought = true where list_id in (shop, gen) and name not like '%otvoreno';
  update public.items set bought_at = now() - interval '10 days' where list_id in (shop, gen) and name like '%staro';

  execute (select command from cron.job where jobname = 'stavke-brisanje-kupljenih');

  select string_agg(name, ',' order by name) into res from public.items where list_id in (shop, gen);
  raise exception 'REZULTAT: preostalo=% (ocekivano K-danas,K-otvoreno,O-danas,O-otvoreno,O-staro)', res;
end $$;
