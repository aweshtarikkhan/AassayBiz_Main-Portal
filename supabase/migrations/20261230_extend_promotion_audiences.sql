-- Promotion Audiences & extended Promotion Contacts schema
CREATE TABLE IF NOT EXISTS public.promotion_audiences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  source text NOT NULL DEFAULT 'excel' CHECK (source IN ('excel', 'manual', 'clients', 'leads', 'audience')),
  total_count int NOT NULL DEFAULT 0,
  valid_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promotion_audiences_org_id ON public.promotion_audiences(org_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.promotion_audiences TO authenticated;
GRANT ALL ON public.promotion_audiences TO service_role;

ALTER TABLE public.promotion_audiences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members read promotion_audiences" ON public.promotion_audiences;
CREATE POLICY "Org members read promotion_audiences" ON public.promotion_audiences
  FOR SELECT TO authenticated
  USING (org_id = public.get_user_org_id());

DROP POLICY IF EXISTS "Org members manage promotion_audiences" ON public.promotion_audiences;
CREATE POLICY "Org members manage promotion_audiences" ON public.promotion_audiences
  FOR ALL TO authenticated
  USING (org_id = public.get_user_org_id())
  WITH CHECK (org_id = public.get_user_org_id());

DROP TRIGGER IF EXISTS trg_promotion_audiences_updated ON public.promotion_audiences;
CREATE TRIGGER trg_promotion_audiences_updated
  BEFORE UPDATE ON public.promotion_audiences
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Extend promotion_contacts with audience link, rich fields & marketing consent
ALTER TABLE public.promotion_contacts
  ADD COLUMN IF NOT EXISTS audience_id uuid REFERENCES public.promotion_audiences(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS company text,
  ADD COLUMN IF NOT EXISTS city text,
  ADD COLUMN IF NOT EXISTS state text,
  ADD COLUMN IF NOT EXISTS dob text,
  ADD COLUMN IF NOT EXISTS custom_field text,
  ADD COLUMN IF NOT EXISTS consent_status text NOT NULL DEFAULT 'subscribed',
  ADD COLUMN IF NOT EXISTS unsubscribed_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'promotion_contacts_consent_status_check'
  ) THEN
    ALTER TABLE public.promotion_contacts
      ADD CONSTRAINT promotion_contacts_consent_status_check
      CHECK (consent_status IN ('subscribed', 'unsubscribed', 'opted_out'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_promotion_contacts_audience_id ON public.promotion_contacts(audience_id);
CREATE INDEX IF NOT EXISTS idx_promotion_contacts_consent ON public.promotion_contacts(org_id, consent_status);

NOTIFY pgrst, 'reload schema';
