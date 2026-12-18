-- CANDIDATO: validar primeiro no schema isolado. Não modifica registros
-- existentes. Índice único aborta se houver conflito; nunca exclui/mescla dados.
begin;

create unique index if not exists rw_procedimentos_dentes_clinica_paciente_dente
 on public.procedimentos_dentes(clinica_id,paciente_id,dente);

-- A política anterior de UPDATE permitia editar mp_subscription_id/trial como
-- titular; o gatilho anterior também anulava atualização do webhook service_role.
-- Preserve o cadastro comum e exija autorização administrativa para campos
-- de cobrança/acesso. A identidade da linha nunca é alterada.
create or replace function public.protect_clinica_fields()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 trusted boolean := public.is_admin() or
   (coalesce(auth.role(),'')='service_role' and current_setting('role',true)='service_role');
begin
 if new.id is distinct from old.id then
   raise exception 'A identidade da clínica é imutável' using errcode='42501';
 end if;
 if not coalesce(trusted,false) and
   (new.status is distinct from old.status or new.expira_em is distinct from old.expira_em
    or new.user_id is distinct from old.user_id
    or new.mp_subscription_id is distinct from old.mp_subscription_id
    or new.mp_trial_dias is distinct from old.mp_trial_dias) then
   raise exception 'Campos de acesso/cobrança reservados à administração' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function public.protect_clinica_fields() from public,anon,authenticated;
drop trigger if exists trg_protect_clinica on public.clinicas;
create trigger trg_protect_clinica before update on public.clinicas
 for each row execute function public.protect_clinica_fields();

-- A policy antiga aceitava id=auth.uid() sem validar status ou titularidade.
drop policy if exists rw_guard_clinica_cadastro on public.clinicas;
create policy rw_guard_clinica_cadastro on public.clinicas as restrictive
 for insert to authenticated with check (
    public.is_admin() or (
      user_id=auth.uid() and status='pendente' and expira_em is null
      and mp_subscription_id is null and mp_trial_dias is null
    )
 );
revoke all on function public.handle_new_user() from public,anon,authenticated;

-- RPC exclusiva do titular/equipe. Contexto ambíguo é vazio, não escolher
-- uma clínica arbitrariamente. Usuários vencidos recebem status seguro e
-- a interface os encaminha para renovação; dados clínicos usam RLS ativa.
create or replace function public.rwdent_minha_clinica_v2()
returns table(id uuid,nome_cli text,nome_resp text,logo_url text,cor_marca text,status text,
 expira_em timestamptz,feature_alinhadores boolean,lembrete_minutos integer)
language sql stable security definer set search_path='' as $$
 with usuario as (select auth.uid() as id),
 membro as (select m.clinica_id,count(*) over() as n from public.clinica_membros m,usuario u where m.user_id=u.id),
 dono as (select c.id,count(*) over() as n from public.clinicas c,usuario u where c.user_id=u.id),
 escopo as (
   select clinica_id as id from membro where n=1
   union all select id from dono where n=1 and not exists(select 1 from membro)
 )
 select c.id,c.nome_cli,c.nome_resp,c.logo_url,c.cor_marca,c.status,c.expira_em,
  coalesce((to_jsonb(c)->>'feature_alinhadores')::boolean,false),c.lembrete_minutos
 from public.clinicas c join escopo e on e.id=c.id
 where (select id from usuario) is not null;
$$;
revoke all on function public.rwdent_minha_clinica_v2() from public,anon;
grant execute on function public.rwdent_minha_clinica_v2() to authenticated,service_role;

-- A versão antiga mantém o contrato de colunas, não o LIMIT 1 inseguro.
create or replace function public.rwdent_minha_clinica()
returns table(id uuid,nome_cli text,nome_resp text,logo_url text,cor_marca text,status text,expira_em timestamptz)
language sql stable security definer set search_path='' as $$
 select c.id,c.nome_cli,c.nome_resp,c.logo_url,c.cor_marca,c.status,c.expira_em
 from public.rwdent_minha_clinica_v2() c;
$$;
revoke all on function public.rwdent_minha_clinica() from public,anon;
grant execute on function public.rwdent_minha_clinica() to authenticated,service_role;
commit;
