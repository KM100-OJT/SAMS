create policy "batches_update_staff"
  on public.batches for update
  to authenticated
  using (private.is_approved_staff())
  with check (private.is_approved_staff());
