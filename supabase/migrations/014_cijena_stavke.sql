-- =====================================================================
-- 014: Stavka popisa za kupovinu može imati cijenu (u eurima).
-- Aplikacija zbraja cijenu cijelog popisa i cijenu košarice (označeno).
-- =====================================================================

alter table public.items add column price numeric(10, 2) check (price >= 0);
grant update (price) on public.items to authenticated;
