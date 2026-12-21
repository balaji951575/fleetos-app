create table if not exists public.website_enquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  company text,
  phone text not null,
  email text,
  fleet_size text,
  plan text,
  message text,
  status text not null default 'new' check (status in ('new','contacted','converted','rejected')),
  follow_up_notes text not null default '',
  source text not null default 'website',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  contacted_at timestamptz,
  converted_at timestamptz,
  rejected_at timestamptz
);
create index if not exists website_enquiries_created_at_idx on public.website_enquiries (created_at desc);
create index if not exists website_enquiries_status_created_at_idx on public.website_enquiries (status, created_at desc);
alter table public.website_enquiries enable row level security;
revoke all on table public.website_enquiries from anon, authenticated;
grant all on table public.website_enquiries to service_role;

create table if not exists public.website_enquiry_rate_limits (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists website_enquiry_rate_limits_ip_created_idx
  on public.website_enquiry_rate_limits (ip_hash, created_at desc);
alter table public.website_enquiry_rate_limits enable row level security;
revoke all on table public.website_enquiry_rate_limits from anon, authenticated;
grant all on table public.website_enquiry_rate_limits to service_role;

create or replace function public.set_website_enquiry_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke execute on function public.set_website_enquiry_updated_at() from public, anon, authenticated;
drop trigger if exists website_enquiries_set_updated_at on public.website_enquiries;
create trigger website_enquiries_set_updated_at before update on public.website_enquiries
for each row execute function public.set_website_enquiry_updated_at();
