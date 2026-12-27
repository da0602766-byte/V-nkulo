-- Run in the private Supabase project's SQL editor; copy the result as JSON.
-- Read-only snapshot, no auth credentials, no demo tenants or demo-only profiles.
WITH tenants AS (
  SELECT id, legacy_d1_id, name, slug, status, is_demo, created_at
  FROM public.vinkulo_tenants WHERE is_demo = false
), memberships AS (
  SELECT m.id, t.legacy_d1_id AS legacy_tenant_id,
         p.legacy_d1_id AS legacy_user_id,m.role,m.status,m.created_at,p.id AS profile_id
  FROM public.vinkulo_memberships m
  JOIN tenants t ON t.id=m.tenant_id
  JOIN public.vinkulo_profiles p ON p.id=m.profile_id
), profiles AS (
  SELECT p.legacy_d1_id,p.display_name,p.email,p.active,p.created_at,p.updated_at,
         d.details - 'profile_photo' - 'deacon_team_id' AS details
  FROM public.vinkulo_profiles p
  JOIN public.vinkulo_profile_details d ON d.profile_id=p.id
  WHERE EXISTS (SELECT 1 FROM memberships m WHERE m.profile_id=p.id)
)
SELECT jsonb_build_object(
  'format','vinkulo-real-catalog-v1',
  'tenants',(SELECT jsonb_agg(to_jsonb(t)-'id' ORDER BY legacy_d1_id) FROM tenants t),
  'profiles',(SELECT jsonb_agg(to_jsonb(p) ORDER BY legacy_d1_id) FROM profiles p),
  'memberships',(SELECT jsonb_agg(to_jsonb(m)-'id'-'profile_id' ORDER BY legacy_tenant_id,legacy_user_id) FROM memberships m)
) AS migration;
