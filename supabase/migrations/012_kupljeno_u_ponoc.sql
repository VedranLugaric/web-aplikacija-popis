-- =====================================================================
-- 012: Kupljene stavke brišu se svaki dan u ponoć (hrvatsko vrijeme),
-- a ne 4 sata nakon označavanja. Posao se pokreće svaki puni sat, pa
-- ponoć pogodi i ljeti i zimi; briše sve što je kupljeno prije zadnje ponoći.
-- Slike tih stavki i dalje idu u red orphan_images (okidač iz 004).
-- =====================================================================

select cron.unschedule('stavke-brisanje-kupljenih');

select cron.schedule(
  'stavke-brisanje-kupljenih',
  '0 * * * *',
  $$delete from public.items
    where bought
      and bought_at < (date_trunc('day', now() at time zone 'Europe/Zagreb') at time zone 'Europe/Zagreb')$$
);
