-- REVIEW ONLY. Apply after validating 01 on synthetic staging; no historical rows changed.
-- Existing public client uses these exact RPC names/arguments. Keep return signature,
-- but never return internal IDs or historical health JSON; client does not use IDs.
BEGIN;
CREATE OR REPLACE FUNCTION public.rwdent_get_anamnese_context(p_token uuid)
RETURNS TABLE(paciente_id bigint, clinica_id uuid, paciente_nome text, clinica_nome text, dados jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT NULL::bigint, NULL::uuid,
         split_part(trim(p.nome), ' ', 1), c.nome_cli, NULL::jsonb
  FROM public.anamnese_links al
  JOIN public.pacientes p ON p.id = al.paciente_id AND p.clinica_id = al.clinica_id
  JOIN public.clinicas c ON c.id = al.clinica_id
  WHERE al.token = p_token AND al.used_at IS NULL AND al.expires_at > statement_timestamp()
    AND c.status = 'aprovado'
    AND (c.expira_em IS NULL OR c.expira_em > statement_timestamp())
    AND NOT EXISTS (SELECT 1 FROM public.anamneses a WHERE a.paciente_id = p.id);
$$;

CREATE OR REPLACE FUNCTION public.rwdent_submit_anamnese(p_token uuid, p_dados jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_paciente_id bigint;
  v_clinica_id uuid;
BEGIN
  IF jsonb_typeof(p_dados) IS DISTINCT FROM 'object'
    OR octet_length(p_dados::text) > 32768
    OR jsonb_typeof(p_dados->'doencas') IS DISTINCT FROM 'object'
  THEN
    RAISE EXCEPTION 'Invalid form';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_each(p_dados) e
     WHERE e.key <> 'doencas' AND
       (jsonb_typeof(e.value) NOT IN ('string', 'null') OR length(e.value #>> '{}') > 4000))
    OR EXISTS (SELECT 1 FROM jsonb_each(p_dados->'doencas') e
      WHERE jsonb_typeof(e.value) <> 'boolean')
  THEN
    RAISE EXCEPTION 'Invalid form';
  END IF;

  -- UPDATE locks the one token row. A concurrent redemption rechecks used_at after it waits.
  UPDATE public.anamnese_links al
  SET used_at = clock_timestamp()
  FROM public.pacientes p, public.clinicas c
  WHERE al.token = p_token AND al.used_at IS NULL AND al.expires_at > clock_timestamp()
    AND p.id = al.paciente_id AND p.clinica_id = al.clinica_id AND c.id = al.clinica_id
    AND c.status = 'aprovado' AND (c.expira_em IS NULL OR c.expira_em > clock_timestamp())
  RETURNING al.paciente_id, al.clinica_id INTO v_paciente_id, v_clinica_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid or expired anamnese link'; END IF;

  -- Competing valid links for the same patient may consume only one insert opportunity.
  -- Failure aborts the same transaction (including its redemption), preserving existing data.
  INSERT INTO public.anamneses (paciente_id, clinica_id, dados)
  VALUES (v_paciente_id, v_clinica_id, p_dados)
  ON CONFLICT (paciente_id) DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid or expired anamnese link'; END IF;
END
$$;
REVOKE ALL ON FUNCTION public.rwdent_get_anamnese_context(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.rwdent_submit_anamnese(uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rwdent_get_anamnese_context(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rwdent_submit_anamnese(uuid,jsonb) TO anon, authenticated;
COMMIT;
