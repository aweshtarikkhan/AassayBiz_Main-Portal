-- Fix type mismatch in create_organization_for_current_user:
-- subscriptions.current_period_start, current_period_end, and trial_ends_at are timestamptz, not text.

CREATE OR REPLACE FUNCTION public.create_organization_for_current_user(org_name text)
 RETURNS public.organizations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    DECLARE
      v_user_id uuid := auth.uid();
      v_existing_org_id uuid;
      v_org public.organizations;
      v_free_plan_id uuid;
      v_user_phone text;
      v_user_email text;
    BEGIN
      IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
      IF org_name IS NULL OR btrim(org_name) = '' THEN RAISE EXCEPTION 'Organization name is required'; END IF;

      -- Grab user's email and phone from auth.users and profiles
      SELECT
        COALESCE(p.phone, u.raw_user_meta_data->>'phone', u.raw_user_meta_data->>'mobile', u.phone),
        u.email
      INTO v_user_phone, v_user_email
      FROM auth.users u
      LEFT JOIN public.profiles p ON p.user_id = u.id
      WHERE u.id = v_user_id;

      INSERT INTO public.profiles (user_id, first_name, last_name, phone)
      VALUES (v_user_id, '', '', v_user_phone)
      ON CONFLICT (user_id) DO UPDATE SET phone = COALESCE(public.profiles.phone, EXCLUDED.phone);

      SELECT org_id INTO v_existing_org_id FROM public.profiles WHERE user_id = v_user_id LIMIT 1;
      IF v_existing_org_id IS NOT NULL THEN RAISE EXCEPTION 'User already belongs to an organization'; END IF;

      SELECT id INTO v_free_plan_id FROM public.plans WHERE name = 'free' LIMIT 1;

      INSERT INTO public.organizations (
        name,
        email,
        phone,
        owner_id,
        template_paper_size,
        subscription_plan,
        subscription_interval,
        subscription_end_date,
        enabled_features
      )
      VALUES (
        btrim(org_name),
        v_user_email,
        v_user_phone,
        v_user_id,
        'a4',
        'free',
        'free',
        (now() + interval '180 days')::text,
        '["sales", "catalog", "people", "crm"]'::jsonb
      ) RETURNING * INTO v_org;

      UPDATE public.profiles SET org_id = v_org.id, updated_at = now() WHERE user_id = v_user_id;

      INSERT INTO public.user_roles (user_id, role) VALUES (v_user_id, 'owner')
      ON CONFLICT (user_id, role) DO NOTHING;

      IF v_free_plan_id IS NOT NULL THEN
        INSERT INTO public.subscriptions (
          id,
          org_id,
          plan_id,
          status,
          billing_cycle,
          employee_count,
          current_period_start,
          current_period_end,
          trial_ends_at,
          trial_plan_name,
          created_at,
          updated_at
        ) VALUES (
          gen_random_uuid(),
          v_org.id,
          v_free_plan_id,
          'active',
          'free',
          3,
          now(),
          (now() + interval '180 days'),
          (now() + interval '180 days'),
          'free',
          now(),
          now()
        );
      END IF;

      PERFORM public.seed_default_accounting(v_org.id);

      RETURN v_org;
    END;
$function$;

NOTIFY pgrst, 'reload schema';
