-- Background Campaign Sending Queue & Org Email Sending Limits
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS email_daily_limit int NOT NULL DEFAULT 1000,
  ADD COLUMN IF NOT EXISTS email_batch_size int NOT NULL DEFAULT 50;

ALTER TABLE public.campaign_recipients
  ADD COLUMN IF NOT EXISTS retry_count int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS queued_at timestamptz DEFAULT now();

CREATE TABLE IF NOT EXISTS public.campaign_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'paused', 'completed', 'failed')),
  batch_size int NOT NULL DEFAULT 50,
  processed_count int NOT NULL DEFAULT 0,
  last_error text,
  run_after timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_campaign_jobs_status_run_after ON public.campaign_jobs(status, run_after);
CREATE INDEX IF NOT EXISTS idx_campaign_jobs_campaign_id ON public.campaign_jobs(campaign_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_jobs TO authenticated;
GRANT ALL ON public.campaign_jobs TO service_role;

ALTER TABLE public.campaign_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members read campaign_jobs" ON public.campaign_jobs;
CREATE POLICY "Org members read campaign_jobs" ON public.campaign_jobs
  FOR SELECT TO authenticated
  USING (org_id = public.get_user_org_id());

DROP POLICY IF EXISTS "Org members manage campaign_jobs" ON public.campaign_jobs;
CREATE POLICY "Org members manage campaign_jobs" ON public.campaign_jobs
  FOR ALL TO authenticated
  USING (org_id = public.get_user_org_id())
  WITH CHECK (org_id = public.get_user_org_id());

DROP TRIGGER IF EXISTS trg_campaign_jobs_updated ON public.campaign_jobs;
CREATE TRIGGER trg_campaign_jobs_updated
  BEFORE UPDATE ON public.campaign_jobs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

NOTIFY pgrst, 'reload schema';
