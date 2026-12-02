-- =====================================================================
-- 015: Ponoćno brisanje (012) vrijedi samo za popise za kupovinu.
-- Odrađene stavke općenitog popisa brišu se tek kad korisnik pri ulasku
-- na popis potvrdi upit (stavke odrađene prije više od 7 dana).
-- =====================================================================

select cron.unschedule('stavke-brisanje-kupljenih');

select cron.schedule(
  'stavke-brisanje-kupljenih',
  '0 * * * *',
  $$delete from public.items i
    using public.lists l
    where l.id = i.list_id
      and l.kind = 'shopping'
      and i.bought
      and i.bought_at < (date_trunc('day', now() at time zone 'Europe/Zagreb') at time zone 'Europe/Zagreb')$$
);
