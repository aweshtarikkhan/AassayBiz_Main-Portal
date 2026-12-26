-- RPCs for safe, authenticated Business Deletion (single org) and Full Account Deletion (all owned orgs + auth.users)

CREATE OR REPLACE FUNCTION public.delete_my_organization(p_org_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_org_name text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT name INTO v_org_name
  FROM public.organizations
  WHERE id = p_org_id AND owner_id = v_caller;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found or you are not the owner of this business';
  END IF;

  -- Reassign any profiles pointing to this org to another org the user belongs to (or NULL)
  UPDATE public.profiles p
  SET org_id = (
    SELECT om.org_id
    FROM public.organization_members om
    WHERE om.user_id = p.user_id
      AND om.org_id <> p_org_id
    LIMIT 1
  )
  WHERE p.org_id = p_org_id;

  -- Delete the organization (cascades org-scoped tables)
  DELETE FROM public.organizations
  WHERE id = p_org_id AND owner_id = v_caller;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_org_id', p_org_id,
    'deleted_org_name', v_org_name
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_my_user_account_full()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_email text;
  v_org record;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = v_caller;

  -- 1. Delete all organizations owned by this user
  FOR v_org IN
    SELECT id FROM public.organizations WHERE owner_id = v_caller
  LOOP
    PERFORM public.delete_my_organization(v_org.id);
  END LOOP;

  -- 2. Unlink from employees table if linked
  UPDATE public.employees
  SET auth_user_id = NULL
  WHERE auth_user_id = v_caller;

  -- 3. Remove any remaining organization memberships
  DELETE FROM public.organization_members
  WHERE user_id = v_caller;

  -- 4. Delete from user_roles
  DELETE FROM public.user_roles
  WHERE user_id = v_caller;

  -- 5. Delete from profiles
  DELETE FROM public.profiles
  WHERE user_id = v_caller;

  -- 6. Delete from auth.users (cascades sessions, identities, mfa, etc.)
  DELETE FROM auth.users
  WHERE id = v_caller;

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Account and all owned businesses permanently deleted from database',
    'deleted_user_id', v_caller,
    'email', v_email
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_my_organization(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_my_user_account_full() TO authenticated;
