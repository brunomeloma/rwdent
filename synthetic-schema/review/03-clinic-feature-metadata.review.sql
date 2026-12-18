-- REVIEW ONLY. Additive RPC for UI feature visibility, not an authorization grant.
-- Existing rwdent_minha_clinica() and its callers are unchanged.
BEGIN;
CREATE FUNCTION public.rwdent_minha_clinica_v2()
RETURNS TABLE(id uuid, nome_cli text, nome_resp text, logo_url text, cor_marca text,
              status text, expira_em timestamptz, feature_alinhadores boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT sc.id, sc.nome_cli, sc.nome_resp, sc.logo_url, sc.cor_marca, sc.status, sc.expira_em,
         COALESCE(c.user_id = '00000000-0000-4000-8000-000000000001'::uuid, false)
  FROM public.rwdent_minha_clinica() sc
  JOIN public.clinicas c ON c.id = sc.id;
$$;
REVOKE ALL ON FUNCTION public.rwdent_minha_clinica_v2() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rwdent_minha_clinica_v2() TO authenticated;
COMMIT;
