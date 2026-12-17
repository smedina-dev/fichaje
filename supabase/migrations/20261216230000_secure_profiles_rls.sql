drop policy if exists profiles_self_admin on public.profiles;
drop policy if exists profiles_self_select on public.profiles;
drop policy if exists profiles_admin_all on public.profiles;

create policy profiles_self_select on public.profiles
  for select using (id = auth.uid());
create policy profiles_admin_all on public.profiles
  for all using (es_admin()) with check (es_admin());
