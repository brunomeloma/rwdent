-- RWDent | CANDIDATO: proteção concorrente de agenda.
-- Executar somente em PostgreSQL descartável/cópia até validar legado e RLS.
-- Não normaliza/regrava dados; conflitos históricos ficam como estão.
begin;

do $$
begin
  if to_regclass('public.agendamentos') is null then
    raise exception 'Tabela public.agendamentos ausente. Confira o schema.';
  end if;
  if (select count(*) from information_schema.columns
      where table_schema='public' and table_name='agendamentos'
        and column_name in ('id','clinica_id','prof_id','data','horario','obs')) <> 6 then
    raise exception 'Schema inesperado de agendamentos. Nenhuma mudança aplicada.';
  end if;
  if to_regclass('public.profissionais') is null or (select count(*) from information_schema.columns
      where table_schema='public' and table_name='profissionais' and column_name in ('id','clinica_id')) <> 2 then
    raise exception 'Schema necessário de profissionais não encontrado.';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_constraint c
      join pg_catalog.pg_attribute a on a.attrelid=c.conrelid and a.attname='id'
      where c.conrelid='public.agendamentos'::regclass and c.contype='p'
        and c.conkey=array[a.attnum]
  ) then
    raise exception 'agendamentos.id deve ser a chave primária simples.';
  end if;
end $$;

create schema if not exists rwdent_agenda_guard;
revoke all on schema rwdent_agenda_guard from public;

create or replace function rwdent_agenda_guard.ativo(p jsonb)
returns boolean
language sql immutable set search_path = '' as $$
  -- Replica a leitura do primeiro marcador AGSTATUS do RWDent.
  with raw as (select coalesce(p->>'obs','') as t),
  marks as (select t,strpos(t,'<!--AGSTATUS:') as i,strpos(t,':AGSTATUS-->') as j from raw)
  select case when i=0 or j=0 or j<i then true
    else lower(substring(t from i+length('<!--AGSTATUS:') for greatest(0,j-i-length('<!--AGSTATUS:')))) not in ('cancelado','remarcado') end
  from marks
$$;

create or replace function rwdent_agenda_guard.dia(p jsonb)
returns date
language plpgsql immutable set search_path = '' as $$
declare t text:=p->>'data';
begin
  if t is null or t !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return null; end if;
  return t::date;
exception when invalid_datetime_format or datetime_field_overflow then return null;
end $$;

create or replace function rwdent_agenda_guard.intervalo(p jsonb)
returns tsrange
language plpgsql immutable set search_path = '' as $$
declare d date:=rwdent_agenda_guard.dia(p);
        h text:=p->>'horario';
        dur text:=p->>'duracao';
        mins numeric:=30;
        inicio timestamp without time zone;
begin
  if d is null or h is null or h !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9]([.][0-9]{1,6})?)?$' then
    return null;
  end if;
  if dur is not null and dur ~ '^[0-9]{1,4}([.][0-9]{1,9})?$' then
    if dur::numeric > 0 and dur::numeric <= 1440 then mins:=dur::numeric; end if;
  end if;
  inicio:=d+h::time;
  return pg_catalog.tsrange(inicio,inicio+pg_catalog.make_interval(secs=>(mins*60)::double precision),'[)');
end $$;

create or replace function rwdent_agenda_guard.chave(p jsonb)
returns bigint
language sql immutable set search_path = '' as $$
  select pg_catalog.hashtextextended(pg_catalog.jsonb_build_array('RWDENT_AGENDA_V1',p->>'clinica_id',p->>'prof_id')::text,0)
$$;

revoke all on function rwdent_agenda_guard.ativo(jsonb) from public;
revoke all on function rwdent_agenda_guard.dia(jsonb) from public;
revoke all on function rwdent_agenda_guard.intervalo(jsonb) from public;
revoke all on function rwdent_agenda_guard.chave(jsonb) from public;

create or replace function rwdent_agenda_guard.conferir()
returns trigger
language plpgsql volatile security definer
set search_path = ''
set row_security = off
as $$
declare
  anterior jsonb;
  atual jsonb;
  k_ant bigint;
  k_nova bigint;
  faixa tsrange;
  dia_atual date;
  dia_outro date;
  faixa_outro tsrange;
  r jsonb;
begin
  -- AFTER: as políticas WITH CHECK e a autorização da gravação já foram
  -- verificadas. Assim este verificador não revela ocupação de outra clínica
  -- a um usuário sem permissão de gravar nela.
  if tg_op in ('UPDATE','DELETE') then anterior:=pg_catalog.to_jsonb(old); end if;
  if tg_op in ('INSERT','UPDATE') then atual:=pg_catalog.to_jsonb(new); end if;

  if anterior is not null and anterior->>'prof_id' is not null
     and anterior->>'clinica_id' is not null and rwdent_agenda_guard.ativo(anterior) then
    k_ant:=rwdent_agenda_guard.chave(anterior);
  end if;
  if atual is not null and atual->>'prof_id' is not null and rwdent_agenda_guard.ativo(atual) then
    if atual->>'clinica_id' is null then
      raise exception using errcode='23514', message='Clínica do agendamento não informada.';
    end if;
    k_nova:=rwdent_agenda_guard.chave(atual);
  end if;
  if k_ant is null and k_nova is null then return null; end if;
  -- Uma confirmação, nota ou edição cosmética não reprova um conflito
  -- legado já existente. Mudança de recurso, horário, duração ou reativação
  -- passa pela validação normal.
  if tg_op='UPDATE' and k_ant is not null and k_nova is not null
     and anterior->>'clinica_id'=atual->>'clinica_id'
     and anterior->>'prof_id'=atual->>'prof_id'
     and anterior->>'data' is not distinct from atual->>'data'
     and anterior->>'horario' is not distinct from atual->>'horario'
     and anterior->>'duracao' is not distinct from atual->>'duracao' then
    return null;
  end if;
  -- O SELECT VOLATILE após o lock usa snapshot novo em READ COMMITTED.
  -- Em REPEATABLE READ/SERIALIZABLE, não autorize a partir de snapshot velho.
  if current_setting('transaction_isolation') not in ('read committed','read uncommitted') then
    raise exception using errcode='0A000', message='A alteração de horários requer isolamento READ COMMITTED.';
  end if;
  if k_ant is null then perform pg_catalog.pg_advisory_xact_lock(k_nova);
  elsif k_nova is null or k_ant=k_nova then perform pg_catalog.pg_advisory_xact_lock(k_ant);
  else
    perform pg_catalog.pg_advisory_xact_lock(least(k_ant,k_nova));
    perform pg_catalog.pg_advisory_xact_lock(greatest(k_ant,k_nova));
  end if;

  if k_nova is null then return null; end if;
  if not exists (select 1 from public.profissionais p where p.id=new.prof_id and p.clinica_id=new.clinica_id) then
    raise exception using errcode='23514',message='Profissional indisponível para esta clínica.';
  end if;
  faixa:=rwdent_agenda_guard.intervalo(atual);
  dia_atual:=rwdent_agenda_guard.dia(atual);
  if faixa is null then
    raise exception using errcode='23514',message='Data ou horário de agendamento inválido.';
  end if;
  for r in select pg_catalog.to_jsonb(a) from public.agendamentos a
      where a.clinica_id=new.clinica_id and a.prof_id=new.prof_id and a.id<>new.id loop
    if not rwdent_agenda_guard.ativo(r) then continue; end if;
    dia_outro:=rwdent_agenda_guard.dia(r);
    if dia_outro is not null and abs(dia_outro-dia_atual)>1 then continue; end if;
    faixa_outro:=rwdent_agenda_guard.intervalo(r);
    if faixa_outro is null then
      raise exception using errcode='23514',message='Existe um registro de agenda sem horário verificável para este profissional.';
    end if;
    if faixa && faixa_outro then
      raise exception using errcode='23P01',message='O profissional já possui um agendamento neste intervalo.';
    end if;
  end loop;
  return null;
end $$;

revoke all on function rwdent_agenda_guard.conferir() from public;
drop trigger if exists rwdent_agenda_sem_sobreposicao on public.agendamentos;
create trigger rwdent_agenda_sem_sobreposicao
after insert or update or delete on public.agendamentos
for each row execute function rwdent_agenda_guard.conferir();

commit;
