-- Pareamento reverso de TV: código público curto apenas identifica um pedido.
-- A TV mantém um segredo aleatório de 256 bits; o titular e a TV confirmam.
-- Nenhuma tabela clínica, preço, estoque ou prontuário é atualizado pela migração.
begin;
create table if not exists rwdent_guard.tv_pareamentos (
  token_hash bytea primary key,
  codigo text not null unique check (codigo ~ '^[0-9]{8}$'),
  vence_em timestamptz not null,
  clinic_key text,
  titular uuid
);
alter table rwdent_guard.tv_pareamentos enable row level security;
revoke all on table rwdent_guard.tv_pareamentos from public,anon,authenticated;
create index if not exists rw_tv_pareamentos_vence_idx on rwdent_guard.tv_pareamentos(vence_em);

create or replace function public.rw_painel_tv_pedir(p_token text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare h bytea; c text; r rwdent_guard.tv_pareamentos%rowtype; t timestamptz:=clock_timestamp();
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return jsonb_build_object('status','invalido'); end if;
 h:=sha256(convert_to(p_token,'UTF8'));
 perform pg_advisory_xact_lock(893672145);
 delete from rwdent_guard.tv_pareamentos where vence_em<=t;
 select * into r from rwdent_guard.tv_pareamentos where token_hash=h;
 if found then return jsonb_build_object('status','pendente','codigo',r.codigo,'vence_em',r.vence_em); end if;
 if exists(select 1 from public.rw_painel_tv_state where token_hash=h and token_vence>t) then return jsonb_build_object('status','conectada'); end if;
 if (select count(*) from rwdent_guard.tv_pareamentos)>=1000 then return jsonb_build_object('status','ocupado'); end if;
 c:=lpad(((get_byte(h,0)::bigint*16777216+get_byte(h,1)::bigint*65536+get_byte(h,2)::bigint*256+get_byte(h,3)::bigint)%100000000)::text,8,'0');
 insert into rwdent_guard.tv_pareamentos(token_hash,codigo,vence_em) values(h,c,t+interval '5 minutes') on conflict do nothing;
 if not found then return jsonb_build_object('status','colisao'); end if;
 return jsonb_build_object('status','pendente','codigo',c,'vence_em',t+interval '5 minutes');
end; $$;

create or replace function public.rw_painel_tv_vincular(p_clinica text,p_codigo text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare u uuid:=auth.uid(); t timestamptz:=clock_timestamp(); r rwdent_guard.tv_pareamentos%rowtype;
begin
 if u is null or p_clinica is null or length(p_clinica)>80 or p_codigo is null or p_codigo !~ '^[0-9]{8}$' then return jsonb_build_object('status','invalido'); end if;
 if not exists(select 1 from public.clinicas c where c.id::text=p_clinica and c.user_id=u and c.id in(select rwdent_guard.clinicas_ativas()) and c.status='aprovado' and (c.expira_em is null or c.expira_em>t)) then
   return jsonb_build_object('status','negado');
 end if;
 select * into r from rwdent_guard.tv_pareamentos where codigo=p_codigo and vence_em>t for update;
 if not found or (r.clinic_key is not null and (r.clinic_key<>p_clinica or r.titular is distinct from u)) then return jsonb_build_object('status','invalido'); end if;
 update rwdent_guard.tv_pareamentos set clinic_key=p_clinica,titular=u where token_hash=r.token_hash;
 return jsonb_build_object('status','aguardando_tv');
end; $$;

create or replace function public.rw_painel_tv_confirmar(p_token text,p_confirmar boolean default false)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare h bytea; r rwdent_guard.tv_pareamentos%rowtype; t timestamptz:=clock_timestamp(); nome text;
begin
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return jsonb_build_object('status','invalido'); end if;
 h:=sha256(convert_to(p_token,'UTF8'));
 select * into r from rwdent_guard.tv_pareamentos where token_hash=h and vence_em>t for update;
 if not found then
   if exists(select 1 from public.rw_painel_tv_state s join public.clinicas c on c.id::text=s.clinic_key where s.token_hash=h and s.token_vence>t and c.status='aprovado' and (c.expira_em is null or c.expira_em>t)) then return jsonb_build_object('status','conectada'); end if;
   return jsonb_build_object('status','expirado');
 end if;
 if r.clinic_key is null then return jsonb_build_object('status','pendente'); end if;
 select coalesce(nullif(c.nome_cli,''),'Clínica RWDent') into nome from public.clinicas c
 where c.id::text=r.clinic_key and c.user_id=r.titular and c.status='aprovado' and (c.expira_em is null or c.expira_em>t);
 if not found then return jsonb_build_object('status','expirado'); end if;
 if p_confirmar is distinct from true then return jsonb_build_object('status','confirmar','clinica',left(nome,100)); end if;
 insert into public.rw_painel_tv_state as s(clinic_key,token_hash,token_vence)
 values(r.clinic_key,h,t+interval '8 hours')
 on conflict (clinic_key) do update set token_hash=excluded.token_hash,token_vence=excluded.token_vence,rev=s.rev+1;
 delete from rwdent_guard.tv_pareamentos where token_hash=h;
 return jsonb_build_object('status','conectada');
end; $$;

revoke all on function public.rw_painel_tv_pedir(text) from public,anon,authenticated;
revoke all on function public.rw_painel_tv_vincular(text,text) from public,anon,authenticated;
revoke all on function public.rw_painel_tv_confirmar(text,boolean) from public,anon,authenticated;
grant execute on function public.rw_painel_tv_pedir(text) to anon,authenticated;
grant execute on function public.rw_painel_tv_vincular(text,text) to authenticated;
grant execute on function public.rw_painel_tv_confirmar(text,boolean) to anon,authenticated;
commit;
