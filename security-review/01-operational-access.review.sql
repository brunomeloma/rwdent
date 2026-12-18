-- REVIEW ONLY. Do not put this file into automatic migrations.
-- Requires DBA migration owner with RLS bypass for these SECURITY DEFINER queries.
BEGIN;
CREATE SCHEMA IF NOT EXISTS rwdent_private;
REVOKE ALL ON SCHEMA rwdent_private FROM PUBLIC;
GRANT USAGE ON SCHEMA rwdent_private TO authenticated;
-- Return only this caller's IDs. A NULL expiry retains existing perpetual-access behavior.
CREATE FUNCTION rwdent_private.active_clinics()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT c.id FROM public.clinicas c
  WHERE c.status = 'aprovado'
    AND (c.expira_em IS NULL OR c.expira_em > statement_timestamp())
    AND (c.user_id = (SELECT auth.uid()) OR EXISTS (
      SELECT 1 FROM public.clinica_membros m
        WHERE m.clinica_id = c.id AND m.user_id = (SELECT auth.uid()) AND m.papel = 'secretaria'
    ));
$$;
REVOKE ALL ON FUNCTION rwdent_private.active_clinics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION rwdent_private.active_clinics() TO authenticated;

-- Restrictive gates combine with the existing permissive policies using AND.
-- No global administrator override for clinical or financial data.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['agendamentos','anamnese_links','anamneses',
    'atendimentos_odonto','financeiro_config','lista_espera','log_atividades',
    'pacientes','plano_tratamento','procedimentos_dentes','profissionais']
  LOOP
    EXECUTE format(
      'CREATE POLICY rwdent_active_operational ON public.%I AS RESTRICTIVE
       FOR ALL TO authenticated
       USING (clinica_id IN (SELECT rwdent_private.active_clinics()))
       WITH CHECK (clinica_id IN (SELECT rwdent_private.active_clinics()))', t);
  END LOOP;
END
$$;
-- prontuarios obtains its clinic via the patient. The patient RLS above continues to apply.
CREATE POLICY rwdent_active_operational ON public.prontuarios AS RESTRICTIVE
FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.pacientes p WHERE p.id = prontuarios.paciente_id))
WITH CHECK (EXISTS (SELECT 1 FROM public.pacientes p WHERE p.id = prontuarios.paciente_id));

-- Staff can administer ordinary operational professional records, but the primary
-- record remains protected from creation/promotion/edit/removal by staff.
CREATE POLICY rwdent_prof_staff_nonprincipal ON public.profissionais
FOR ALL TO authenticated
USING (principal IS NOT TRUE AND clinica_id IN (SELECT rwdent_private.active_clinics()))
WITH CHECK (principal IS NOT TRUE AND clinica_id IN (SELECT rwdent_private.active_clinics()));
-- Extra restrictive checks are unnecessary for staff here: legacy member policy is SELECT only.
-- Existing owner policy and existing primary-record safeguards remain untouched.

-- Private photo gallery. Branding and account management are intentionally unchanged.
CREATE POLICY rwdent_active_gallery_gate ON storage.objects AS RESTRICTIVE
FOR ALL TO authenticated
USING (bucket_id <> 'galeria' OR (storage.foldername(name))[1] IN
  (SELECT c::text FROM rwdent_private.active_clinics() AS a(c)))
WITH CHECK (bucket_id <> 'galeria' OR (storage.foldername(name))[1] IN
  (SELECT c::text FROM rwdent_private.active_clinics() AS a(c)));
CREATE POLICY rwdent_gallery_staff_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'galeria' AND (storage.foldername(name))[1] IN
  (SELECT c::text FROM rwdent_private.active_clinics() AS a(c)));
CREATE POLICY rwdent_gallery_staff_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'galeria' AND (storage.foldername(name))[1] IN
  (SELECT c::text FROM rwdent_private.active_clinics() AS a(c)));
CREATE POLICY rwdent_gallery_staff_delete ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'galeria' AND (storage.foldername(name))[1] IN
  (SELECT c::text FROM rwdent_private.active_clinics() AS a(c)));

-- Subscription/account status is NOT subject to the operational gate.
-- Owner and verified existing system admin can still read/update; staff retain limited
-- status access through rwdent_minha_clinica, even when the clinic is suspended.
-- CHECK legacy ownership relation safely before release: never equate row id with owner uid.
ALTER POLICY clinicas_select ON public.clinicas
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));
ALTER POLICY clinicas_update ON public.clinicas
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()))
  WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));
ALTER POLICY clinicas_insert ON public.clinicas
  WITH CHECK (user_id = (SELECT auth.uid()) AND status = 'pendente'
    AND expira_em IS NULL AND mp_subscription_id IS NULL AND mp_trial_dias IS NULL);

-- Service role is intentionally separate from verified human admin. No client key
-- or clinic-owner role is accepted as an admin credential.
CREATE OR REPLACE FUNCTION public.protect_clinica_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
       AND NOT COALESCE(public.is_admin(), false) THEN
    NEW.id := OLD.id;
    NEW.status := OLD.status;
    NEW.expira_em := OLD.expira_em;
    NEW.user_id := OLD.user_id;
    NEW.mp_subscription_id := OLD.mp_subscription_id;
    NEW.mp_trial_dias := OLD.mp_trial_dias;
  END IF;
  RETURN NEW;
END
$$;
COMMIT;
