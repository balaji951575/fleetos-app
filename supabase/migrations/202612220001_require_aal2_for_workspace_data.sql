-- FleetOS mandatory MFA enforcement for authenticated workspace data.
-- Supabase Auth issues aal2 only after a verified second factor.
-- Public plan browsing and anonymous website enquiry submission remain unaffected.
DO $$
DECLARE
  table_name text;
  protected_tables text[] := ARRAY[
    'platform_admins',
    'profiles',
    'companies',
    'company_members',
    'subscriptions',
    'vehicles',
    'drivers',
    'customers',
    'routes',
    'trips',
    'invoices',
    'invoice_lines',
    'payments',
    'expenses',
    'emi_accounts',
    'emi_payments',
    'audit_logs',
    'company_invoice_settings',
    'invoice_templates',
    'company_notification_settings',
    'vehicle_expiry_notification_logs',
    'company_emi_notification_settings',
    'emi_notification_logs',
    'driver_trip_sessions',
    'driver_diesel_records',
    'driver_private_profiles'
  ];
BEGIN
  FOREACH table_name IN ARRAY protected_tables LOOP
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((select auth.jwt()->>''aal'') = ''aal2'') WITH CHECK ((select auth.jwt()->>''aal'') = ''aal2'')',
      'require_aal2_for_fleetos',
      table_name
    );
  END LOOP;
END $$;
