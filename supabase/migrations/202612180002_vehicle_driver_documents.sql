-- Store vehicle RC and driver licence images in private, workspace-scoped storage.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('fleet-documents','fleet-documents',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;

alter table public.vehicles add column if not exists rc_document_path text;
alter table public.drivers add column if not exists licence_photo_path text;

drop policy if exists fleet_documents_select on storage.objects;
drop policy if exists fleet_documents_insert on storage.objects;
drop policy if exists fleet_documents_update on storage.objects;
drop policy if exists fleet_documents_delete on storage.objects;

create policy fleet_documents_select on storage.objects for select to authenticated
using (bucket_id='fleet-documents' and public.has_company_role(((storage.foldername(name))[1])::uuid, array['company_admin','manager']::text[]));

create policy fleet_documents_insert on storage.objects for insert to authenticated
with check (bucket_id='fleet-documents' and public.has_company_role(((storage.foldername(name))[1])::uuid, array['company_admin','manager']::text[]));

create policy fleet_documents_update on storage.objects for update to authenticated
using (bucket_id='fleet-documents' and public.has_company_role(((storage.foldername(name))[1])::uuid, array['company_admin','manager']::text[]))
with check (bucket_id='fleet-documents' and public.has_company_role(((storage.foldername(name))[1])::uuid, array['company_admin','manager']::text[]));

create policy fleet_documents_delete on storage.objects for delete to authenticated
using (bucket_id='fleet-documents' and public.has_company_role(((storage.foldername(name))[1])::uuid, array['company_admin','manager']::text[]));
