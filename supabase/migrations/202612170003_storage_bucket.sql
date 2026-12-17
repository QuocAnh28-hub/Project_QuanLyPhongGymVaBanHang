-- QA-Gym Storage bucket provisioning for Supabase Storage (optional alternative or transition store to Cloudflare R2).
-- Safe to run on both Supabase PostgreSQL (with storage schema) and vanilla PostgreSQL.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'buckets'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'qa-gym-media',
      'qa-gym-media',
      TRUE,
      5242880,
      ARRAY['image/jpeg', 'image/png', 'image/webp']
    )
    ON CONFLICT (id) DO UPDATE
      SET public = EXCLUDED.public,
          file_size_limit = EXCLUDED.file_size_limit,
          allowed_mime_types = EXCLUDED.allowed_mime_types;
  END IF;
END
$$;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'storage'
      AND table_name = 'objects'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_policies
      WHERE schemaname = 'storage'
        AND tablename = 'objects'
        AND policyname = 'qa_gym_media_public_read'
    ) THEN
      CREATE POLICY qa_gym_media_public_read
        ON storage.objects
        FOR SELECT
        USING (bucket_id = 'qa-gym-media');
    END IF;
  END IF;
END
$$;
