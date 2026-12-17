-- Workspace-specific FleetOS login subdomains.
-- Keep this nullable during rollout so existing companies remain unaffected.
alter table public.companies
  add column if not exists workspace_slug text;

create unique index if not exists companies_workspace_slug_unique
  on public.companies (lower(workspace_slug))
  where workspace_slug is not null;

alter table public.companies
  drop constraint if exists companies_workspace_slug_format;

alter table public.companies
  add constraint companies_workspace_slug_format
  check (
    workspace_slug is null
    or (
      workspace_slug = lower(workspace_slug)
      and workspace_slug ~ '^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])?$'
    )
  );

comment on column public.companies.workspace_slug is
  'Unique tenant subdomain slug used for {workspace_slug}.balusolutions.in; assigned during approved workspace provisioning.';
