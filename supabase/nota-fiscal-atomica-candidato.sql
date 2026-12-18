-- CANDIDATO: executar somente após isolamento-clinica-candidato.sql numa
-- homologação descartável. Não modifica saldos, valores nem dados existentes.
begin;

-- Schema privado: não adicione rwdent_guard à lista Exposed Schemas.
-- Só assinaturas SHA-256 pseudonimizadas, escopo e timestamp; sem nota ou texto.
create table if not exists rwdent_guard.nf_recebida (
  clinica_id uuid not null references public.clinicas(id) on delete cascade,
  assinatura text not null check (assinatura ~ '^[fk]:[0-9a-f]{64}$'),
  recebido_em timestamptz not null default now(),
  primary key (clinica_id, assinatura)
);
alter table rwdent_guard.nf_recebida enable row level security;
revoke all on rwdent_guard.nf_recebida from public, anon, authenticated;
grant select, insert on rwdent_guard.nf_recebida to authenticated;
drop policy if exists nf_ledger_ativa_select on rwdent_guard.nf_recebida;
create policy nf_ledger_ativa_select on rwdent_guard.nf_recebida for select to authenticated
using (clinica_id in (select rwdent_guard.clinicas_ativas()));
drop policy if exists nf_ledger_ativa_insert on rwdent_guard.nf_recebida;
create policy nf_ledger_ativa_insert on rwdent_guard.nf_recebida for insert to authenticated
with check (clinica_id in (select rwdent_guard.clinicas_ativas()));

create or replace function public.rwdent_receber_nota(
  p_clinica uuid, p_id bigint, p_revisao timestamptz,
  p_assinaturas text[], p_entradas jsonb
) returns table (id bigint, updated_at timestamptz, estoque text)
language plpgsql security invoker set search_path=''
as $$
declare
  linha public.financeiro_config%rowtype;
  scan public.financeiro_config%rowtype;
  n integer := 0;
  claimed integer;
  catalogo jsonb;
  saldo jsonb;
  entrada record;
  achados integer;
  item jsonb;
  reg jsonb;
  un text;
  inteiro boolean;
  qtd numeric;
  antes numeric;
  depois numeric;
  nova_revisao timestamptz;
begin
  if auth.uid() is null or p_clinica is null or not exists (
    select 1 from rwdent_guard.clinicas_ativas() as escopo(id) where escopo.id=p_clinica
  ) then raise exception using errcode='42501', message='NF_SEM_ACESSO'; end if;

  if p_id is null or p_revisao is null
    or coalesce(cardinality(p_assinaturas),0) not between 1 and 2
    or (select count(*) from unnest(p_assinaturas) a where a ~ '^f:[0-9a-f]{64}$')<>1
    or exists (select 1 from unnest(p_assinaturas) a where a is null or a !~ '^[fk]:[0-9a-f]{64}$')
    or jsonb_typeof(p_entradas) is distinct from 'object'
    or (select count(*) from jsonb_object_keys(p_entradas)) not between 1 and 250
  then raise exception using errcode='22023', message='NF_ENTRADA_INVALIDA'; end if;

  -- Trava comum com os demais escritores da configuração. Verifica também
  -- configurações duplicadas; jamais escolhe/sobrescreve uma arbitrariamente.
  for scan in select f.* from public.financeiro_config f where f.clinica_id=p_clinica order by f.id for update loop
    n:=n+1; linha:=scan;
    if n>1 then exit; end if;
  end loop;
  if n<>1 then raise exception using errcode='P0001', message='NF_CONFIG_AMBIGUA'; end if;
  if exists (
    select 1 from rwdent_guard.nf_recebida l where l.clinica_id=p_clinica and l.assinatura=any(p_assinaturas)
  ) then raise exception using errcode='P0001', message='NF_JA_RECEBIDA'; end if;
  if linha.id<>p_id or linha.updated_at is distinct from p_revisao
    then raise exception using errcode='P0001', message='NF_REVISAO_MUDOU'; end if;
  catalogo:=linha.mats::jsonb;
  saldo:=coalesce(nullif(linha.estoque,'')::jsonb,'{}'::jsonb);
  if jsonb_typeof(catalogo) is distinct from 'array' or jsonb_typeof(saldo) is distinct from 'object'
    then raise exception using errcode='22023', message='NF_CONFIG_INVALIDA'; end if;

  for entrada in select key as matid, value as campos from jsonb_each(p_entradas) loop
    if entrada.matid !~ '^[1-9][0-9]{0,15}$'
      or jsonb_typeof(entrada.campos) is distinct from 'object'
      or jsonb_typeof(entrada.campos->'qtd') is distinct from 'number'
      or jsonb_typeof(entrada.campos->'final') is distinct from 'number'
    then raise exception using errcode='22023', message='NF_QTD_INVALIDA'; end if;
    select count(*), (jsonb_agg(m)->0) into achados,item from jsonb_array_elements(catalogo) m
      where m->>'id'=entrada.matid and not coalesce(m->>'arquivado','false') in ('true','1');
    if achados<>1 then raise exception using errcode='22023', message='NF_MATERIAL_INVALIDO'; end if;
    un:=translate(lower(trim(coalesce(item->>'unid',''))),
      'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc');
    inteiro:=un in ('un','unid','und','unidade','unidades','uni','kit','caixa','cx','frasco','seringa','ampola','capsula',
      'pacote','pote','par','peca','pc','rolo','placa') or regexp_replace(un, '[^a-z]', '', 'g') in ('pcs','pecas','unidades','unid','un','pc','uni','und','unidade','peca');
    qtd:=(entrada.campos->>'qtd')::numeric;
    if qtd<=0 or qtd>1000000 or qtd<>round(qtd,case when inteiro then 0 else 3 end) then
      raise exception using errcode='22023', message='NF_QTD_INVALIDA';
    end if;
    reg:=coalesce(saldo->entrada.matid,jsonb_build_object('atual',0,'min',0,'compra',0));
    if jsonb_typeof(reg) is distinct from 'object'
      or coalesce(reg->>'atual','0') !~ '^[0-9]+([.][0-9]+)?([eE][+-]?[0-9]+)?$'
    then raise exception using errcode='22023', message='NF_SALDO_INVALIDO'; end if;
    antes:=coalesce((reg->>'atual')::numeric,0);
    depois:=round(antes+qtd,case when inteiro then 0 else 3 end);
    if depois<=antes or depois>1000000000 or depois<>(entrada.campos->>'final')::numeric then
      raise exception using errcode='P0001', message='NF_PREVIA_DIVERGENTE';
    end if;
    saldo:=jsonb_set(saldo,array[entrada.matid],reg||jsonb_build_object('atual',depois),true);
  end loop;

  -- Claim all signatures and update stock in THIS transaction. Any failure
  -- including RLS, CAS or hash conflict rolls back both the claim and stock.
  insert into rwdent_guard.nf_recebida(clinica_id,assinatura)
    select p_clinica,a from unnest(p_assinaturas) a
    on conflict do nothing;
  get diagnostics claimed = row_count;
  if claimed<>cardinality(p_assinaturas) then
    raise exception using errcode='P0001', message='NF_JA_RECEBIDA';
  end if;
  nova_revisao:=greatest(clock_timestamp(),p_revisao+interval '1 millisecond');
  return query update public.financeiro_config f
     set estoque=saldo::text,updated_at=nova_revisao
     where f.id=p_id and f.clinica_id=p_clinica and f.updated_at=p_revisao
     returning f.id,f.updated_at,f.estoque;
  if not found then raise exception using errcode='P0001', message='NF_REVISAO_MUDOU'; end if;
end;
$$;
revoke all on function public.rwdent_receber_nota(uuid,bigint,timestamptz,text[],jsonb) from public,anon;
grant execute on function public.rwdent_receber_nota(uuid,bigint,timestamptz,text[],jsonb) to authenticated;

commit;
