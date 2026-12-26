create table public.year_end_certificates (
  member_id uuid not null references public.profiles(id),
  award smallint not null check (award between 1 and 8),
  image text not null check (image like 'data:image/jpeg;base64,/9j/%' and length(image) <= 3000000),
  published boolean not null default false,
  primary key (member_id, award)
);

create unique index one_service_milestone_2026
  on public.year_end_certificates (member_id) where award >= 6;

alter table public.year_end_certificates enable row level security;
revoke all on public.year_end_certificates from anon, authenticated;
grant select, insert, update (published, image, award) on public.year_end_certificates to authenticated;

create policy "Members see their own published certificates"
  on public.year_end_certificates for select to authenticated
  using (member_id = auth.uid() and published);

create policy "Admins manage year-end certificates"
  on public.year_end_certificates for all to authenticated
  using (auth_role() in ('admin','super_admin'))
  with check (auth_role() in ('admin','super_admin'));
