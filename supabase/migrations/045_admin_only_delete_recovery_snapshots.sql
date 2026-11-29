-- 045: Restrict deleting recovery snapshots to site admins only

drop policy if exists "Operators delete recovery snapshots" on public.admin_recovery_snapshots;
drop policy if exists "Admins delete recovery snapshots" on public.admin_recovery_snapshots;

create policy "Admins delete recovery snapshots"
  on public.admin_recovery_snapshots for delete
  to authenticated
  using (public.is_admin());
