-- Disposable TEST project only; run after 00. Creates empty bucket definitions,
-- no storage object metadata or files. Prefer local Storage API/CLI for bucket
-- setup if the managed project disallows SQL catalog changes.
BEGIN;
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NULL OR to_regclass('storage.objects') IS NULL
  THEN RAISE EXCEPTION 'Local Supabase Storage (not bare Postgres) required'; END IF;
  IF EXISTS (SELECT 1 FROM storage.buckets WHERE id IN ('branding','galeria'))
  THEN RAISE EXCEPTION 'Refusing bootstrap when RWDent buckets already exist'; END IF;
END
$$;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('branding', 'branding', true, NULL, ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]),
  ('galeria', 'galeria', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']::text[]);

CREATE POLICY branding_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'branding'::text) AND ((storage.foldername(name))[1] IN ( SELECT (clinicas.id)::text AS id
   FROM public.clinicas
  WHERE (clinicas.user_id = auth.uid())))));

CREATE POLICY branding_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'branding'::text) AND ((storage.foldername(name))[1] IN ( SELECT (clinicas.id)::text AS id
   FROM public.clinicas
  WHERE (clinicas.user_id = auth.uid())))));

CREATE POLICY branding_select ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'branding'::text) AND ((storage.foldername(name))[1] IN ( SELECT (clinicas.id)::text AS id
   FROM public.clinicas
  WHERE (clinicas.user_id = ( SELECT auth.uid() AS uid))))));

CREATE POLICY branding_update ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'branding'::text) AND ((storage.foldername(name))[1] IN ( SELECT (clinicas.id)::text AS id
   FROM public.clinicas
  WHERE (clinicas.user_id = auth.uid())))));

CREATE POLICY galeria_delete ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'galeria'::text) AND ((storage.foldername(name))[1] IN ( SELECT (clinicas.id)::text AS id
   FROM public.clinicas
  WHERE (clinicas.user_id = auth.uid())))));

CREATE POLICY galeria_insert ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'galeria'::text) AND ((storage.foldername(name))[1] IN ( SELECT (clinicas.id)::text AS id
   FROM public.clinicas
  WHERE (clinicas.user_id = auth.uid())))));

CREATE POLICY galeria_select ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'galeria'::text) AND ((storage.foldername(name))[1] IN ( SELECT (clinicas.id)::text AS id
   FROM public.clinicas
  WHERE (clinicas.user_id = auth.uid())))));

COMMIT;
