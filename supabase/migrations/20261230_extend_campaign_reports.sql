-- Extend campaigns & campaign_recipients for Campaign Reports & Pause/Resume
ALTER TABLE public.campaigns
  DROP CONSTRAINT IF EXISTS campaigns_status_check;

ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_status_check
  CHECK (status IN ('draft', 'scheduled', 'sending', 'paused', 'completed', 'failed'));

ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS delivered_count int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS opened_count int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS clicked_count int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS bounced_count int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unsubscribed_count int NOT NULL DEFAULT 0;

ALTER TABLE public.campaign_recipients
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS opened_at timestamptz,
  ADD COLUMN IF NOT EXISTS clicked_at timestamptz,
  ADD COLUMN IF NOT EXISTS bounced_at timestamptz,
  ADD COLUMN IF NOT EXISTS unsubscribed boolean NOT NULL DEFAULT false;

NOTIFY pgrst, 'reload schema';
