-- CANDIDATO: banco sintético/isolado; depende de isolamento-clinica-candidato.sql.
-- Não escreve nenhuma tabela existente.
begin;
create table public.estoque_lotes (
  id uuid primary key default gen_random_uuid(),
  clinica_id uuid not null references public.clinicas(id),
  material_id bigint not null check (material_id between 1 and 9007199254740991),
  codigo text not null check (char_length(codigo) between 1 and 50 and codigo = btrim(codigo) and codigo !~ '[[:cntrl:]]'),
  validade date not null check (validade between date '1900-01-01' and date '9999-12-31'),
  arquivado boolean not null default false,
  revisao integer not null default 1 check (revisao > 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index rw_lotes_codigo_ativo on public.estoque_lotes (clinica_id, material_id, lower(codigo)) where not arquivado;
create index rw_lotes_validade_ativa on public.estoque_lotes (clinica_id, validade) where not arquivado;
alter table public.estoque_lotes enable row level security;
revoke all on public.estoque_lotes from public, anon, authenticated;
grant select on public.estoque_lotes to authenticated;
grant insert (clinica_id, material_id, codigo, validade) on public.estoque_lotes to authenticated;
grant update (material_id, codigo, validade, arquivado) on public.estoque_lotes to authenticated;
create policy rw_lotes_select on public.estoque_lotes for select to authenticated
  using (clinica_id in (select rwdent_guard.clinicas_ativas()));
create policy rw_lotes_insert on public.estoque_lotes for insert to authenticated
  with check (clinica_id in (select rwdent_guard.clinicas_ativas()));
create policy rw_lotes_update on public.estoque_lotes for update to authenticated
  using (clinica_id in (select rwdent_guard.clinicas_ativas()) and not arquivado)
  with check (clinica_id in (select rwdent_guard.clinicas_ativas()));

create function rwdent_guard.valida_lote_estoque()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare n_config bigint; n_material bigint;
begin
  if not exists (select 1 from rwdent_guard.clinicas_ativas() as active(id) where active.id = new.clinica_id) then
    raise exception 'Clínica sem acesso ao lote' using errcode='42501';
  end if;
  if tg_op = 'UPDATE' then
    if old.arquivado or new.clinica_id <> old.clinica_id or new.id <> old.id then
      raise exception 'Lote não pode mudar de clínica ou ser reativado' using errcode='42501';
    end if;
    if new.arquivado and (new.material_id <> old.material_id or new.codigo <> old.codigo or new.validade <> old.validade) then
      raise exception 'Arquivamento não edita os campos do lote' using errcode='23514';
    end if;
    new.revisao := old.revisao + 1;
    new.atualizado_em := now();
  end if;
  if not new.arquivado then
    select count(*) into n_config from public.financeiro_config f where f.clinica_id = new.clinica_id;
    select count(*) into n_material from public.financeiro_config f
    cross join lateral jsonb_array_elements(case when jsonb_typeof(f.mats::jsonb)='array' then f.mats::jsonb else '[]'::jsonb end) as m(item)
    where f.clinica_id = new.clinica_id and m.item->>'id' = new.material_id::text
      and coalesce(m.item->'arquivado','false'::jsonb) in ('false'::jsonb,'null'::jsonb);
    if n_config <> 1 or n_material <> 1 then
      raise exception 'Material não confirmado no catálogo da clínica' using errcode='23514';
    end if;
  end if;
  return new;
end $$;
revoke all on function rwdent_guard.valida_lote_estoque() from public, anon, authenticated;
create trigger rw_lotes_validar before insert or update on public.estoque_lotes
  for each row execute function rwdent_guard.valida_lote_estoque();
commit;
