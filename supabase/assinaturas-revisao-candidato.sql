-- CANDIDATO. Executar somente em cópia isolada do schema para validação.
-- Adiciona uma revisão não sensível por linha. Evita documentos/assinaturas
-- base64 nas URLs dos filtros PostgREST. Não modifica valores clínicos existentes.
begin;
create or replace function public.rwdent_doc_rev_incrementar()
returns trigger language plpgsql set search_path='' as $$
begin
  new.rw_doc_rev := old.rw_doc_rev + 1;
  return new;
end;
$$;
revoke all on function public.rwdent_doc_rev_incrementar() from public;

-- Normaliza colunas históricas json/jsonb/text sem alterar seus valores.
create or replace function public.rwdent_doc_json(v jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
begin
 if v is null or v='null'::jsonb then return '{}'::jsonb; end if;
 if jsonb_typeof(v)='string' then
   if btrim(v#>>'{}')='' then return '{}'::jsonb; end if;
   return (v#>>'{}')::jsonb;
 end if;
 return v;
end $$;
revoke all on function public.rwdent_doc_json(jsonb) from public;

create or replace function public.rwdent_doc_preservar_marcas(antes jsonb,depois jsonb)
returns boolean language sql immutable set search_path='' as $$
 select case when jsonb_typeof(coalesce(antes,'{}'::jsonb))<>'object' then false
 when jsonb_typeof(coalesce(depois,'{}'::jsonb))<>'object' then false
 else coalesce(depois,'{}'::jsonb) @> coalesce(antes,'{}'::jsonb) end
$$;
revoke all on function public.rwdent_doc_preservar_marcas(jsonb,jsonb) from public;

-- Trigger de preservação: permite acrescentar papel não assinado ou versão
-- de TCLE, mas recusa a remoção/substituição de marcas/versões existentes.
-- Não autentica o autor, não substitui carimbo do tempo nem assinatura ICP.
create or replace function public.rwdent_doc_preservar()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 a jsonb := to_jsonb(old);
 b jsonb := case when tg_op='DELETE' then null else to_jsonb(new) end;
 o jsonb; n jsonb; ov jsonb; nv jsonb; sa jsonb; sn jsonb; i integer;
begin
 if tg_op='UPDATE' and ((a->'id') is distinct from (b->'id') or (a->'clinica_id') is distinct from (b->'clinica_id') or (a->'paciente_id') is distinct from (b->'paciente_id')) then
   raise exception 'Identificação do registro clínico deve ser preservada';
 end if;
 if tg_table_name='pacientes' then
   if (a->'termo_consentimento') is distinct from (b->'termo_consentimento') then
     o:=public.rwdent_doc_json(a->'termo_consentimento');
     n:=public.rwdent_doc_json(b->'termo_consentimento');
     ov:=coalesce(nullif(o->'rwVersoes','null'::jsonb),'[]'::jsonb);nv:=coalesce(nullif(n->'rwVersoes','null'::jsonb),'[]'::jsonb);
     sa:=public.rwdent_doc_json(o->'assinaturas');
     if jsonb_typeof(ov)<>'array' or jsonb_typeof(nv)<>'array' then raise exception 'Histórico do termo inválido'; end if;
     if (sa<>'{}'::jsonb or jsonb_array_length(ov)>0) then
       if tg_op='DELETE' or (o-'rwVersoes') is distinct from (n-'rwVersoes') or jsonb_array_length(nv)<jsonb_array_length(ov)
         then raise exception 'O termo anterior deve ser preservado'; end if;
       for i in 0..jsonb_array_length(ov)-1 loop
         if ((ov->i)-'signatures') is distinct from ((nv->i)-'signatures')
            or not public.rwdent_doc_preservar_marcas((ov->i)->'signatures',(nv->i)->'signatures')
           then raise exception 'Versão assinada não pode ser substituída'; end if;
       end loop;
     end if;
   end if;
   if (a->'anamnese') is distinct from (b->'anamnese') then
     o:=public.rwdent_doc_json(a->'anamnese');n:=public.rwdent_doc_json(b->'anamnese');
     sa:=public.rwdent_doc_json(o->'assinaturas');
     if sa<>'{}'::jsonb and (tg_op='DELETE' or (o-'assinaturas') is distinct from (n-'assinaturas')
        or not public.rwdent_doc_preservar_marcas(sa,n->'assinaturas')) then
       raise exception 'Anamnese assinada deve ser preservada';
     end if;
   end if;
 elsif tg_table_name='anamneses' then
   if (a->'dados') is distinct from (b->'dados') then
     o:=public.rwdent_doc_json(a->'dados');n:=public.rwdent_doc_json(b->'dados');
     sa:=public.rwdent_doc_json(o->'assinaturas');
     if sa<>'{}'::jsonb and (tg_op='DELETE' or (o-'assinaturas') is distinct from (n-'assinaturas')
       or not public.rwdent_doc_preservar_marcas(sa,n->'assinaturas')) then
       raise exception 'Anamnese assinada deve ser preservada';
     end if;
   end if;
 elsif tg_table_name='atendimentos_odonto' then
   o:=public.rwdent_doc_json(a->'assinaturas');n:=public.rwdent_doc_json(b->'assinaturas');
   if o<>'{}'::jsonb and (tg_op='DELETE' or not public.rwdent_doc_preservar_marcas(o,n)
     or (a-ARRAY['assinaturas','rw_doc_rev','updated_at']) is distinct from (b-ARRAY['assinaturas','rw_doc_rev','updated_at'])) then
     raise exception 'Atendimento assinado deve ser preservado';
   end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.rwdent_doc_preservar() from public;

do $$
declare t text;
begin
 foreach t in array array['pacientes','anamneses','atendimentos_odonto'] loop
   if to_regclass('public.'||t) is null then
     if t='anamneses' then continue; end if;
     raise exception 'Tabela obrigatória ausente: %',t;
   end if;
   execute format('alter table public.%I add column if not exists rw_doc_rev bigint not null default 0',t);
   execute format('drop trigger if exists rw_doc_rev_incrementar on public.%I',t);
   execute format('create trigger rw_doc_rev_incrementar before update on public.%I for each row execute function public.rwdent_doc_rev_incrementar()',t);
   execute format('drop trigger if exists rw_doc_preservar on public.%I',t);
   execute format('create trigger rw_doc_preservar before update or delete on public.%I for each row execute function public.rwdent_doc_preservar()',t);
 end loop;
end $$;
commit;
