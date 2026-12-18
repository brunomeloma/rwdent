-- RWDent: disposable, EMPTY test database only. Schema-only metadata baseline.
-- Simulates existing app access boundaries including known legacy behavior.
-- Never expose publicly or insert any real person/clinic/payment data.
BEGIN;
DO $$
BEGIN
  IF to_regclass('auth.users') IS NULL OR to_regprocedure('auth.uid()') IS NULL OR
    NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') OR
    NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') OR
    NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role')
  THEN RAISE EXCEPTION 'Provide an empty Supabase or isolated mock auth environment'; END IF;
  IF EXISTS (
    SELECT 1 FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('admin_users', 'agendamentos', 'anamnese_links', 'anamneses', 'atendimentos_odonto', 'audit_logs', 'clinica_membros', 'clinicas', 'financeiro_config', 'financeiro_pin_secreto', 'lista_espera', 'log_atividades', 'pacientes', 'plano_tratamento', 'procedimentos_dentes', 'profissionais', 'prontuarios', 'push_enviados', 'push_subscriptions')
  ) THEN RAISE EXCEPTION 'Refusing bootstrap on existing RWDent tables'; END IF;
END
$$;
SET LOCAL search_path = public, pg_catalog;

CREATE SEQUENCE public.agendamentos_id_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1 NO CYCLE;

CREATE SEQUENCE public.atendimentos_odonto_id_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1 NO CYCLE;

CREATE SEQUENCE public.audit_logs_id_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1 NO CYCLE;

CREATE SEQUENCE public.financeiro_config_id_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1 NO CYCLE;

CREATE SEQUENCE public.pacientes_id_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1 NO CYCLE;

CREATE SEQUENCE public.plano_tratamento_id_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1 NO CYCLE;

CREATE SEQUENCE public.procedimentos_dentes_id_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1 NO CYCLE;

CREATE SEQUENCE public.profissionais_id_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1 NO CYCLE;

CREATE SEQUENCE public.prontuarios_id_seq AS bigint INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1 NO CYCLE;

CREATE TABLE public.admin_users (
  user_id uuid NOT NULL,
  email text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.agendamentos (
  id bigint DEFAULT nextval('public.agendamentos_id_seq'::regclass) NOT NULL,
  clinica_id uuid,
  paciente_id bigint,
  nome text NOT NULL,
  telefone text,
  prof_id bigint,
  prof_nome text,
  prof_cor text DEFAULT '#d4735a'::text,
  data date NOT NULL,
  horario text NOT NULL,
  procedimento text,
  obs text,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.anamnese_links (
  token uuid DEFAULT gen_random_uuid() NOT NULL,
  paciente_id bigint NOT NULL,
  clinica_id uuid NOT NULL,
  expires_at timestamp with time zone DEFAULT (now() + '7 days'::interval) NOT NULL,
  used_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.anamneses (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  paciente_id bigint NOT NULL,
  clinica_id uuid NOT NULL,
  dados jsonb,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.atendimentos_odonto (
  id bigint DEFAULT nextval('public.atendimentos_odonto_id_seq'::regclass) NOT NULL,
  clinica_id uuid,
  paciente_id bigint,
  data date NOT NULL,
  procedimentos text NOT NULL,
  obs text DEFAULT ''::text,
  profissional_id bigint,
  profissional_nome text DEFAULT ''::text,
  dentes_tratados text DEFAULT '[]'::text,
  created_at timestamp with time zone DEFAULT now(),
  assinaturas text DEFAULT '{}'::text
);

CREATE TABLE public.audit_logs (
  id bigint DEFAULT nextval('public.audit_logs_id_seq'::regclass) NOT NULL,
  clinica_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  tabela text NOT NULL,
  acao text NOT NULL,
  dados_antigos jsonb,
  dados_novos jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamp without time zone DEFAULT now()
);

CREATE TABLE public.clinica_membros (
  user_id uuid NOT NULL,
  clinica_id uuid NOT NULL,
  papel text DEFAULT 'secretaria'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.clinicas (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid,
  nome_cli text NOT NULL,
  nome_resp text NOT NULL,
  email text NOT NULL,
  telefone text,
  status text DEFAULT 'pendente'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  endereco text DEFAULT ''::text,
  maps_link text DEFAULT ''::text,
  expira_em timestamp with time zone,
  mp_subscription_id text,
  mp_trial_dias integer,
  logo_url text,
  cor_marca text,
  lembrete_minutos integer DEFAULT 15 NOT NULL
);

CREATE TABLE public.financeiro_config (
  id bigint DEFAULT nextval('public.financeiro_config_id_seq'::regclass) NOT NULL,
  procs text DEFAULT '[]'::text,
  mats text DEFAULT '[]'::text,
  estoque text DEFAULT '{}'::text,
  proc_insumos text DEFAULT '{}'::text,
  vendas text DEFAULT '[]'::text,
  cfg text DEFAULT '{}'::text,
  taxas_cfg text DEFAULT '{}'::text,
  updated_at timestamp with time zone DEFAULT now(),
  combos text DEFAULT '[]'::text,
  desc_cfg text DEFAULT '{}'::text,
  clinica_id uuid,
  despesas text DEFAULT '[]'::text
);

CREATE TABLE public.financeiro_pin_secreto (
  clinica_id uuid NOT NULL,
  pin_hash text NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL,
  tentativas_erradas integer DEFAULT 0 NOT NULL,
  bloqueado_ate timestamp with time zone
);

CREATE TABLE public.lista_espera (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  clinica_id uuid NOT NULL,
  paciente_id bigint,
  nome text NOT NULL,
  telefone text,
  procedimento text,
  profissional_id bigint,
  obs text,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.log_atividades (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  clinica_id uuid,
  usuario text,
  acao text NOT NULL,
  detalhe text,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.pacientes (
  id bigint DEFAULT nextval('public.pacientes_id_seq'::regclass) NOT NULL,
  clinica_id uuid,
  nome text NOT NULL,
  nascimento date,
  telefone text,
  email text,
  plano text,
  cpf text,
  notas text,
  created_at timestamp with time zone DEFAULT now(),
  termo_consentimento jsonb,
  arquivado boolean DEFAULT false,
  arquivado_em timestamp with time zone
);

CREATE TABLE public.plano_tratamento (
  id bigint DEFAULT nextval('public.plano_tratamento_id_seq'::regclass) NOT NULL,
  clinica_id uuid,
  paciente_id bigint,
  dente text NOT NULL,
  face text DEFAULT '–'::text,
  procedimento text NOT NULL,
  descricao text DEFAULT ''::text,
  valor text DEFAULT '0,00'::text,
  status text DEFAULT 'pendente'::text,
  created_at timestamp with time zone DEFAULT now(),
  valor_unit text DEFAULT '0,00'::text,
  quantidade_dentes integer DEFAULT 1,
  data_aprovado timestamp with time zone,
  data_realizado timestamp with time zone
);

CREATE TABLE public.procedimentos_dentes (
  id bigint DEFAULT nextval('public.procedimentos_dentes_id_seq'::regclass) NOT NULL,
  clinica_id uuid,
  paciente_id bigint,
  dente integer NOT NULL,
  condicao text DEFAULT ''::text,
  procedimento text DEFAULT ''::text,
  obs text DEFAULT ''::text,
  data date NOT NULL,
  profissional_id bigint,
  profissional_nome text DEFAULT ''::text,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.profissionais (
  id bigint DEFAULT nextval('public.profissionais_id_seq'::regclass) NOT NULL,
  clinica_id uuid,
  nome text NOT NULL,
  especialidade text NOT NULL,
  cro text DEFAULT ''::text,
  cor text DEFAULT '#d4735a'::text,
  principal boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.prontuarios (
  id bigint DEFAULT nextval('public.prontuarios_id_seq'::regclass) NOT NULL,
  clinica_id uuid,
  paciente_id bigint,
  nome_paciente text,
  cpf text,
  telefone text,
  email text,
  plano text,
  titulo text NOT NULL,
  data date NOT NULL,
  status text DEFAULT 'Aberto'::text,
  profissional_id bigint,
  procedimento text,
  historia_clinica text,
  alergias text,
  medicamentos text,
  cirurgias text,
  doencas text,
  habitos text,
  odontograma text,
  exame_extra_oral text,
  exame_intra_oral text,
  exame_periodontal text,
  exame_atm text,
  plano_tratamento text,
  diagnostico text,
  orientacoes text,
  observacoes text,
  created_at timestamp with time zone DEFAULT now()
);

CREATE TABLE public.push_enviados (
  agendamento_id bigint NOT NULL,
  tipo text DEFAULT '15min'::text NOT NULL,
  enviado_em timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.push_subscriptions (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  clinica_id uuid NOT NULL,
  user_id uuid NOT NULL,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER SEQUENCE public.agendamentos_id_seq OWNED BY public.agendamentos.id;
ALTER SEQUENCE public.atendimentos_odonto_id_seq OWNED BY public.atendimentos_odonto.id;
ALTER SEQUENCE public.audit_logs_id_seq OWNED BY public.audit_logs.id;
ALTER SEQUENCE public.financeiro_config_id_seq OWNED BY public.financeiro_config.id;
ALTER SEQUENCE public.pacientes_id_seq OWNED BY public.pacientes.id;
ALTER SEQUENCE public.plano_tratamento_id_seq OWNED BY public.plano_tratamento.id;
ALTER SEQUENCE public.procedimentos_dentes_id_seq OWNED BY public.procedimentos_dentes.id;
ALTER SEQUENCE public.profissionais_id_seq OWNED BY public.profissionais.id;
ALTER SEQUENCE public.prontuarios_id_seq OWNED BY public.prontuarios.id;

ALTER TABLE public.admin_users ADD CONSTRAINT admin_users_email_key UNIQUE (email);

ALTER TABLE public.admin_users ADD CONSTRAINT admin_users_pkey PRIMARY KEY (user_id);

ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_pkey PRIMARY KEY (id);

ALTER TABLE public.anamnese_links ADD CONSTRAINT anamnese_links_pkey PRIMARY KEY (token);

ALTER TABLE public.anamneses ADD CONSTRAINT anamneses_paciente_id_key UNIQUE (paciente_id);

ALTER TABLE public.anamneses ADD CONSTRAINT anamneses_pkey PRIMARY KEY (id);

ALTER TABLE public.atendimentos_odonto ADD CONSTRAINT atendimentos_odonto_pkey PRIMARY KEY (id);

ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_acao_check CHECK ((acao = ANY (ARRAY['SELECT'::text, 'INSERT'::text, 'UPDATE'::text, 'DELETE'::text])));

ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_pkey PRIMARY KEY (id);

ALTER TABLE public.clinica_membros ADD CONSTRAINT clinica_membros_papel_check CHECK ((papel = 'secretaria'::text));

ALTER TABLE public.clinica_membros ADD CONSTRAINT clinica_membros_pkey PRIMARY KEY (user_id, clinica_id);

ALTER TABLE public.clinicas ADD CONSTRAINT clinicas_lembrete_minutos_check CHECK ((lembrete_minutos = ANY (ARRAY[15, 30, 60])));

ALTER TABLE public.clinicas ADD CONSTRAINT clinicas_pkey PRIMARY KEY (id);

ALTER TABLE public.financeiro_config ADD CONSTRAINT financeiro_config_pkey PRIMARY KEY (id);

ALTER TABLE public.financeiro_pin_secreto ADD CONSTRAINT financeiro_pin_secreto_pkey PRIMARY KEY (clinica_id);

ALTER TABLE public.lista_espera ADD CONSTRAINT lista_espera_pkey PRIMARY KEY (id);

ALTER TABLE public.log_atividades ADD CONSTRAINT log_atividades_pkey PRIMARY KEY (id);

ALTER TABLE public.pacientes ADD CONSTRAINT pacientes_pkey PRIMARY KEY (id);

ALTER TABLE public.plano_tratamento ADD CONSTRAINT plano_tratamento_pkey PRIMARY KEY (id);

ALTER TABLE public.procedimentos_dentes ADD CONSTRAINT procedimentos_dentes_pkey PRIMARY KEY (id);

ALTER TABLE public.profissionais ADD CONSTRAINT profissionais_pkey PRIMARY KEY (id);

ALTER TABLE public.prontuarios ADD CONSTRAINT prontuarios_pkey PRIMARY KEY (id);

ALTER TABLE public.push_enviados ADD CONSTRAINT push_enviados_pkey PRIMARY KEY (agendamento_id, tipo);

ALTER TABLE public.push_subscriptions ADD CONSTRAINT push_subscriptions_endpoint_key UNIQUE (endpoint);

ALTER TABLE public.push_subscriptions ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);

ALTER TABLE public.admin_users ADD CONSTRAINT admin_users_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.pacientes(id) ON DELETE SET NULL;

ALTER TABLE public.agendamentos ADD CONSTRAINT agendamentos_prof_id_fkey FOREIGN KEY (prof_id) REFERENCES public.profissionais(id) ON DELETE SET NULL;

ALTER TABLE public.anamnese_links ADD CONSTRAINT anamnese_links_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.anamnese_links ADD CONSTRAINT anamnese_links_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.pacientes(id) ON DELETE CASCADE;

ALTER TABLE public.atendimentos_odonto ADD CONSTRAINT atendimentos_odonto_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.atendimentos_odonto ADD CONSTRAINT atendimentos_odonto_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.pacientes(id) ON DELETE CASCADE;

ALTER TABLE public.atendimentos_odonto ADD CONSTRAINT atendimentos_odonto_profissional_id_fkey FOREIGN KEY (profissional_id) REFERENCES public.profissionais(id) ON DELETE SET NULL;

ALTER TABLE public.audit_logs ADD CONSTRAINT audit_logs_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.clinica_membros ADD CONSTRAINT clinica_membros_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.clinica_membros ADD CONSTRAINT clinica_membros_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.clinicas ADD CONSTRAINT clinicas_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.financeiro_config ADD CONSTRAINT financeiro_config_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.financeiro_pin_secreto ADD CONSTRAINT financeiro_pin_secreto_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.lista_espera ADD CONSTRAINT lista_espera_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.lista_espera ADD CONSTRAINT lista_espera_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.pacientes(id) ON DELETE SET NULL;

ALTER TABLE public.log_atividades ADD CONSTRAINT log_atividades_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id);

ALTER TABLE public.pacientes ADD CONSTRAINT pacientes_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.plano_tratamento ADD CONSTRAINT plano_tratamento_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.plano_tratamento ADD CONSTRAINT plano_tratamento_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.pacientes(id) ON DELETE CASCADE;

ALTER TABLE public.procedimentos_dentes ADD CONSTRAINT procedimentos_dentes_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.procedimentos_dentes ADD CONSTRAINT procedimentos_dentes_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.pacientes(id) ON DELETE CASCADE;

ALTER TABLE public.procedimentos_dentes ADD CONSTRAINT procedimentos_dentes_profissional_id_fkey FOREIGN KEY (profissional_id) REFERENCES public.profissionais(id) ON DELETE SET NULL;

ALTER TABLE public.profissionais ADD CONSTRAINT profissionais_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.prontuarios ADD CONSTRAINT prontuarios_clinica_id_fkey FOREIGN KEY (clinica_id) REFERENCES public.clinicas(id) ON DELETE CASCADE;

ALTER TABLE public.prontuarios ADD CONSTRAINT prontuarios_paciente_id_fkey FOREIGN KEY (paciente_id) REFERENCES public.pacientes(id) ON DELETE CASCADE;

ALTER TABLE public.prontuarios ADD CONSTRAINT prontuarios_profissional_id_fkey FOREIGN KEY (profissional_id) REFERENCES public.profissionais(id) ON DELETE SET NULL;

CREATE INDEX idx_agendamentos_clinica_id ON public.agendamentos USING btree (clinica_id);

CREATE INDEX idx_agendamentos_paciente_id ON public.agendamentos USING btree (paciente_id);

CREATE INDEX idx_agendamentos_prof_id ON public.agendamentos USING btree (prof_id);

CREATE INDEX idx_anamnese_links_clinica_id ON public.anamnese_links USING btree (clinica_id);

CREATE INDEX idx_anamnese_links_expires_at ON public.anamnese_links USING btree (expires_at);

CREATE INDEX idx_anamnese_links_paciente_id ON public.anamnese_links USING btree (paciente_id);

CREATE INDEX idx_atendimentos_odonto_clinica_id ON public.atendimentos_odonto USING btree (clinica_id);

CREATE INDEX idx_atendimentos_odonto_paciente_id ON public.atendimentos_odonto USING btree (paciente_id);

CREATE INDEX idx_atendimentos_odonto_profissional_id ON public.atendimentos_odonto USING btree (profissional_id);

CREATE INDEX idx_audit_logs_clinica_id ON public.audit_logs USING btree (clinica_id);

CREATE INDEX idx_audit_logs_created_at ON public.audit_logs USING btree (created_at DESC);

CREATE INDEX idx_audit_logs_tabela ON public.audit_logs USING btree (tabela);

CREATE INDEX idx_audit_logs_usuario_id ON public.audit_logs USING btree (usuario_id);

CREATE INDEX idx_clinica_membros_clinica ON public.clinica_membros USING btree (clinica_id);

CREATE INDEX idx_clinica_membros_user ON public.clinica_membros USING btree (user_id);

CREATE INDEX idx_clinicas_user_id ON public.clinicas USING btree (user_id);

CREATE UNIQUE INDEX clinicas_user_id_key ON public.clinicas USING btree (user_id);

CREATE INDEX idx_financeiro_config_clinica_id ON public.financeiro_config USING btree (clinica_id);

CREATE INDEX idx_lista_espera_clinica_id ON public.lista_espera USING btree (clinica_id);

CREATE INDEX idx_lista_espera_paciente_id ON public.lista_espera USING btree (paciente_id);

CREATE INDEX idx_log_atividades_clinica ON public.log_atividades USING btree (clinica_id, created_at DESC);

CREATE INDEX idx_pacientes_arquivado ON public.pacientes USING btree (clinica_id, arquivado);

CREATE INDEX idx_plano_tratamento_clinica_id ON public.plano_tratamento USING btree (clinica_id);

CREATE INDEX idx_plano_tratamento_paciente_id ON public.plano_tratamento USING btree (paciente_id);

CREATE INDEX idx_procedimentos_dentes_clinica_id ON public.procedimentos_dentes USING btree (clinica_id);

CREATE INDEX idx_procedimentos_dentes_paciente_id ON public.procedimentos_dentes USING btree (paciente_id);

CREATE INDEX idx_procedimentos_dentes_profissional_id ON public.procedimentos_dentes USING btree (profissional_id);

CREATE INDEX idx_profissionais_clinica_id ON public.profissionais USING btree (clinica_id);

CREATE INDEX idx_prontuarios_clinica_id ON public.prontuarios USING btree (clinica_id);

CREATE INDEX idx_prontuarios_paciente_id ON public.prontuarios USING btree (paciente_id);

CREATE INDEX idx_prontuarios_profissional_id ON public.prontuarios USING btree (profissional_id);

CREATE INDEX idx_push_sub_clinica ON public.push_subscriptions USING btree (clinica_id);

CREATE INDEX idx_push_sub_user ON public.push_subscriptions USING btree (user_id);

-- Keep the same application entry points, but never copy personal admin IDs.
CREATE OR REPLACE FUNCTION public.financeiro_pin_registrar_erro(p_clinica_id uuid)
 RETURNS TABLE(tentativas_erradas integer, bloqueado_ate timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  UPDATE public.financeiro_pin_secreto AS f
  SET tentativas_erradas = CASE WHEN f.tentativas_erradas + 1 >= 5 THEN 0 ELSE f.tentativas_erradas + 1 END,
      bloqueado_ate       = CASE WHEN f.tentativas_erradas + 1 >= 5 THEN now() + interval '15 minutes' ELSE f.bloqueado_ate END
  WHERE f.clinica_id = p_clinica_id
  RETURNING f.tentativas_erradas, f.bloqueado_ate;
END;
$function$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.clinicas (user_id, nome_resp, nome_cli, email, telefone, status)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nome_resp', ''),
    coalesce(new.raw_user_meta_data->>'nome_cli',  ''),
    new.email,
    coalesce(new.raw_user_meta_data->>'telefone',  ''),
    'pendente'
  )
  on conflict (user_id) do nothing;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.admin_users
    where user_id = auth.uid()
  );
$function$;

CREATE OR REPLACE FUNCTION public.meu_papel(p_clinica_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when exists (select 1 from public.clinicas c where c.id = p_clinica_id and c.user_id = auth.uid())
      then 'dono'
    when exists (select 1 from public.clinica_membros m where m.clinica_id = p_clinica_id and m.user_id = auth.uid())
      then (select papel from public.clinica_membros m where m.clinica_id = p_clinica_id and m.user_id = auth.uid())
    else null
  end;
$function$;

CREATE OR REPLACE FUNCTION public.my_clinica_ids()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select id from public.clinicas where user_id = auth.uid() $function$;

CREATE OR REPLACE FUNCTION public.protect_clinica_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then
    new.status    := old.status;
    new.expira_em := old.expira_em;
    new.user_id   := old.user_id;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.rwdent_e_dono(p_clinica_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.clinicas c
                 where c.id = p_clinica_id and c.user_id = auth.uid());
$function$;

CREATE OR REPLACE FUNCTION public.rwdent_get_anamnese_context(p_token uuid)
 RETURNS TABLE(paciente_id bigint, clinica_id uuid, paciente_nome text, clinica_nome text, dados jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select
    al.paciente_id,
    al.clinica_id,
    p.nome as paciente_nome,
    c.nome_cli as clinica_nome,
    a.dados
  from public.anamnese_links al
  join public.pacientes p on p.id = al.paciente_id and p.clinica_id = al.clinica_id
  join public.clinicas c on c.id = al.clinica_id
  left join public.anamneses a on a.paciente_id = al.paciente_id and a.clinica_id = al.clinica_id
  where al.token = p_token
    and al.expires_at > now()
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.rwdent_is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1
    from public.admin_users
    where user_id = auth.uid()
  );
$function$;

CREATE OR REPLACE FUNCTION public.rwdent_minha_clinica()
 RETURNS TABLE(id uuid, nome_cli text, nome_resp text, logo_url text, cor_marca text, status text, expira_em timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select c.id, c.nome_cli, c.nome_resp, c.logo_url, c.cor_marca, c.status, c.expira_em
  from public.clinicas c
  where c.id in (select clinica_id from public.clinica_membros where user_id = auth.uid())
     or c.user_id = auth.uid()
  order by (case when c.id in (select clinica_id from public.clinica_membros where user_id = auth.uid())
                 then 0 else 1 end)
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION public.rwdent_submit_anamnese(p_token uuid, p_dados jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_paciente_id bigint;
  v_clinica_id uuid;
begin
  select paciente_id, clinica_id
    into v_paciente_id, v_clinica_id
  from public.anamnese_links
  where token = p_token
    and expires_at > now()
  limit 1;

  if v_paciente_id is null or v_clinica_id is null then
    raise exception 'Invalid or expired anamnese link';
  end if;

  insert into public.anamneses (paciente_id, clinica_id, dados)
  values (v_paciente_id, v_clinica_id, p_dados)
  on conflict (paciente_id)
  do update set
    clinica_id = excluded.clinica_id,
    dados = excluded.dados;

  update public.anamnese_links
  set used_at = now()
  where token = p_token;
end;
$function$;

CREATE OR REPLACE FUNCTION public.rwdent_user_clinica_ids()
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select id
  from public.clinicas
  where user_id = auth.uid();
$function$;

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TRIGGER trg_protect_clinica BEFORE UPDATE ON public.clinicas FOR EACH ROW EXECUTE FUNCTION public.protect_clinica_fields();

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agendamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.anamnese_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.anamneses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atendimentos_odonto ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinica_membros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinicas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financeiro_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financeiro_pin_secreto ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lista_espera ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.log_atividades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pacientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plano_tratamento ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.procedimentos_dentes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profissionais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prontuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_enviados ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY admin_users_self_read ON public.admin_users AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid)));

CREATE POLICY agendamentos_acesso ON public.agendamentos AS PERMISSIVE FOR ALL TO authenticated USING (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid)))))) WITH CHECK (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid))))));

CREATE POLICY anamnese_links_acesso ON public.anamnese_links AS PERMISSIVE FOR ALL TO authenticated USING (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid)))))) WITH CHECK (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid))))));

CREATE POLICY anamneses_acesso ON public.anamneses AS PERMISSIVE FOR ALL TO authenticated USING (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid)))))) WITH CHECK (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid))))));

CREATE POLICY atendimentos_odonto_acesso ON public.atendimentos_odonto AS PERMISSIVE FOR ALL TO authenticated USING (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid)))))) WITH CHECK (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid))))));

CREATE POLICY audit_logs_delete_admin_only ON public.audit_logs AS PERMISSIVE FOR DELETE TO PUBLIC USING ((( SELECT auth.role() AS role) = 'service_role'::text));

CREATE POLICY audit_logs_rls ON public.audit_logs AS PERMISSIVE FOR ALL TO authenticated USING (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR ( SELECT public.is_admin() AS is_admin))) WITH CHECK (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR ( SELECT public.is_admin() AS is_admin)));

CREATE POLICY clinica_membros_owner_delete ON public.clinica_membros AS PERMISSIVE FOR DELETE TO authenticated USING (public.rwdent_e_dono(clinica_id));

CREATE POLICY clinica_membros_owner_insert ON public.clinica_membros AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (public.rwdent_e_dono(clinica_id));

CREATE POLICY clinica_membros_self_select ON public.clinica_membros AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR public.rwdent_e_dono(clinica_id)));

CREATE POLICY clinicas_delete ON public.clinicas AS PERMISSIVE FOR DELETE TO authenticated USING ((( SELECT public.is_admin() AS is_admin) OR (( SELECT auth.role() AS role) = 'service_role'::text)));

CREATE POLICY clinicas_insert ON public.clinicas AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((((user_id = ( SELECT auth.uid() AS uid)) AND (status = 'pendente'::text)) OR (id = ( SELECT auth.uid() AS uid))));

CREATE POLICY clinicas_membro_select ON public.clinicas AS PERMISSIVE FOR SELECT TO authenticated USING (false);

CREATE POLICY clinicas_select ON public.clinicas AS PERMISSIVE FOR SELECT TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR (id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.is_admin() AS is_admin) OR (( SELECT auth.role() AS role) = 'service_role'::text)));

CREATE POLICY clinicas_update ON public.clinicas AS PERMISSIVE FOR UPDATE TO authenticated USING (((user_id = ( SELECT auth.uid() AS uid)) OR (id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.is_admin() AS is_admin) OR (( SELECT auth.role() AS role) = 'service_role'::text))) WITH CHECK (((user_id = ( SELECT auth.uid() AS uid)) OR (id = ( SELECT auth.uid() AS uid)) OR ( SELECT public.is_admin() AS is_admin) OR (( SELECT auth.role() AS role) = 'service_role'::text)));

CREATE POLICY financeiro_config_acesso ON public.financeiro_config AS PERMISSIVE FOR ALL TO authenticated USING (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid)))))) WITH CHECK (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid))))));

CREATE POLICY lista_espera_acesso ON public.lista_espera AS PERMISSIVE FOR ALL TO authenticated USING (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid)))))) WITH CHECK (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid))))));

CREATE POLICY log_atividades_acesso ON public.log_atividades AS PERMISSIVE FOR ALL TO authenticated USING (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid)))))) WITH CHECK (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid))))));

CREATE POLICY pacientes_acesso ON public.pacientes AS PERMISSIVE FOR ALL TO authenticated USING (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid)))))) WITH CHECK (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid))))));

CREATE POLICY plano_tratamento_acesso ON public.plano_tratamento AS PERMISSIVE FOR ALL TO authenticated USING (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid)))))) WITH CHECK (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid))))));

CREATE POLICY procedimentos_dentes_acesso ON public.procedimentos_dentes AS PERMISSIVE FOR ALL TO authenticated USING (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid)))))) WITH CHECK (((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid))))));

CREATE POLICY profissionais_membro_ler ON public.profissionais AS PERMISSIVE FOR SELECT TO authenticated USING ((clinica_id IN ( SELECT clinica_membros.clinica_id
   FROM public.clinica_membros
  WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid)))));

CREATE POLICY profissionais_rls ON public.profissionais AS PERMISSIVE FOR ALL TO authenticated USING ((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids))) WITH CHECK ((clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)));

CREATE POLICY prontuarios_acesso ON public.prontuarios AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.pacientes pa
  WHERE ((pa.id = prontuarios.paciente_id) AND ((pa.clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (pa.clinica_id IN ( SELECT clinica_membros.clinica_id
           FROM public.clinica_membros
          WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid))))))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.pacientes pa
  WHERE ((pa.id = prontuarios.paciente_id) AND ((pa.clinica_id IN ( SELECT public.my_clinica_ids() AS my_clinica_ids)) OR (pa.clinica_id IN ( SELECT clinica_membros.clinica_id
           FROM public.clinica_membros
          WHERE (clinica_membros.user_id = ( SELECT auth.uid() AS uid)))))))));

CREATE POLICY push_enviados_ninguem ON public.push_enviados AS PERMISSIVE FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE POLICY push_sub_proprias ON public.push_subscriptions AS PERMISSIVE FOR ALL TO authenticated USING ((user_id = ( SELECT auth.uid() AS uid))) WITH CHECK ((user_id = ( SELECT auth.uid() AS uid)));

-- Reset platform defaults; reproduce only privileges used by app/DML, not
-- legacy TRUNCATE/MAINTAIN/REFERENCES/TRIGGER grants to web roles.
REVOKE ALL ON SEQUENCE public.agendamentos_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.atendimentos_odonto_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.audit_logs_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.financeiro_config_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.lista_espera_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.log_atividades_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.pacientes_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.plano_tratamento_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.procedimentos_dentes_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.profissionais_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.prontuarios_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.push_subscriptions_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.admin_users FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.agendamentos FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.anamnese_links FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.anamneses FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.atendimentos_odonto FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.clinica_membros FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.clinicas FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.financeiro_config FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.financeiro_pin_secreto FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.lista_espera FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.log_atividades FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.pacientes FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.plano_tratamento FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.procedimentos_dentes FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.profissionais FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.prontuarios FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.push_enviados FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.push_subscriptions FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.financeiro_pin_registrar_erro(p_clinica_id uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.meu_papel(p_clinica_id uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.my_clinica_ids() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.protect_clinica_fields() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.rwdent_e_dono(p_clinica_id uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.rwdent_get_anamnese_context(p_token uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.rwdent_is_admin() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.rwdent_minha_clinica() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.rwdent_submit_anamnese(p_token uuid, p_dados jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.rwdent_user_clinica_ids() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.financeiro_pin_registrar_erro(p_clinica_id uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO anon;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO service_role;
GRANT EXECUTE ON FUNCTION public.meu_papel(p_clinica_id uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.meu_papel(p_clinica_id uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.meu_papel(p_clinica_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.meu_papel(p_clinica_id uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.my_clinica_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_clinica_ids() TO service_role;
GRANT EXECUTE ON FUNCTION public.protect_clinica_fields() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.protect_clinica_fields() TO anon;
GRANT EXECUTE ON FUNCTION public.protect_clinica_fields() TO authenticated;
GRANT EXECUTE ON FUNCTION public.protect_clinica_fields() TO service_role;
GRANT EXECUTE ON FUNCTION public.rwdent_e_dono(p_clinica_id uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.rwdent_e_dono(p_clinica_id uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.rwdent_e_dono(p_clinica_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rwdent_e_dono(p_clinica_id uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.rwdent_get_anamnese_context(p_token uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.rwdent_get_anamnese_context(p_token uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.rwdent_get_anamnese_context(p_token uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rwdent_get_anamnese_context(p_token uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.rwdent_is_admin() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.rwdent_is_admin() TO anon;
GRANT EXECUTE ON FUNCTION public.rwdent_is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rwdent_is_admin() TO service_role;
GRANT EXECUTE ON FUNCTION public.rwdent_minha_clinica() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.rwdent_minha_clinica() TO anon;
GRANT EXECUTE ON FUNCTION public.rwdent_minha_clinica() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rwdent_minha_clinica() TO service_role;
GRANT EXECUTE ON FUNCTION public.rwdent_submit_anamnese(p_token uuid, p_dados jsonb) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.rwdent_submit_anamnese(p_token uuid, p_dados jsonb) TO anon;
GRANT EXECUTE ON FUNCTION public.rwdent_submit_anamnese(p_token uuid, p_dados jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rwdent_submit_anamnese(p_token uuid, p_dados jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.rwdent_user_clinica_ids() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.rwdent_user_clinica_ids() TO anon;
GRANT EXECUTE ON FUNCTION public.rwdent_user_clinica_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.rwdent_user_clinica_ids() TO service_role;
GRANT SELECT ON SEQUENCE public.agendamentos_id_seq TO anon;
GRANT SELECT ON SEQUENCE public.agendamentos_id_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.agendamentos_id_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.agendamentos_id_seq TO anon;
GRANT UPDATE ON SEQUENCE public.agendamentos_id_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.agendamentos_id_seq TO service_role;
GRANT USAGE ON SEQUENCE public.agendamentos_id_seq TO anon;
GRANT USAGE ON SEQUENCE public.agendamentos_id_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.agendamentos_id_seq TO service_role;
GRANT SELECT ON SEQUENCE public.atendimentos_odonto_id_seq TO anon;
GRANT SELECT ON SEQUENCE public.atendimentos_odonto_id_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.atendimentos_odonto_id_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.atendimentos_odonto_id_seq TO anon;
GRANT UPDATE ON SEQUENCE public.atendimentos_odonto_id_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.atendimentos_odonto_id_seq TO service_role;
GRANT USAGE ON SEQUENCE public.atendimentos_odonto_id_seq TO anon;
GRANT USAGE ON SEQUENCE public.atendimentos_odonto_id_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.atendimentos_odonto_id_seq TO service_role;
GRANT SELECT ON SEQUENCE public.audit_logs_id_seq TO anon;
GRANT SELECT ON SEQUENCE public.audit_logs_id_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.audit_logs_id_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.audit_logs_id_seq TO anon;
GRANT UPDATE ON SEQUENCE public.audit_logs_id_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.audit_logs_id_seq TO service_role;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO anon;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.audit_logs_id_seq TO service_role;
GRANT SELECT ON SEQUENCE public.financeiro_config_id_seq TO anon;
GRANT SELECT ON SEQUENCE public.financeiro_config_id_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.financeiro_config_id_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.financeiro_config_id_seq TO anon;
GRANT UPDATE ON SEQUENCE public.financeiro_config_id_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.financeiro_config_id_seq TO service_role;
GRANT USAGE ON SEQUENCE public.financeiro_config_id_seq TO anon;
GRANT USAGE ON SEQUENCE public.financeiro_config_id_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.financeiro_config_id_seq TO service_role;
GRANT SELECT ON SEQUENCE public.lista_espera_id_seq TO anon;
GRANT SELECT ON SEQUENCE public.lista_espera_id_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.lista_espera_id_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.lista_espera_id_seq TO anon;
GRANT UPDATE ON SEQUENCE public.lista_espera_id_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.lista_espera_id_seq TO service_role;
GRANT USAGE ON SEQUENCE public.lista_espera_id_seq TO anon;
GRANT USAGE ON SEQUENCE public.lista_espera_id_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.lista_espera_id_seq TO service_role;
GRANT SELECT ON SEQUENCE public.log_atividades_id_seq TO anon;
GRANT SELECT ON SEQUENCE public.log_atividades_id_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.log_atividades_id_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.log_atividades_id_seq TO anon;
GRANT UPDATE ON SEQUENCE public.log_atividades_id_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.log_atividades_id_seq TO service_role;
GRANT USAGE ON SEQUENCE public.log_atividades_id_seq TO anon;
GRANT USAGE ON SEQUENCE public.log_atividades_id_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.log_atividades_id_seq TO service_role;
GRANT SELECT ON SEQUENCE public.pacientes_id_seq TO anon;
GRANT SELECT ON SEQUENCE public.pacientes_id_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.pacientes_id_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.pacientes_id_seq TO anon;
GRANT UPDATE ON SEQUENCE public.pacientes_id_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.pacientes_id_seq TO service_role;
GRANT USAGE ON SEQUENCE public.pacientes_id_seq TO anon;
GRANT USAGE ON SEQUENCE public.pacientes_id_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.pacientes_id_seq TO service_role;
GRANT SELECT ON SEQUENCE public.plano_tratamento_id_seq TO anon;
GRANT SELECT ON SEQUENCE public.plano_tratamento_id_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.plano_tratamento_id_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.plano_tratamento_id_seq TO anon;
GRANT UPDATE ON SEQUENCE public.plano_tratamento_id_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.plano_tratamento_id_seq TO service_role;
GRANT USAGE ON SEQUENCE public.plano_tratamento_id_seq TO anon;
GRANT USAGE ON SEQUENCE public.plano_tratamento_id_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.plano_tratamento_id_seq TO service_role;
GRANT SELECT ON SEQUENCE public.procedimentos_dentes_id_seq TO anon;
GRANT SELECT ON SEQUENCE public.procedimentos_dentes_id_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.procedimentos_dentes_id_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.procedimentos_dentes_id_seq TO anon;
GRANT UPDATE ON SEQUENCE public.procedimentos_dentes_id_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.procedimentos_dentes_id_seq TO service_role;
GRANT USAGE ON SEQUENCE public.procedimentos_dentes_id_seq TO anon;
GRANT USAGE ON SEQUENCE public.procedimentos_dentes_id_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.procedimentos_dentes_id_seq TO service_role;
GRANT SELECT ON SEQUENCE public.profissionais_id_seq TO anon;
GRANT SELECT ON SEQUENCE public.profissionais_id_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.profissionais_id_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.profissionais_id_seq TO anon;
GRANT UPDATE ON SEQUENCE public.profissionais_id_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.profissionais_id_seq TO service_role;
GRANT USAGE ON SEQUENCE public.profissionais_id_seq TO anon;
GRANT USAGE ON SEQUENCE public.profissionais_id_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.profissionais_id_seq TO service_role;
GRANT SELECT ON SEQUENCE public.prontuarios_id_seq TO anon;
GRANT SELECT ON SEQUENCE public.prontuarios_id_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.prontuarios_id_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.prontuarios_id_seq TO anon;
GRANT UPDATE ON SEQUENCE public.prontuarios_id_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.prontuarios_id_seq TO service_role;
GRANT USAGE ON SEQUENCE public.prontuarios_id_seq TO anon;
GRANT USAGE ON SEQUENCE public.prontuarios_id_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.prontuarios_id_seq TO service_role;
GRANT SELECT ON SEQUENCE public.push_subscriptions_id_seq TO anon;
GRANT SELECT ON SEQUENCE public.push_subscriptions_id_seq TO authenticated;
GRANT SELECT ON SEQUENCE public.push_subscriptions_id_seq TO service_role;
GRANT UPDATE ON SEQUENCE public.push_subscriptions_id_seq TO anon;
GRANT UPDATE ON SEQUENCE public.push_subscriptions_id_seq TO authenticated;
GRANT UPDATE ON SEQUENCE public.push_subscriptions_id_seq TO service_role;
GRANT USAGE ON SEQUENCE public.push_subscriptions_id_seq TO anon;
GRANT USAGE ON SEQUENCE public.push_subscriptions_id_seq TO authenticated;
GRANT USAGE ON SEQUENCE public.push_subscriptions_id_seq TO service_role;
GRANT DELETE ON TABLE public.admin_users TO anon;
GRANT DELETE ON TABLE public.admin_users TO authenticated;
GRANT DELETE ON TABLE public.admin_users TO service_role;
GRANT INSERT ON TABLE public.admin_users TO anon;
GRANT INSERT ON TABLE public.admin_users TO authenticated;
GRANT INSERT ON TABLE public.admin_users TO service_role;
GRANT SELECT ON TABLE public.admin_users TO anon;
GRANT SELECT ON TABLE public.admin_users TO authenticated;
GRANT SELECT ON TABLE public.admin_users TO service_role;
GRANT UPDATE ON TABLE public.admin_users TO anon;
GRANT UPDATE ON TABLE public.admin_users TO authenticated;
GRANT UPDATE ON TABLE public.admin_users TO service_role;
GRANT DELETE ON TABLE public.agendamentos TO anon;
GRANT DELETE ON TABLE public.agendamentos TO authenticated;
GRANT DELETE ON TABLE public.agendamentos TO service_role;
GRANT INSERT ON TABLE public.agendamentos TO anon;
GRANT INSERT ON TABLE public.agendamentos TO authenticated;
GRANT INSERT ON TABLE public.agendamentos TO service_role;
GRANT SELECT ON TABLE public.agendamentos TO anon;
GRANT SELECT ON TABLE public.agendamentos TO authenticated;
GRANT SELECT ON TABLE public.agendamentos TO service_role;
GRANT UPDATE ON TABLE public.agendamentos TO anon;
GRANT UPDATE ON TABLE public.agendamentos TO authenticated;
GRANT UPDATE ON TABLE public.agendamentos TO service_role;
GRANT DELETE ON TABLE public.anamnese_links TO anon;
GRANT DELETE ON TABLE public.anamnese_links TO authenticated;
GRANT DELETE ON TABLE public.anamnese_links TO service_role;
GRANT INSERT ON TABLE public.anamnese_links TO anon;
GRANT INSERT ON TABLE public.anamnese_links TO authenticated;
GRANT INSERT ON TABLE public.anamnese_links TO service_role;
GRANT SELECT ON TABLE public.anamnese_links TO anon;
GRANT SELECT ON TABLE public.anamnese_links TO authenticated;
GRANT SELECT ON TABLE public.anamnese_links TO service_role;
GRANT UPDATE ON TABLE public.anamnese_links TO anon;
GRANT UPDATE ON TABLE public.anamnese_links TO authenticated;
GRANT UPDATE ON TABLE public.anamnese_links TO service_role;
GRANT DELETE ON TABLE public.anamneses TO anon;
GRANT DELETE ON TABLE public.anamneses TO authenticated;
GRANT DELETE ON TABLE public.anamneses TO service_role;
GRANT INSERT ON TABLE public.anamneses TO anon;
GRANT INSERT ON TABLE public.anamneses TO authenticated;
GRANT INSERT ON TABLE public.anamneses TO service_role;
GRANT SELECT ON TABLE public.anamneses TO anon;
GRANT SELECT ON TABLE public.anamneses TO authenticated;
GRANT SELECT ON TABLE public.anamneses TO service_role;
GRANT UPDATE ON TABLE public.anamneses TO anon;
GRANT UPDATE ON TABLE public.anamneses TO authenticated;
GRANT UPDATE ON TABLE public.anamneses TO service_role;
GRANT DELETE ON TABLE public.atendimentos_odonto TO anon;
GRANT DELETE ON TABLE public.atendimentos_odonto TO authenticated;
GRANT DELETE ON TABLE public.atendimentos_odonto TO service_role;
GRANT INSERT ON TABLE public.atendimentos_odonto TO anon;
GRANT INSERT ON TABLE public.atendimentos_odonto TO authenticated;
GRANT INSERT ON TABLE public.atendimentos_odonto TO service_role;
GRANT SELECT ON TABLE public.atendimentos_odonto TO anon;
GRANT SELECT ON TABLE public.atendimentos_odonto TO authenticated;
GRANT SELECT ON TABLE public.atendimentos_odonto TO service_role;
GRANT UPDATE ON TABLE public.atendimentos_odonto TO anon;
GRANT UPDATE ON TABLE public.atendimentos_odonto TO authenticated;
GRANT UPDATE ON TABLE public.atendimentos_odonto TO service_role;
GRANT DELETE ON TABLE public.audit_logs TO anon;
GRANT DELETE ON TABLE public.audit_logs TO authenticated;
GRANT DELETE ON TABLE public.audit_logs TO service_role;
GRANT INSERT ON TABLE public.audit_logs TO anon;
GRANT INSERT ON TABLE public.audit_logs TO authenticated;
GRANT INSERT ON TABLE public.audit_logs TO service_role;
GRANT SELECT ON TABLE public.audit_logs TO anon;
GRANT SELECT ON TABLE public.audit_logs TO authenticated;
GRANT SELECT ON TABLE public.audit_logs TO service_role;
GRANT UPDATE ON TABLE public.audit_logs TO anon;
GRANT UPDATE ON TABLE public.audit_logs TO authenticated;
GRANT UPDATE ON TABLE public.audit_logs TO service_role;
GRANT DELETE ON TABLE public.clinica_membros TO anon;
GRANT DELETE ON TABLE public.clinica_membros TO authenticated;
GRANT DELETE ON TABLE public.clinica_membros TO service_role;
GRANT INSERT ON TABLE public.clinica_membros TO anon;
GRANT INSERT ON TABLE public.clinica_membros TO authenticated;
GRANT INSERT ON TABLE public.clinica_membros TO service_role;
GRANT SELECT ON TABLE public.clinica_membros TO anon;
GRANT SELECT ON TABLE public.clinica_membros TO authenticated;
GRANT SELECT ON TABLE public.clinica_membros TO service_role;
GRANT UPDATE ON TABLE public.clinica_membros TO anon;
GRANT UPDATE ON TABLE public.clinica_membros TO authenticated;
GRANT UPDATE ON TABLE public.clinica_membros TO service_role;
GRANT DELETE ON TABLE public.clinicas TO anon;
GRANT DELETE ON TABLE public.clinicas TO authenticated;
GRANT DELETE ON TABLE public.clinicas TO service_role;
GRANT INSERT ON TABLE public.clinicas TO anon;
GRANT INSERT ON TABLE public.clinicas TO authenticated;
GRANT INSERT ON TABLE public.clinicas TO service_role;
GRANT SELECT ON TABLE public.clinicas TO anon;
GRANT SELECT ON TABLE public.clinicas TO authenticated;
GRANT SELECT ON TABLE public.clinicas TO service_role;
GRANT UPDATE ON TABLE public.clinicas TO anon;
GRANT UPDATE ON TABLE public.clinicas TO authenticated;
GRANT UPDATE ON TABLE public.clinicas TO service_role;
GRANT DELETE ON TABLE public.financeiro_config TO anon;
GRANT DELETE ON TABLE public.financeiro_config TO authenticated;
GRANT DELETE ON TABLE public.financeiro_config TO service_role;
GRANT INSERT ON TABLE public.financeiro_config TO anon;
GRANT INSERT ON TABLE public.financeiro_config TO authenticated;
GRANT INSERT ON TABLE public.financeiro_config TO service_role;
GRANT SELECT ON TABLE public.financeiro_config TO anon;
GRANT SELECT ON TABLE public.financeiro_config TO authenticated;
GRANT SELECT ON TABLE public.financeiro_config TO service_role;
GRANT UPDATE ON TABLE public.financeiro_config TO anon;
GRANT UPDATE ON TABLE public.financeiro_config TO authenticated;
GRANT UPDATE ON TABLE public.financeiro_config TO service_role;
GRANT DELETE ON TABLE public.financeiro_pin_secreto TO anon;
GRANT DELETE ON TABLE public.financeiro_pin_secreto TO authenticated;
GRANT DELETE ON TABLE public.financeiro_pin_secreto TO service_role;
GRANT INSERT ON TABLE public.financeiro_pin_secreto TO anon;
GRANT INSERT ON TABLE public.financeiro_pin_secreto TO authenticated;
GRANT INSERT ON TABLE public.financeiro_pin_secreto TO service_role;
GRANT SELECT ON TABLE public.financeiro_pin_secreto TO anon;
GRANT SELECT ON TABLE public.financeiro_pin_secreto TO authenticated;
GRANT SELECT ON TABLE public.financeiro_pin_secreto TO service_role;
GRANT UPDATE ON TABLE public.financeiro_pin_secreto TO anon;
GRANT UPDATE ON TABLE public.financeiro_pin_secreto TO authenticated;
GRANT UPDATE ON TABLE public.financeiro_pin_secreto TO service_role;
GRANT DELETE ON TABLE public.lista_espera TO anon;
GRANT DELETE ON TABLE public.lista_espera TO authenticated;
GRANT DELETE ON TABLE public.lista_espera TO service_role;
GRANT INSERT ON TABLE public.lista_espera TO anon;
GRANT INSERT ON TABLE public.lista_espera TO authenticated;
GRANT INSERT ON TABLE public.lista_espera TO service_role;
GRANT SELECT ON TABLE public.lista_espera TO anon;
GRANT SELECT ON TABLE public.lista_espera TO authenticated;
GRANT SELECT ON TABLE public.lista_espera TO service_role;
GRANT UPDATE ON TABLE public.lista_espera TO anon;
GRANT UPDATE ON TABLE public.lista_espera TO authenticated;
GRANT UPDATE ON TABLE public.lista_espera TO service_role;
GRANT DELETE ON TABLE public.log_atividades TO anon;
GRANT DELETE ON TABLE public.log_atividades TO authenticated;
GRANT DELETE ON TABLE public.log_atividades TO service_role;
GRANT INSERT ON TABLE public.log_atividades TO anon;
GRANT INSERT ON TABLE public.log_atividades TO authenticated;
GRANT INSERT ON TABLE public.log_atividades TO service_role;
GRANT SELECT ON TABLE public.log_atividades TO anon;
GRANT SELECT ON TABLE public.log_atividades TO authenticated;
GRANT SELECT ON TABLE public.log_atividades TO service_role;
GRANT UPDATE ON TABLE public.log_atividades TO anon;
GRANT UPDATE ON TABLE public.log_atividades TO authenticated;
GRANT UPDATE ON TABLE public.log_atividades TO service_role;
GRANT DELETE ON TABLE public.pacientes TO anon;
GRANT DELETE ON TABLE public.pacientes TO authenticated;
GRANT DELETE ON TABLE public.pacientes TO service_role;
GRANT INSERT ON TABLE public.pacientes TO anon;
GRANT INSERT ON TABLE public.pacientes TO authenticated;
GRANT INSERT ON TABLE public.pacientes TO service_role;
GRANT SELECT ON TABLE public.pacientes TO anon;
GRANT SELECT ON TABLE public.pacientes TO authenticated;
GRANT SELECT ON TABLE public.pacientes TO service_role;
GRANT UPDATE ON TABLE public.pacientes TO anon;
GRANT UPDATE ON TABLE public.pacientes TO authenticated;
GRANT UPDATE ON TABLE public.pacientes TO service_role;
GRANT DELETE ON TABLE public.plano_tratamento TO anon;
GRANT DELETE ON TABLE public.plano_tratamento TO authenticated;
GRANT DELETE ON TABLE public.plano_tratamento TO service_role;
GRANT INSERT ON TABLE public.plano_tratamento TO anon;
GRANT INSERT ON TABLE public.plano_tratamento TO authenticated;
GRANT INSERT ON TABLE public.plano_tratamento TO service_role;
GRANT SELECT ON TABLE public.plano_tratamento TO anon;
GRANT SELECT ON TABLE public.plano_tratamento TO authenticated;
GRANT SELECT ON TABLE public.plano_tratamento TO service_role;
GRANT UPDATE ON TABLE public.plano_tratamento TO anon;
GRANT UPDATE ON TABLE public.plano_tratamento TO authenticated;
GRANT UPDATE ON TABLE public.plano_tratamento TO service_role;
GRANT DELETE ON TABLE public.procedimentos_dentes TO anon;
GRANT DELETE ON TABLE public.procedimentos_dentes TO authenticated;
GRANT DELETE ON TABLE public.procedimentos_dentes TO service_role;
GRANT INSERT ON TABLE public.procedimentos_dentes TO anon;
GRANT INSERT ON TABLE public.procedimentos_dentes TO authenticated;
GRANT INSERT ON TABLE public.procedimentos_dentes TO service_role;
GRANT SELECT ON TABLE public.procedimentos_dentes TO anon;
GRANT SELECT ON TABLE public.procedimentos_dentes TO authenticated;
GRANT SELECT ON TABLE public.procedimentos_dentes TO service_role;
GRANT UPDATE ON TABLE public.procedimentos_dentes TO anon;
GRANT UPDATE ON TABLE public.procedimentos_dentes TO authenticated;
GRANT UPDATE ON TABLE public.procedimentos_dentes TO service_role;
GRANT DELETE ON TABLE public.profissionais TO anon;
GRANT DELETE ON TABLE public.profissionais TO authenticated;
GRANT DELETE ON TABLE public.profissionais TO service_role;
GRANT INSERT ON TABLE public.profissionais TO anon;
GRANT INSERT ON TABLE public.profissionais TO authenticated;
GRANT INSERT ON TABLE public.profissionais TO service_role;
GRANT SELECT ON TABLE public.profissionais TO anon;
GRANT SELECT ON TABLE public.profissionais TO authenticated;
GRANT SELECT ON TABLE public.profissionais TO service_role;
GRANT UPDATE ON TABLE public.profissionais TO anon;
GRANT UPDATE ON TABLE public.profissionais TO authenticated;
GRANT UPDATE ON TABLE public.profissionais TO service_role;
GRANT DELETE ON TABLE public.prontuarios TO anon;
GRANT DELETE ON TABLE public.prontuarios TO authenticated;
GRANT DELETE ON TABLE public.prontuarios TO service_role;
GRANT INSERT ON TABLE public.prontuarios TO anon;
GRANT INSERT ON TABLE public.prontuarios TO authenticated;
GRANT INSERT ON TABLE public.prontuarios TO service_role;
GRANT SELECT ON TABLE public.prontuarios TO anon;
GRANT SELECT ON TABLE public.prontuarios TO authenticated;
GRANT SELECT ON TABLE public.prontuarios TO service_role;
GRANT UPDATE ON TABLE public.prontuarios TO anon;
GRANT UPDATE ON TABLE public.prontuarios TO authenticated;
GRANT UPDATE ON TABLE public.prontuarios TO service_role;
GRANT DELETE ON TABLE public.push_enviados TO anon;
GRANT DELETE ON TABLE public.push_enviados TO authenticated;
GRANT DELETE ON TABLE public.push_enviados TO service_role;
GRANT INSERT ON TABLE public.push_enviados TO anon;
GRANT INSERT ON TABLE public.push_enviados TO authenticated;
GRANT INSERT ON TABLE public.push_enviados TO service_role;
GRANT SELECT ON TABLE public.push_enviados TO anon;
GRANT SELECT ON TABLE public.push_enviados TO authenticated;
GRANT SELECT ON TABLE public.push_enviados TO service_role;
GRANT UPDATE ON TABLE public.push_enviados TO anon;
GRANT UPDATE ON TABLE public.push_enviados TO authenticated;
GRANT UPDATE ON TABLE public.push_enviados TO service_role;
GRANT DELETE ON TABLE public.push_subscriptions TO anon;
GRANT DELETE ON TABLE public.push_subscriptions TO authenticated;
GRANT DELETE ON TABLE public.push_subscriptions TO service_role;
GRANT INSERT ON TABLE public.push_subscriptions TO anon;
GRANT INSERT ON TABLE public.push_subscriptions TO authenticated;
GRANT INSERT ON TABLE public.push_subscriptions TO service_role;
GRANT SELECT ON TABLE public.push_subscriptions TO anon;
GRANT SELECT ON TABLE public.push_subscriptions TO authenticated;
GRANT SELECT ON TABLE public.push_subscriptions TO service_role;
GRANT UPDATE ON TABLE public.push_subscriptions TO anon;
GRANT UPDATE ON TABLE public.push_subscriptions TO authenticated;
GRANT UPDATE ON TABLE public.push_subscriptions TO service_role;
COMMIT;
