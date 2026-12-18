-- Candidato. Execute somente em base isolada e verifique duplicatas antes.
-- Não apaga, escolhe ou mescla registros legados. A chave UNIQUE permite NULLs
-- não associados; para qualquer clínica válida, duas iniciais não se sobrepõem.
begin;
do $preflight$
begin
  if exists (
    select 1 from public.financeiro_config where clinica_id is not null
    group by clinica_id having count(*)>1
  ) then
    raise exception 'Há registros financeiros duplicados por clínica; nenhuma migração foi aplicada.';
  end if;
end;
$preflight$;
create unique index if not exists rwdent_financeiro_um_por_clinica
  on public.financeiro_config (clinica_id);

-- Uma tentativa autenticada de fechar itens usa CAS para o financeiro e só
-- publica plano/atendimento na mesma transação. Não concede acesso extra
-- às tabelas. Qualquer erro aborta sem aplicar registros parciais.
create or replace function public.rwdent_fin_finalizar_itens(
  p_clinica uuid,
  p_fin_id bigint,
  p_revisao timestamptz,
  p_paciente text,
  p_aberta_id text,
  p_fechada_id text,
  p_planos text[],
  p_vendas text,
  p_estoque text,
  p_atendimento jsonb
)
returns table (id bigint, updated_at timestamptz, atendimento jsonb)
language plpgsql security invoker
set search_path = pg_catalog, public
as $fin_tx$
declare
  fin_id bigint;
  revisao timestamptz;
  paciente public.pacientes%rowtype;
  atendimento_in public.atendimentos_odonto%rowtype;
  atendimento_out public.atendimentos_odonto%rowtype;
  vendas_prev jsonb; taxas jsonb; estoque_prev jsonb; receitas jsonb;
  baixas jsonb; baixa record; material jsonb; antigo numeric; final numeric; qtd_baixada numeric;
  total_registros int; original jsonb; fechada jsonb; restante jsonb;
  venda_total numeric; base_total numeric; desconto numeric; bruto numeric; taxa numeric := 0;
  forma text; parcelas int; all_orig jsonb; all_new jsonb; old_other jsonb; new_other jsonb;
  esperados text[]; n_expected int; observados bigint;
  n_planos int;
begin
  if auth.uid() is null or p_clinica is null or p_fin_id is null or p_paciente is null
     or p_vendas is null or p_estoque is null or p_atendimento is null
     or jsonb_typeof(p_vendas::jsonb) <> 'array'
     or jsonb_typeof(p_estoque::jsonb) <> 'object'
     or jsonb_typeof(p_atendimento) <> 'object'
     or cardinality(coalesce(p_planos,'{}'::text[])) > 52 then
    raise exception using errcode='22023',message='Não foi possível validar a finalização.';
  end if;
  select p.* into paciente from public.pacientes p where p.clinica_id=p_clinica and p.id::text=p_paciente;
  if not found then
    raise exception using errcode='42501',message='Paciente não confirmado nesta clínica.';
  end if;
  atendimento_in := jsonb_populate_record(null::public.atendimentos_odonto,p_atendimento);
  if atendimento_in.data is null or nullif(btrim(atendimento_in.procedimentos),'') is null then
    raise exception using errcode='22023',message='Atendimento não confirmado.';
  end if;
  if atendimento_in.profissional_id is not null and not exists (
    select 1 from public.profissionais pr where pr.clinica_id=p_clinica
    and pr.id::text=atendimento_in.profissional_id::text
  ) then
    raise exception using errcode='42501',message='Profissional não confirmado nesta clínica.';
  end if;

  -- A revisão e os preços de referência são lidos do orçamento persistido,
  -- nunca do catálogo atual. Todo o delta se limita a esta venda.
  select coalesce(f.vendas,'[]')::jsonb,coalesce(f.taxas_cfg,'{}')::jsonb,coalesce(f.estoque,'{}')::jsonb,coalesce(f.proc_insumos,'{}')::jsonb into vendas_prev,taxas,estoque_prev,receitas
  from public.financeiro_config f
  where f.clinica_id=p_clinica and f.id=p_fin_id and f.updated_at is not distinct from p_revisao
  for update;
  if not found or p_aberta_id is null or p_fechada_id is null then
    raise exception using errcode='40001',message='A versão financeira mudou; consulte antes de repetir.';
  end if;
  select count(*),max((x::text))::jsonb into observados,original from jsonb_array_elements(vendas_prev) x where x->>'id'=p_aberta_id;
  if observados<>1 or original->>'status' is distinct from 'orcamento' or original->>'pacienteId' is distinct from p_paciente
    or exists(select 1 from jsonb_array_elements(coalesce(original->'pagamentos','[]')) p where coalesce((p->>'valor')::numeric,0)>0) then
    raise exception using errcode='22023',message='Orçamento salvo não conferiu ou possui pagamentos anteriores.';
  end if;
  select count(*),max((x::text))::jsonb into observados,fechada from jsonb_array_elements(p_vendas::jsonb) x where x->>'id'=p_fechada_id;
  if observados<>1 or fechada->>'status' is distinct from 'finalizada' or fechada->>'pacienteId' is distinct from p_paciente
     or jsonb_typeof(fechada->'itens') is distinct from 'array' or jsonb_array_length(fechada->'itens')=0 then
    raise exception using errcode='22023',message='Venda finalizada não confere.';
  end if;
  if p_aberta_id<>p_fechada_id then
    select count(*),max((x::text))::jsonb into observados,restante from jsonb_array_elements(p_vendas::jsonb) x where x->>'id'=p_aberta_id;
    if observados<>1 or restante->>'status' is distinct from 'orcamento' or restante->>'pacienteId' is distinct from p_paciente
       or jsonb_typeof(restante->'itens') is distinct from 'array' or jsonb_array_length(restante->'itens')=0
       or exists(select 1 from jsonb_array_elements(vendas_prev) x where x->>'id'=p_fechada_id) then
      raise exception using errcode='22023',message='Saldo do orçamento não conferiu.';
    end if;
    -- O restante é sem taxa, igual à regra já usada no app.
    select round(sum((x->>'precoUnit')::numeric*coalesce(nullif((x->>'qtd')::numeric,0),1)),2) into base_total from jsonb_array_elements(restante->'itens') x;
    desconto := (restante->>'desconto')::numeric;
    if base_total is distinct from (restante->>'subtotal')::numeric or desconto is null or desconto<0 or desconto>base_total
       or round(base_total-desconto,2) is distinct from (restante->>'total')::numeric then
      raise exception using errcode='22023',message='Valores do saldo do orçamento não conferiram.';
    end if;
  end if;
  select coalesce(jsonb_agg(x order by x::text),'[]') into all_orig from jsonb_array_elements(original->'itens') x;
  select coalesce(jsonb_agg(x order by x::text),'[]') into all_new
    from jsonb_array_elements((fechada->'itens')||coalesce(restante->'itens','[]')) x;
  select coalesce(jsonb_agg(x order by pos),'[]') into old_other
    from jsonb_array_elements(vendas_prev) with ordinality q(x,pos) where x->>'id' is distinct from p_aberta_id;
  select coalesce(jsonb_agg(x order by pos),'[]') into new_other
    from jsonb_array_elements(p_vendas::jsonb) with ordinality q(x,pos)
    where x->>'id' is distinct from p_aberta_id and x->>'id' is distinct from p_fechada_id;
  if all_orig<>all_new or old_other<>new_other
    or exists(select 1 from jsonb_array_elements(all_orig) x where x->>'precoUnit' is null or (x->>'precoUnit')::numeric<0) then
    raise exception using errcode='22023',message='Itens ou valores originais do orçamento mudaram.';
  end if;

  -- Confere o total informado, sem alterar o desconto escolhido ou o preço.
  forma:=coalesce(original->>'formaPagamento','');
  if coalesce(fechada->>'formaPagamento','')<>forma or
     (restante is not null and coalesce(restante->>'formaPagamento','')<>forma) then
    raise exception using errcode='22023',message='Forma de pagamento não corresponde ao orçamento.';
  end if;
  if forma='debito' then
    taxa:=coalesce((taxas->>'debito')::numeric,0);
  elsif forma ~ '^credito[0-9]*$' then
    parcelas:=coalesce(nullif(substring(forma from 8),''),'1')::int;
    taxa:=coalesce((taxas->'credito'->>(parcelas-1))::numeric,0);
  end if;
  if taxa<0 or taxa>=100 then taxa:=0; end if;
  select round(sum((x->>'precoUnit')::numeric*coalesce(nullif((x->>'qtd')::numeric,0),1)),2) into bruto from jsonb_array_elements(fechada->'itens') x;
  desconto:=(fechada->>'desconto')::numeric;
  venda_total:=(fechada->>'total')::numeric;
  if bruto is distinct from (fechada->>'subtotal')::numeric or desconto is null or desconto<0 or desconto>bruto
     or round((bruto-desconto)/(1-taxa/100),2) is distinct from venda_total
     or jsonb_typeof(fechada->'pagamentos') is distinct from 'array'
     or jsonb_array_length(fechada->'pagamentos')<>1
     or fechada->'pagamentos'->0->>'valor' is null
     or (fechada->'pagamentos'->0->>'valor')::numeric not between 0 and venda_total then
    raise exception using errcode='22023',message='Total ou pagamento não corresponde aos valores salvos.';
  end if;

  -- O plano informado precisa vir dos itens selecionados (legado por índice).
  select coalesce(array_agg(distinct q.id) filter(where q.id is not null),'{}'::text[]) into esperados
  from (
    select coalesce(i->>'planoId', case when not exists(select 1 from jsonb_array_elements(original->'itens') j where j->>'planoId' is not null)
      then original->'planoIds'->>((pos-1)::int) end) id
    from jsonb_array_elements(original->'itens') with ordinality q(i,pos)
    where exists(select 1 from jsonb_array_elements(fechada->'itens') j where i=j)
    union all select original->>'planoItemId'
  ) q;
  if not (coalesce(p_planos,'{}'::text[]) @> esperados and esperados @> coalesce(p_planos,'{}'::text[])) then
    raise exception using errcode='22023',message='Itens do plano não correspondem à venda selecionada.';
  end if;

  -- Reproduz só a verificação do delta já calculado pelo app. Não altera
  -- receitas, valores da venda, mínimos/previsões ou outros materiais.
  if jsonb_typeof(fechada->'consumo') is distinct from 'array' then
    raise exception using errcode='22023',message='Baixa conferida é obrigatória.';
  end if;
  select coalesce(jsonb_object_agg(x->>'matId',x->'qtd'),'{}'),count(*) into baixas,total_registros
    from jsonb_array_elements(fechada->'consumo') x;
  if total_registros<>(select count(*) from jsonb_object_keys(baixas)) then
    raise exception using errcode='22023',message='Material repetido na baixa.';
  end if;
  for baixa in
    select m->>'matId' as mat,
      round(sum((m->>'qtd')::numeric*coalesce(nullif((i->>'qtd')::numeric,0),1)),4) as qtd
    from jsonb_array_elements(fechada->'itens') i
    cross join lateral jsonb_array_elements(coalesce(receitas->(i->>'procId'),'[]')) m
    where nullif(i->>'procId','') is not null
    group by 1
  loop
    if baixa.mat is null or baixa.mat !~ '^[1-9][0-9]*$' or baixa.qtd is null or baixa.qtd<0 then
      raise exception using errcode='22023',message='Receita de material não conferiu.';
    end if;
    material:=coalesce(estoque_prev->baixa.mat,'{"atual":0,"min":0,"compra":0}');
    antigo:=coalesce((material->>'atual')::numeric,0);
    final:=greatest(0,round(antigo-baixa.qtd,4));
    qtd_baixada:=round(antigo-final,4);
    if qtd_baixada is distinct from (baixas->>baixa.mat)::numeric then
      raise exception using errcode='22023',message='Quantidade da baixa não corresponde ao estoque e receita.';
    end if;
    baixas:=baixas-baixa.mat;
    estoque_prev:=jsonb_set(estoque_prev,array[baixa.mat],jsonb_set(material,'{atual}',to_jsonb(final),true),true);
  end loop;
  if baixas<>'{}'::jsonb or estoque_prev<>p_estoque::jsonb then
    raise exception using errcode='22023',message='Saldo alteraria materiais fora da baixa registrada.';
  end if;
  update public.financeiro_config f
  set vendas=p_vendas, estoque=p_estoque,
      updated_at=greatest(clock_timestamp(),coalesce(f.updated_at,'-infinity'::timestamptz)+interval '1 millisecond')
  where f.clinica_id=p_clinica and f.id=p_fin_id and f.updated_at is not distinct from p_revisao
  returning f.id,f.updated_at into fin_id,revisao;
  if not found then
    raise exception using errcode='40001',message='A versão financeira mudou; consulte antes de repetir.';
  end if;

  update public.plano_tratamento pt set status='realizado'
  where pt.clinica_id=p_clinica and pt.paciente_id=paciente.id
    and pt.id::text=any(coalesce(p_planos,'{}'::text[])) and pt.status='aprovado';
  get diagnostics n_planos = row_count;
  if n_planos<>cardinality(coalesce(p_planos,'{}'::text[])) then
    raise exception using errcode='40001',message='O plano mudou ou não pertence ao paciente.';
  end if;

  insert into public.atendimentos_odonto (
    clinica_id,paciente_id,data,procedimentos,obs,profissional_id,profissional_nome,dentes_tratados
  ) values (
    p_clinica,paciente.id,atendimento_in.data,atendimento_in.procedimentos,
    atendimento_in.obs,atendimento_in.profissional_id,atendimento_in.profissional_nome,atendimento_in.dentes_tratados
  ) returning * into atendimento_out;
  return query select fin_id,revisao,to_jsonb(atendimento_out);
end;
$fin_tx$;
revoke execute on function public.rwdent_fin_finalizar_itens(uuid,bigint,timestamptz,text,text,text,text[],text,text,jsonb) from public, anon;
grant execute on function public.rwdent_fin_finalizar_itens(uuid,bigint,timestamptz,text,text,text,text[],text,text,jsonb) to authenticated;
commit;
