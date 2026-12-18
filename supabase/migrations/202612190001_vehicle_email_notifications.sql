alter table public.company_emi_notification_settings
  add column if not exists vehicle_email_enabled boolean not null default false;

comment on column public.company_emi_notification_settings.vehicle_email_enabled
  is 'Whether this company receives scheduled vehicle and driver document expiry email alerts.';
