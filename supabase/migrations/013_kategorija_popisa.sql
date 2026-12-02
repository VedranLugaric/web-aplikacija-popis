-- =====================================================================
-- 013: Kategorija popisa: "shopping" (popis za kupovinu) ili "general"
-- (općeniti popis). Bira se pri kreiranju i ne može se mijenjati
-- (stupac nije u grantu za update). Svi postojeći popisi postaju popisi
-- za kupovinu. Stavke općenitog popisa dobivaju rok (due_date).
-- =====================================================================

alter table public.lists
  add column kind text not null default 'shopping' check (kind in ('shopping', 'general'));

alter table public.items add column due_date date;
grant update (due_date) on public.items to authenticated;

-- Osobni popis se kreira s kategorijom
drop function public.create_personal_list(text);
create function public.create_personal_list(list_name text, list_kind text default 'shopping')
returns uuid language plpgsql security definer set search_path = '' as $$
declare gid uuid; lid uuid; n text := trim(list_name);
begin
  if auth.uid() is null then raise exception 'Niste prijavljeni'; end if;
  insert into public.groups (name, owner_id, kind) values (left(n, 60), auth.uid(), 'personal')
    returning id into gid;
  insert into public.group_members (group_id, user_id, role) values (gid, auth.uid(), 'owner');
  insert into public.lists (group_id, name, created_by, kind) values (gid, n, auth.uid(), list_kind)
    returning id into lid;
  return lid;
end;
$$;
revoke execute on function public.create_personal_list(text, text) from public, anon;
grant execute on function public.create_personal_list(text, text) to authenticated;
