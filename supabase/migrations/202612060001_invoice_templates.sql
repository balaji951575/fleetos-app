-- FleetOS company-specific invoice design settings
create table if not exists public.invoice_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null unique references public.companies(id) on delete cascade,
  template jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.invoice_templates enable row level security;
drop policy if exists invoice_templates_select on public.invoice_templates;
create policy invoice_templates_select on public.invoice_templates
for select to authenticated using (is_company_member(company_id) or is_platform_admin());
drop policy if exists invoice_templates_insert on public.invoice_templates;
create policy invoice_templates_insert on public.invoice_templates
for insert to authenticated with check (has_company_role(company_id, array['company_admin','manager']::text[]) or is_platform_admin());
drop policy if exists invoice_templates_update on public.invoice_templates;
create policy invoice_templates_update on public.invoice_templates
for update to authenticated using (has_company_role(company_id, array['company_admin','manager']::text[]) or is_platform_admin())
with check (has_company_role(company_id, array['company_admin','manager']::text[]) or is_platform_admin());
drop policy if exists invoice_templates_delete on public.invoice_templates;
create policy invoice_templates_delete on public.invoice_templates
for delete to authenticated using (has_company_role(company_id, array['company_admin']::text[]) or is_platform_admin());
