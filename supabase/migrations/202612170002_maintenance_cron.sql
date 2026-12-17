-- =============================================================================
-- QA-Gym -> Supabase PostgreSQL Migration 002: Scheduled Maintenance & pg_cron
-- Replaces setInterval(runScheduledMaintenance, 60000) in BE/app.js.
-- Uses explicit Asia/Ho_Chi_Minh timezone so day boundaries match Vietnam time,
-- avoiding UTC midnight drift on Supabase.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.close_stale_previous_days(
  target_tz TEXT DEFAULT 'Asia/Ho_Chi_Minh'
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  closed_count INTEGER;
BEGIN
  UPDATE public.checkin
  SET
    "ThoiGianCheckOut" = (
      ((("ThoiGianCheckIn" AT TIME ZONE target_tz)::date)::timestamp + TIME '23:59:59')
      AT TIME ZONE target_tz
    ),
    "TrangThai" = 'CHECKED_OUT'
  WHERE "TrangThai" = 'CHECKED_IN'
    AND "ThoiGianCheckOut" IS NULL
    AND ("ThoiGianCheckIn" AT TIME ZONE target_tz)::date < (NOW() AT TIME ZONE target_tz)::date;

  GET DIAGNOSTICS closed_count = ROW_COUNT;
  RETURN closed_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.expire_elapsed_subscriptions(
  target_tz TEXT DEFAULT 'Asia/Ho_Chi_Minh'
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  expired_count INTEGER;
BEGIN
  UPDATE public.dangkygoitap
  SET "TrangThai" = 'EXPIRED'
  WHERE "TrangThai" = 'ACTIVE'
    AND "NgayKetThuc" < (NOW() AT TIME ZONE target_tz)::date;

  GET DIAGNOSTICS expired_count = ROW_COUNT;
  RETURN expired_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_revoked_tokens()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM public.revoked_tokens
  WHERE "ExpiresAt" <= NOW();

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.run_scheduled_maintenance()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  closed_checkins INTEGER;
  expired_subs INTEGER;
  pruned_tokens INTEGER;
BEGIN
  closed_checkins := public.close_stale_previous_days('Asia/Ho_Chi_Minh');
  expired_subs := public.expire_elapsed_subscriptions('Asia/Ho_Chi_Minh');
  pruned_tokens := public.cleanup_expired_revoked_tokens();

  RETURN jsonb_build_object(
    'closedCheckIns', closed_checkins,
    'expiredSubscriptions', expired_subs,
    'prunedTokens', pruned_tokens,
    'executedAt', NOW()
  );
END;
$$;

-- Restrict maintenance RPCs from anonymous/authenticated PostgREST direct calls;
-- callable by postgres / service_role / pg_cron.
REVOKE ALL ON FUNCTION public.close_stale_previous_days(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.expire_elapsed_subscriptions(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cleanup_expired_revoked_tokens() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.run_scheduled_maintenance() FROM PUBLIC;

-- Optional automatic pg_cron registration (runs safely when pg_cron extension is enabled in Supabase).
DO $$
DECLARE
  existing_job_id BIGINT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    SELECT jobid INTO existing_job_id
    FROM cron.job
    WHERE jobname = 'qa_gym_scheduled_maintenance'
    LIMIT 1;

    IF existing_job_id IS NOT NULL THEN
      PERFORM cron.unschedule(existing_job_id);
    END IF;

    PERFORM cron.schedule(
      'qa_gym_scheduled_maintenance',
      '* * * * *',
      'SELECT public.run_scheduled_maintenance();'
    );
  END IF;
EXCEPTION
  WHEN insufficient_privilege OR undefined_table THEN
    -- Skip gracefully on environments without cron extension permissions;
    -- Cloudflare Workers Cron Trigger can invoke run_scheduled_maintenance() instead.
    NULL;
END;
$$;
