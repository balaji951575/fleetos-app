-- Profile photos are public assets; uploads and mutations are restricted to the
-- authenticated user's own UUID folder (profile-avatars/<auth.uid()>/...).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-avatars',
  'profile-avatars',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Profile photos: users read own objects') then
    create policy "Profile photos: users read own objects"
      on storage.objects for select to authenticated
      using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Profile photos: users upload own objects') then
    create policy "Profile photos: users upload own objects"
      on storage.objects for insert to authenticated
      with check (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Profile photos: users update own objects') then
    create policy "Profile photos: users update own objects"
      on storage.objects for update to authenticated
      using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
      with check (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='Profile photos: users delete own objects') then
    create policy "Profile photos: users delete own objects"
      on storage.objects for delete to authenticated
      using (bucket_id = 'profile-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
  end if;
end $$;
