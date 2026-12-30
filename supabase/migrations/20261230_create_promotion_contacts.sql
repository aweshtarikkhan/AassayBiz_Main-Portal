-- Promotion Contact List table
CREATE TABLE IF NOT EXISTS public.promotion_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  email text,
  phone text,
  list_name text DEFAULT 'General',
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'bulk', 'excel')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promotion_contacts_org_id ON public.promotion_contacts(org_id);
CREATE INDEX IF NOT EXISTS idx_promotion_contacts_org_email ON public.promotion_contacts(org_id, lower(email));
CREATE INDEX IF NOT EXISTS idx_promotion_contacts_org_phone ON public.promotion_contacts(org_id, phone);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.promotion_contacts TO authenticated;
GRANT ALL ON public.promotion_contacts TO service_role;

ALTER TABLE public.promotion_contacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members read promotion_contacts" ON public.promotion_contacts;
CREATE POLICY "Org members read promotion_contacts" ON public.promotion_contacts
  FOR SELECT TO authenticated
  USING (org_id = public.get_user_org_id());

DROP POLICY IF EXISTS "Org members manage promotion_contacts" ON public.promotion_contacts;
CREATE POLICY "Org members manage promotion_contacts" ON public.promotion_contacts
  FOR ALL TO authenticated
  USING (org_id = public.get_user_org_id())
  WITH CHECK (org_id = public.get_user_org_id());

DROP TRIGGER IF EXISTS trg_promotion_contacts_updated ON public.promotion_contacts;
CREATE TRIGGER trg_promotion_contacts_updated
  BEFORE UPDATE ON public.promotion_contacts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

NOTIFY pgrst, 'reload schema';
