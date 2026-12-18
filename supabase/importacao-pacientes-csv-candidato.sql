-- CANDIDATO: aplicar exclusivamente em ambiente descartável antes da revisão.
-- Requer isolamento-clinica-candidato.sql. Não altera nenhuma linha existente.
begin;
create or replace function public.rwdent_importar_pacientes_csv(p_clinica uuid, p_linhas jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  linha jsonb;
  nome text;
  nome_chave text;
  nasc text;
  data_nasc date;
  dest_nasc public.pacientes.nascimento%type;
  tel text;
  mail text;
  doc text;
  plano text;
  inseridos integer := 0;
  duplicados integer := 0;
  n integer;
  peso integer;
  soma integer;
  ch_acento constant text := 'áàâãäéèêëíìîïóòôõöúùûüçñ';
  ch_plain constant text := 'aaaaaeeeeiiiiooooouuuucn';
  hoje date := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_clinica is null or (select auth.uid()) is null
    or not exists(select 1 from public.clinicas c where c.id=p_clinica and c.user_id=(select auth.uid()))
    or not exists(select 1 from rwdent_guard.clinicas_ativas() a where a=p_clinica)
  then
    raise exception 'Importação reservada ao titular da clínica ativa.' using errcode='42501';
  end if;
  if p_linhas is null or pg_catalog.jsonb_typeof(p_linhas)<>'array' or pg_catalog.octet_length(p_linhas::text)>262144 then
    raise exception 'Arquivo de pacientes inválido.' using errcode='22023';
  end if;
  if pg_catalog.jsonb_array_length(p_linhas) not between 1 and 200 then
    raise exception 'Envie entre 1 e 200 linhas.' using errcode='22023';
  end if;
  -- Serializa importações desta clínica, inclusive reenvio após perda de resposta.
  -- Não altera RLS nem bloqueia outras clínicas.
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('rwdent:patient-import:'||p_clinica::text,0)) then
    raise exception 'Já existe uma importação em andamento.' using errcode='55P03';
  end if;
  for linha in select value from pg_catalog.jsonb_array_elements(p_linhas) loop
    if pg_catalog.jsonb_typeof(linha)<>'object' then
      raise exception 'Linha inválida.' using errcode='22023';
    end if;
    if exists(select 1 from pg_catalog.jsonb_each(linha) x where
      x.key not in ('nome','nascimento','telefone','email','cpf','plano') or pg_catalog.jsonb_typeof(x.value)<>'string') then
      raise exception 'Coluna não permitida ou com formato inválido.' using errcode='22023';
    end if;
    nome:=pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(linha->>'nome',''),'[[:space:]]+',' ','g'));
    nasc:=coalesce(linha->>'nascimento','');
    tel:=coalesce(linha->>'telefone','');
    mail:=pg_catalog.btrim(coalesce(linha->>'email',''));
    doc:=coalesce(linha->>'cpf','');
    plano:=pg_catalog.btrim(coalesce(linha->>'plano',''));
    if pg_catalog.char_length(nome) not between 2 and 120 or nome !~ '[[:alpha:]]'
      or (tel<>'' and tel !~ '^[0-9]{10,11}$')
      or pg_catalog.char_length(mail)>160 or (mail<>'' and mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
      or pg_catalog.char_length(plano)>120
      or (doc<>'' and (doc !~ '^[0-9]{11}$' or doc~'^([0-9])\1{10}$'))
      or (nasc='' and doc='' and tel='') then
      raise exception 'Uma linha não atende às regras da importação.' using errcode='22023';
    end if;
    if doc<>'' then
      for n in 9..10 loop
        soma:=0;
        for peso in 1..n loop
          soma:=soma+pg_catalog.substr(doc,peso,1)::integer*(n+2-peso);
        end loop;
        if (soma*10)%11%10<>pg_catalog.substr(doc,n+1,1)::integer then
          raise exception 'Uma linha possui CPF inválido.' using errcode='22023';
        end if;
      end loop;
    end if;
    data_nasc:=null;
    if nasc<>'' then
      if nasc !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'Uma linha possui data inválida.' using errcode='22023';
      end if;
      begin data_nasc:=nasc::date;
      exception when datetime_field_overflow or invalid_datetime_format then
        raise exception 'Uma linha possui data inválida.' using errcode='22023';
      end;
      if data_nasc<'1900-01-01'::date or data_nasc>hoje or (data_nasc+interval '18 years')::date>hoje then
        raise exception 'Nascimento inválido ou cadastro de menor sem responsável.' using errcode='22023';
      end if;
    end if;
    nome_chave:=pg_catalog.translate(pg_catalog.lower(nome),ch_acento,ch_plain);
    if exists(
      select 1 from public.pacientes p where p.clinica_id=p_clinica and (
        (doc<>'' and pg_catalog.regexp_replace(coalesce(p.cpf,''),'[^0-9]','','g')=doc)
        or (
          pg_catalog.translate(pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(p.nome,'[[:space:]]+',' ','g'))),ch_acento,ch_plain)=nome_chave
          and ((nasc<>'' and p.nascimento::text=nasc)
            or (tel<>'' and pg_catalog.regexp_replace(
              pg_catalog.regexp_replace(coalesce(p.telefone,''),'[^0-9]','','g'),'^55([0-9]{10,11})$','\1')=tel))
        )
      )
    ) then duplicados:=duplicados+1; continue;
    end if;
    dest_nasc:=nullif(nasc,'');
    insert into public.pacientes(clinica_id,nome,nascimento,telefone,email,cpf,plano)
    values(p_clinica,nome,dest_nasc,tel,mail,doc,plano) on conflict do nothing;
    if found then inseridos:=inseridos+1; else duplicados:=duplicados+1; end if;
  end loop;
  return pg_catalog.jsonb_build_object('inseridos',inseridos,'duplicados',duplicados);
end;
$$;
revoke all on function public.rwdent_importar_pacientes_csv(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.rwdent_importar_pacientes_csv(uuid,jsonb) to authenticated;
commit;
