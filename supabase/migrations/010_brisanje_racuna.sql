-- =====================================================================
-- 010: Brisanje vlastitog računa
-- Grupe koje vlasnik dijeli s drugima ne nestaju: vlasništvo prelazi na
-- člana koji je najdulje u grupi. Sve ostalo što je samo njegovo (osobni
-- popisi, grupe bez drugih članova) briše se zajedno s računom.
-- Slike tih grupa aplikacija prije poziva briše iz spremišta.
-- =====================================================================

-- Grupe koje se brišu s računom (za aplikaciju, da prvo makne slike)
create function public.groups_deleted_with_account()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select g.id from public.groups g
  where g.owner_id = auth.uid()
    and (g.kind = 'personal' or not exists (
      select 1 from public.group_members m where m.group_id = g.id and m.user_id <> auth.uid()));
$$;

create function public.delete_account()
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); g record; heir uuid;
begin
  if uid is null then raise exception 'Niste prijavljeni'; end if;

  -- Zajedničke grupe preuzima član koji je najdulje u njima
  for g in select id from public.groups where owner_id = uid and kind = 'group' loop
    select m.user_id into heir from public.group_members m
      where m.group_id = g.id and m.user_id <> uid order by m.joined_at, m.user_id limit 1;
    if heir is not null then
      update public.groups set owner_id = heir where id = g.id;
      update public.group_members set role = 'owner' where group_id = g.id and user_id = heir;
    end if;
  end loop;

  -- Profil, članstva i preostale vlastite grupe brišu se kaskadno s korisnikom
  delete from auth.users where id = uid;
end;
$$;

revoke execute on function public.groups_deleted_with_account(), public.delete_account() from public, anon;
grant execute on function public.groups_deleted_with_account(), public.delete_account() to authenticated;
