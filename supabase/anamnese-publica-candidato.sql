-- CANDIDATO: apenas schema isolado com assinaturas-revisao-candidato.sql e RLS aplicados.
-- O link público nunca revela nome, ID ou histórico do paciente; só recebe a ficha.
begin;
create schema if not exists rwdent_guard;
revoke all on schema rwdent_guard from public;
grant usage on schema rwdent_guard to anon, authenticated;

alter table public.anamnese_links add column if not exists rw_base_rev bigint;
alter table public.anamnese_links enable row level security;
revoke update on public.anamnese_links from public, anon, authenticated;
drop policy if exists rw_anamnese_link_imutavel on public.anamnese_links;
create policy rw_anamnese_link_imutavel on public.anamnese_links as restrictive for update to anon, authenticated
  using(false) with check(false);
revoke select, insert, delete on public.anamnese_links from public, anon;
revoke all on public.anamneses from public, anon;

create or replace function rwdent_guard.anamnese_snapshot()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  -- O emissor não pode escolher revisão, prolongar validade ou usar token previsível.
  new.token := pg_catalog.gen_random_uuid();
  new.used_at := null;
  new.created_at := now();
  new.expires_at := least(coalesce(new.expires_at,now()+interval '7 days'),now()+interval '7 days');
  select a.rw_doc_rev into new.rw_base_rev from public.anamneses a
    where a.paciente_id=new.paciente_id and a.clinica_id=new.clinica_id;
  return new;
end $$;
revoke all on function rwdent_guard.anamnese_snapshot() from public, anon, authenticated;
drop trigger if exists rw_anamnese_snapshot on public.anamnese_links;
create trigger rw_anamnese_snapshot before insert on public.anamnese_links
  for each row execute function rwdent_guard.anamnese_snapshot();

create or replace function rwdent_guard.contexto_anamnese(p_token uuid)
returns table(clinica_nome text) language sql stable security definer set search_path='' as $$
  select c.nome_cli
  from public.anamnese_links l
    join public.pacientes p on p.id=l.paciente_id and p.clinica_id=l.clinica_id
    join public.clinicas c on c.id=l.clinica_id
    left join public.anamneses a on a.paciente_id=l.paciente_id and a.clinica_id=l.clinica_id
  where l.token=p_token and l.used_at is null and l.expires_at>now() and l.created_at>=now()-interval '7 days'
    and c.status='aprovado' and (c.expira_em is null or c.expira_em>now())
    and l.rw_base_rev is not distinct from a.rw_doc_rev
    and public.rwdent_doc_json(public.rwdent_doc_json(to_jsonb(a.dados))->'assinaturas')='{}'::jsonb
    and public.rwdent_doc_json(public.rwdent_doc_json(to_jsonb(p)->'anamnese')->'assinaturas')='{}'::jsonb
$$;
revoke all on function rwdent_guard.contexto_anamnese(uuid) from public;
grant execute on function rwdent_guard.contexto_anamnese(uuid) to anon, authenticated;

create or replace function rwdent_guard.receber_anamnese(p_token uuid,p_dados jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare l public.anamnese_links%rowtype; a public.anamneses%rowtype;
 antigo jsonb; legado jsonb; k text; v jsonb; d text; cond jsonb; gravadas int;
 chaves text[]:=array['queixa','medicacao','medicacaoQual','alergia','alergiaQual','paTipo','pa','doencas','doencaEsp',
 'cirurgia','sangramento','cicatriz','gestante','gestanteSemana','anestesia','dorDente','sangGeng','sangGengQuando',
 'bocaSeca','dorMaxilar','parasFunc','tatuagem','fumante','fio','escovacoes','ultimoTrat','antecFam'];
 condicoes text[]:=array['anemia','diabete','respiratoria','osteoporose','sifilis','hiv','epilepsia','cancer','cardiaco',
 'febreReumatica','hemorragia','hepatite','hipertensao','endocrino','herpes','endocardite','tuberculose','afta','distPsicologico'];
begin
 if p_dados is null or jsonb_typeof(p_dados)<>'object' or p_dados='{}'::jsonb or octet_length(p_dados::text)>24000 then
   raise exception 'Ficha inválida';
 end if;
 for k,v in select * from jsonb_each(p_dados) loop
   if not k=any(chaves) then raise exception 'Ficha inválida'; end if;
   if k='doencas' then
     if jsonb_typeof(v)<>'object' then raise exception 'Ficha inválida'; end if;
     for d,cond in select * from jsonb_each(v) loop
       if not d=any(condicoes) or jsonb_typeof(cond)<>'boolean' then raise exception 'Ficha inválida'; end if;
     end loop;
   elsif jsonb_typeof(v)<>'string' or char_length(v#>>'{}')>4000 then raise exception 'Ficha inválida'; end if;
 end loop;

 select * into l from public.anamnese_links where token=p_token and used_at is null
   and expires_at>now() and created_at>=now()-interval '7 days' for update;
 if not found then raise exception 'Link indisponível'; end if;
 -- Serializa links diferentes do mesmo paciente. A revisão impede que um link
 -- antigo sobrescreva uma edição clínica ocorrida depois de sua emissão.
 select public.rwdent_doc_json(to_jsonb(p)->'anamnese') into legado
   from public.pacientes p join public.clinicas c on c.id=p.clinica_id
   where p.id=l.paciente_id and p.clinica_id=l.clinica_id and c.status='aprovado'
   and (c.expira_em is null or c.expira_em>now()) for update of p;
 if not found or jsonb_typeof(legado)<>'object' or public.rwdent_doc_json(legado->'assinaturas')<>'{}'::jsonb then raise exception 'Link indisponível'; end if;

 select * into a from public.anamneses where paciente_id=l.paciente_id and clinica_id=l.clinica_id for update;
 if not found then
   if l.rw_base_rev is not null then raise exception 'Link indisponível'; end if;
   insert into public.anamneses(paciente_id,clinica_id,dados) values(l.paciente_id,l.clinica_id,legado||p_dados)
     on conflict do nothing;
 else
   antigo:=public.rwdent_doc_json(to_jsonb(a.dados));
   if l.rw_base_rev is distinct from a.rw_doc_rev or jsonb_typeof(antigo)<>'object'
      or public.rwdent_doc_json(antigo->'assinaturas')<>'{}'::jsonb then
     raise exception 'Link indisponível';
   end if;
   update public.anamneses set dados=antigo||p_dados
     where paciente_id=l.paciente_id and clinica_id=l.clinica_id and rw_doc_rev=l.rw_base_rev;
 end if;
 get diagnostics gravadas=row_count;
 if gravadas<>1 then raise exception 'Link indisponível'; end if;
 update public.anamnese_links set used_at=now() where token=p_token;
end $$;
revoke all on function rwdent_guard.receber_anamnese(uuid,jsonb) from public;
grant execute on function rwdent_guard.receber_anamnese(uuid,jsonb) to anon, authenticated;

create or replace function public.rwdent_get_anamnese_context_v2(p_token uuid)
returns table(clinica_nome text) language sql stable security invoker set search_path='' as $$
 select * from rwdent_guard.contexto_anamnese(p_token)
$$;
create or replace function public.rwdent_submit_anamnese_v2(p_token uuid,p_dados jsonb)
returns void language sql security invoker set search_path='' as $$
 select rwdent_guard.receber_anamnese(p_token,p_dados)
$$;
revoke all on function public.rwdent_get_anamnese_context_v2(uuid) from public;
revoke all on function public.rwdent_submit_anamnese_v2(uuid,jsonb) from public;
grant execute on function public.rwdent_get_anamnese_context_v2(uuid) to anon, authenticated;
grant execute on function public.rwdent_submit_anamnese_v2(uuid,jsonb) to anon, authenticated;

-- Fechar versões legadas (uuid/text e outros overloads) no mesmo corte de versão.
do $$
declare p record;
begin
  for p in select x.oid::regprocedure as sig from pg_proc x where x.pronamespace='public'::regnamespace
    and x.proname in ('rwdent_get_anamnese_context','rwdent_submit_anamnese')
  loop execute format('revoke all on function %s from public, anon, authenticated',p.sig); end loop;
end $$;
commit;
