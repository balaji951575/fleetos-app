-- Repair driver document access for the authenticated Driver and Owner portals.
-- Keep row-level security enabled; grants expose the table to PostgREST while RLS
-- policies continue to restrict rows to the linked driver or their workspace admins.
GRANT SELECT, INSERT, UPDATE ON TABLE public.driver_documents TO authenticated;

-- Driver uploads support identity and bank documents in image or PDF form.
UPDATE storage.buckets
SET file_size_limit = 8388608,
    allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','application/pdf']
WHERE id = 'fleet-documents';

-- Remove older permissive policies that allowed a driver to read/upload any
-- document under the same company folder. The fleet_documents_* policies enforce
-- the company + /drivers/{driver_id}/ path and workspace admin access.
DROP POLICY IF EXISTS fleet_driver_docs_insert ON storage.objects;
DROP POLICY IF EXISTS fleet_driver_docs_select ON storage.objects;
