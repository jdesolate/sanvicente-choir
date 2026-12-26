begin;

create policy "officer attendance review" on public.attendance for select to authenticated
  using (public.auth_role() = 'officer');

create policy "officer attendance corrections" on public.attendance for update to authenticated
  using (public.auth_role() = 'officer' and status in ('present','absent'))
  with check (public.auth_role() = 'officer' and marked_by = auth.uid() and status in ('present','absent'));

-- Drafts stay out of reports until the entire roster is confirmed.
create table public.attendance_drafts (
  event_id uuid primary key references public.events on delete cascade,
  present uuid[] not null default '{}'
);
alter table public.attendance_drafts enable row level security;
revoke all on public.attendance_drafts from public, anon, authenticated;

create function public.sync_roll(p_event uuid, p_add uuid[], p_remove uuid[], p_finish uuid[] default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  category text;
  roster uuid[];
  checked uuid[];
  excused uuid[];
begin
  if auth.uid() is null or coalesce((select role from public.profiles where id = auth.uid()),'') not in ('secretary','officer','admin','super_admin') then
    raise exception 'Attendance access required';
  end if;

  -- Serialize phones per event so a stale snapshot cannot replace a newer check-in.
  select event_category into strict category from public.events where id = p_event for update;
  if exists (select 1 from public.attendance where event_id = p_event and status <> 'excused') then
    return jsonb_build_object('closed', true);
  end if;
  excused := array(select member_id from public.attendance where event_id = p_event and status = 'excused');
  roster := array(select id from public.profiles where status in ('active','associate')
    and (category is distinct from 'meeting' or role in ('secretary','officer','treasurer','admin'))
    and id <> all(excused));
  select present into checked from public.attendance_drafts where event_id = p_event;
  checked := array(select id from unnest(roster) id
    where (id = any(checked) or id = any(p_add)) and id <> all(p_remove));
  if p_finish is not null then
    if not (checked @> p_finish and checked <@ p_finish) then
      return jsonb_build_object('changed', true, 'present', checked, 'excused', excused);
    end if;
    insert into public.attendance(event_id,member_id,status,marked_by)
      select p_event,id,case when id = any(checked) then 'present' else 'absent' end,auth.uid()
      from unnest(roster) id on conflict (event_id,member_id) do nothing;
    delete from public.attendance_drafts where event_id = p_event;
    return jsonb_build_object('finished', true);
  elsif cardinality(p_add) + cardinality(p_remove) > 0 then
    insert into public.attendance_drafts values (p_event,checked)
      on conflict (event_id) do update set present = excluded.present;
  end if;
  return jsonb_build_object('present', checked, 'excused', excused);
end;
$$;
revoke execute on function public.sync_roll(uuid,uuid[],uuid[],uuid[]) from public, anon;
grant execute on function public.sync_roll(uuid,uuid[],uuid[],uuid[]) to authenticated;
commit;
