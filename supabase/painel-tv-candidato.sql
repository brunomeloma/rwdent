-- CANDIDATO: validar em cópia isolada, após isolamento-clinica-candidato.sql.
begin;
create table if not exists public.rw_painel_tv_state(
  clinic_key text primary key,
  fila jsonb not null default '[]'::jsonb,
  atual jsonb,
  seq integer not null default 0,
  rev bigint not null default 0,
  atualizado timestamptz not null default now(),
  token_hash bytea,
  token_vence timestamptz
);
alter table public.rw_painel_tv_state enable row level security;
revoke all on table public.rw_painel_tv_state from public, anon, authenticated;
create unique index if not exists rw_painel_tv_token_idx on public.rw_painel_tv_state(token_hash) where token_hash is not null;

create or replace function public.rw_painel_tv_operar(
  p_clinica text, p_acao text default 'listar', p_nome text default null, p_token text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  u uuid:=auth.uid();
  dono boolean;
  s public.rw_painel_tv_state%rowtype;
  nome text;
  stamp timestamptz := clock_timestamp();
begin
  if u is null or p_clinica is null or length(p_clinica)>80 or p_acao is null then raise exception 'Acesso negado' using errcode='42501'; end if;
  select c.user_id=u into dono from public.clinicas c
    where c.id::text=p_clinica and c.id in(select rwdent_guard.clinicas_ativas()) and c.status='aprovado'
      and (c.expira_em is null or c.expira_em>stamp);
  if dono is null or (not dono and not exists(
    select 1 from public.clinica_membros m where m.clinica_id::text=p_clinica and m.user_id=u
  )) then raise exception 'Acesso negado' using errcode='42501'; end if;
  if p_acao not in ('listar','adicionar','chamar','repetir','limpar','parear','revogar') then
    raise exception 'Ação inválida' using errcode='22023';
  end if;
  if p_acao in ('parear','revogar') and not dono then raise exception 'Somente o titular pode parear a TV' using errcode='42501'; end if;
  if p_acao='listar' then
    select * into s from public.rw_painel_tv_state where clinic_key=p_clinica;
    return jsonb_build_object('fila',case when stamp-s.atualizado<interval '8 hours' then coalesce(s.fila,'[]'::jsonb) else '[]'::jsonb end,
      'atual',case when stamp-s.atualizado<interval '8 hours' then s.atual else null end,
      'rev',coalesce(s.rev,0),'pareada',coalesce(s.token_vence>stamp,false),'dono',dono);
  end if;
  insert into public.rw_painel_tv_state(clinic_key) values(p_clinica) on conflict do nothing;
  select * into s from public.rw_painel_tv_state where clinic_key=p_clinica for update;
  if stamp-s.atualizado>=interval '8 hours' then s.fila:='[]'::jsonb; s.atual:=null; end if;
  if p_acao='adicionar' then
    if jsonb_array_length(s.fila)>=100 then raise exception 'Fila cheia' using errcode='22023'; end if;
    -- Primeiro nome opcional, sem sobrenome, números ou campos clínicos.
    nome:=nullif(split_part(btrim(coalesce(p_nome,'')), ' ', 1),'');
    if nome is not null and (length(nome)>25 or nome!~'^[[:alpha:]]+(-[[:alpha:]]+)*$') then
      raise exception 'Informe somente o primeiro nome' using errcode='22023';
    end if;
    s.seq:=(s.seq % 999999)+1;
    s.fila:=s.fila||jsonb_build_array(jsonb_build_object('numero',s.seq,'primeiro_nome',nome));
  elsif p_acao='chamar' then
    if jsonb_array_length(s.fila)=0 then raise exception 'Fila vazia' using errcode='22023'; end if;
    s.atual:=(s.fila->0)||jsonb_build_object('chamado_em',stamp);
    s.fila:=s.fila-0;
  elsif p_acao='repetir' then
    if s.atual is null then raise exception 'Não há chamada para repetir' using errcode='22023'; end if;
    s.atual:=s.atual||jsonb_build_object('chamado_em',stamp);
  elsif p_acao='limpar' then
    s.atual:=null;
  elsif p_acao='parear' then
    if p_token is null or p_token!~'^[a-f0-9]{64}$' then raise exception 'Chave inválida' using errcode='22023'; end if;
    s.token_hash:=sha256(convert_to(p_token,'UTF8')); s.token_vence:=stamp+interval '8 hours';
  elsif p_acao='revogar' then
    s.token_hash:=null; s.token_vence:=null; s.atual:=null;
  end if;
  update public.rw_painel_tv_state set fila=s.fila, atual=s.atual, seq=s.seq, rev=s.rev+1,
    atualizado=stamp, token_hash=s.token_hash, token_vence=s.token_vence where clinic_key=p_clinica;
  return jsonb_build_object('fila',s.fila,'atual',s.atual,'rev',s.rev+1,'pareada',coalesce(s.token_vence>stamp,false),'dono',dono);
end;
$$;
revoke all on function public.rw_painel_tv_operar(text,text,text,text) from public, anon, authenticated;
grant execute on function public.rw_painel_tv_operar(text,text,text,text) to authenticated;

-- A TV não recebe uma sessão capaz de acessar o prontuário, só uma credencial de exibição.
create or replace function public.rw_painel_tv_exibir(p_token text)
returns jsonb
language plpgsql security definer stable set search_path = ''
as $$
declare
  s public.rw_painel_tv_state%rowtype;
begin
  if p_token is null or p_token!~'^[a-f0-9]{64}$' then return null; end if;
  select t.* into s from public.rw_painel_tv_state t join public.clinicas c on c.id::text=t.clinic_key
    where t.token_hash=sha256(convert_to(p_token,'UTF8')) and t.token_vence>now()
      and c.status='aprovado' and (c.expira_em is null or c.expira_em>now());
  if not found then return null; end if;
  return jsonb_build_object('numero',case when (s.atual->>'chamado_em')::timestamptz>now()-interval '2 minutes' then s.atual->'numero' else null end,
    'primeiro_nome',case when (s.atual->>'chamado_em')::timestamptz>now()-interval '2 minutes' then s.atual->'primeiro_nome' else null end,
    'chamado_em',case when (s.atual->>'chamado_em')::timestamptz>now()-interval '2 minutes' then s.atual->'chamado_em' else null end);
end;
$$;
revoke all on function public.rw_painel_tv_exibir(text) from public, anon, authenticated;
grant execute on function public.rw_painel_tv_exibir(text) to anon, authenticated;
commit;
