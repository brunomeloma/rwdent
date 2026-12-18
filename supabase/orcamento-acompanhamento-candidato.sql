-- Candidato aditivo. Executar somente após o isolamento do contexto clínico,
-- e somente no ambiente isolado até a aprovação separada das migrations.
begin;
do $$
begin
  if to_regprocedure('rwdent_guard.clinicas_ativas()') is null then
    raise exception 'Contexto clínico ativo não disponível';
  end if;
end $$;

create table public.rwdent_orcamento_acompanhamento (
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  orcamento_id bigint not null check (orcamento_id between 1 and 9007199254740991),
  criado_em text not null check (length(criado_em) between 10 and 35 and criado_em ~ '^[0-9T:.+Z-]+$'),
  etapa text not null check (etapa in ('novo','em_contato','aguardando','pausado')),
  lembrete date check (lembrete between date '2000-01-01' and date '2100-12-31'),
  revisao bigint not null default 1 check (revisao > 0),
  atualizado_em timestamptz not null default clock_timestamp(),
  primary key(clinica_id,orcamento_id,criado_em)
);
alter table public.rwdent_orcamento_acompanhamento enable row level security;
revoke all on public.rwdent_orcamento_acompanhamento from public, anon, authenticated;
grant select on public.rwdent_orcamento_acompanhamento to authenticated;
create policy rw_orc_acomp_select on public.rwdent_orcamento_acompanhamento
  for select to authenticated using (clinica_id in (select rwdent_guard.clinicas_ativas()));

create function public.rwdent_orcamento_acomp_salvar(
  p_clinica uuid,p_id bigint,p_criado text,p_etapa text,p_lembrete date,p_revisao bigint
) returns bigint language plpgsql security definer set search_path='' as $$
declare
  v_rev bigint;
  v_fin public.financeiro_config%rowtype;
  v_json jsonb;
begin
  if p_clinica is null or not exists (select 1 from rwdent_guard.clinicas_ativas() as c(id) where c.id=p_clinica) then
    raise exception 'Contexto não autorizado' using errcode='42501';
  end if;
  if p_id is null or p_id not between 1 and 9007199254740991 or p_criado is null or p_etapa is null
    or p_etapa not in ('novo','em_contato','aguardando','pausado') or p_revisao is null or p_revisao < 0 then
    raise exception 'Dados do acompanhamento inválidos' using errcode='22023';
  end if;
  -- Locks only an existing finance row for inspection. Does not write it.
  -- FOR SHARE prevents a concurrent finalization changing the status mid-check.
  select * into strict v_fin from public.financeiro_config where clinica_id=p_clinica for share;
  v_json := v_fin.vendas::jsonb;
  if coalesce(jsonb_typeof(v_json),'') <> 'array' then
    raise exception 'Orçamentos não confirmados' using errcode='22023';
  end if;
  if (select count(*) from jsonb_array_elements(v_json) j where j->>'id'=p_id::text and j->>'data'=p_criado)<>1
    or not exists(select 1 from jsonb_array_elements(v_json) j where j->>'id'=p_id::text and j->>'data'=p_criado and j->>'status'='orcamento') then
    raise exception 'Orçamento em aberto não confirmado' using errcode='22023';
  end if;
  if p_revisao=0 then
    insert into public.rwdent_orcamento_acompanhamento(clinica_id,orcamento_id,criado_em,etapa,lembrete)
      values(p_clinica,p_id,p_criado,p_etapa,p_lembrete)
      on conflict do nothing returning revisao into v_rev;
  else
    update public.rwdent_orcamento_acompanhamento set etapa=p_etapa,lembrete=p_lembrete,revisao=revisao+1,
      atualizado_em=clock_timestamp()
      where clinica_id=p_clinica and orcamento_id=p_id and criado_em=p_criado and revisao=p_revisao
      returning revisao into v_rev;
  end if;
  if v_rev is null then raise exception 'Acompanhamento mudou; reabra antes de salvar' using errcode='40001'; end if;
  return v_rev;
end $$;
revoke all on function public.rwdent_orcamento_acomp_salvar(uuid,bigint,text,text,date,bigint) from public, anon, authenticated;
grant execute on function public.rwdent_orcamento_acomp_salvar(uuid,bigint,text,text,date,bigint) to authenticated;
commit;
