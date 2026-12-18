-- CANDIDATO. Executar somente em cópia descartável. Requer agenda-concorrencia-candidato.sql.
begin;
do $$ begin
 if not exists(select 1 from pg_trigger where tgrelid='public.agendamentos'::regclass
 and tgname='rwdent_agenda_sem_sobreposicao' and tgenabled='O' and not tgisinternal)
 then raise exception 'Proteção concorrente da agenda não instalada'; end if;
end $$;
create schema if not exists rwdent_booking;
revoke all on schema rwdent_booking from public,anon,authenticated,service_role;
create table if not exists rwdent_booking.config(
 clinic uuid primary key references public.clinicas(id) on delete cascade,
 code uuid unique default gen_random_uuid(), enabled boolean not null default true
);
create table if not exists rwdent_booking.slots(
 id uuid primary key default gen_random_uuid(),
 clinic uuid not null references rwdent_booking.config(clinic) on delete cascade,
 prof bigint not null check(prof>0), start_at timestamp not null, published boolean not null default true,
 unique(clinic,prof,start_at),unique(id,clinic)
);
create index if not exists rw_book_open_idx on rwdent_booking.slots(clinic,start_at) where published;
create table if not exists rwdent_booking.requests(
 id uuid primary key default gen_random_uuid(),clinic uuid not null,slot uuid not null,
 key_hash text not null check(key_hash ~ '^[0-9a-f]{64}$'),
 person text not null check(char_length(person) between 2 and 80),
 phone text not null check(phone ~ '^[1-9][1-9][0-9]{8,9}$'),
 created timestamptz not null default now(),expires timestamptz not null,
 state text not null default 'pendente' check(state in ('pendente','confirmado','recusado')),
 appointment bigint,unique(clinic,key_hash),
 foreign key(slot,clinic) references rwdent_booking.slots(id,clinic) on delete cascade
);
create index if not exists rw_book_requests_due on rwdent_booking.requests(slot,expires) where state='pendente';
create index if not exists rw_book_requests_clinic on rwdent_booking.requests(clinic,created);
create table if not exists rwdent_booking.rate(key_hash text not null, bucket bigint not null,n int not null,primary key(key_hash,bucket));
create index if not exists rw_book_rate_idx on rwdent_booking.rate(bucket);
alter table rwdent_booking.config enable row level security;
alter table rwdent_booking.slots enable row level security;
alter table rwdent_booking.requests enable row level security;
alter table rwdent_booking.rate enable row level security;
revoke all on all tables in schema rwdent_booking from public,anon,authenticated,service_role;

create or replace function rwdent_booking.lock_slot(c uuid,p bigint) returns void
language sql volatile set search_path='' as $$
 select pg_advisory_xact_lock(rwdent_agenda_guard.chave(jsonb_build_object('clinica_id',c,'prof_id',p)))
$$;
create or replace function rwdent_booking.free_slot(c uuid,p bigint,t timestamp) returns boolean
language sql stable set search_path='' as $$
 select exists(select 1 from public.profissionais f where f.clinica_id=c and f.id=p)
 and not exists(select 1 from public.agendamentos a where a.clinica_id=c and a.prof_id=p
   and rwdent_agenda_guard.ativo(to_jsonb(a))
   and (rwdent_agenda_guard.dia(to_jsonb(a)) is null or
     (abs(rwdent_agenda_guard.dia(to_jsonb(a))-t::date)<=1 and
       (rwdent_agenda_guard.intervalo(to_jsonb(a)) is null or
        rwdent_agenda_guard.intervalo(to_jsonb(a)) && tsrange(t,t+interval '30 minutes','[)')))))
$$;
create or replace function rwdent_booking.no_pending(c uuid,p bigint,t timestamp) returns boolean
language sql stable set search_path='' as $$
 select not exists(select 1 from rwdent_booking.slots h join rwdent_booking.requests r
  on r.slot=h.id and r.clinic=h.clinic where h.clinic=c and h.prof=p and h.published
  and h.start_at>t-interval '30 minutes' and h.start_at<t+interval '30 minutes'
  and r.state='pendente' and r.expires>now())
$$;
create or replace function rwdent_booking.cap(k text,m int) returns boolean
language plpgsql volatile set search_path='' as $$
declare b bigint:=floor(extract(epoch from clock_timestamp())/60); result int;
begin
 if k is null or k !~ '^[0-9a-f]{64}$' then return false; end if;
 insert into rwdent_booking.rate as t values(k,b,1)
 on conflict(key_hash,bucket) do update set n=t.n+1 where t.n<m returning n into result;
 if result is null then return false; end if;
 delete from rwdent_booking.rate t where (t.key_hash,t.bucket) in (select x.key_hash,x.bucket
 from rwdent_booking.rate x where x.bucket<b-15 order by x.bucket limit 25 for update skip locked);
 return true;
end $$;
create or replace function rwdent_booking.customer(action text,link uuid,network text,clinic_cap text,slot_id uuid,receipt text,person_name text,phone_number text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c uuid; label text; t timestamp:=timezone('America/Fortaleza',now()); e timestamptz;
 h rwdent_booking.slots%rowtype; r rwdent_booking.requests%rowtype;
begin
 if action is null or action not in ('listar','solicitar','estado') then return '{"code":"invalid"}'; end if;
 -- Aggregate cap before looking up public links; changing identifiers or
 -- changing network does not bypass the overall budget.
 if not rwdent_booking.cap(repeat('0',64),300) then return '{"code":"rate"}'; end if;
 if not rwdent_booking.cap(network,case action when 'solicitar' then 8 else 36 end) then return '{"code":"rate"}'; end if;
 select q.clinic,g.nome_cli into c,label from rwdent_booking.config q join public.clinicas g on g.id=q.clinic
 where q.code=link and q.enabled and g.status='aprovado' and (g.expira_em is null or g.expira_em>now()) for share of q,g;
 if not found then return '{"code":"unavailable"}'; end if;
 if action='listar' then
  return jsonb_build_object('code','ok','clinic',label,'slots',coalesce((select jsonb_agg(
   jsonb_build_object('id',x.id,'date',to_char(x.start_at,'YYYY-MM-DD'),'time',to_char(x.start_at,'HH24:MI')) order by x.start_at)
   from (select distinct on (s.start_at) s.id,s.start_at from rwdent_booking.slots s where s.clinic=c and s.published
    and s.start_at>=t+interval '1 hour' and s.start_at<t+interval '61 days'
    and rwdent_booking.free_slot(c,s.prof,s.start_at) and rwdent_booking.no_pending(c,s.prof,s.start_at)
    order by s.start_at,s.id limit 120) x),'[]'::jsonb));
 end if;
 if receipt is null or receipt !~ '^[0-9a-f]{64}$' then return '{"code":"invalid"}'; end if;
 if action='solicitar' then
  if slot_id is null or person_name is null or char_length(trim(person_name)) not between 2 and 80
    or person_name ~ '[[:cntrl:]]' or phone_number is null or phone_number !~ '^[1-9][1-9][0-9]{8,9}$'
  then return '{"code":"invalid"}'; end if;
  if current_setting('transaction_isolation') not in ('read committed','read uncommitted') then return '{"code":"conflict"}'; end if;
  perform pg_advisory_xact_lock(hashtextextended('RW_BOOK_KEY:'||c||':'||receipt,0));
 end if;
 select s.* into r from rwdent_booking.requests s where s.clinic=c and s.key_hash=receipt;
 if found then
  if action='solicitar' and (r.slot<>slot_id or r.person<>trim(person_name) or r.phone<>phone_number) then return '{"code":"conflict"}'; end if;
  return jsonb_build_object('code','ok','status',case when r.state='pendente' and r.expires<=now() then 'expirado' else r.state end,'expires',r.expires);
 end if;
 if action='estado' then return '{"code":"unavailable"}'; end if;
 if not rwdent_booking.cap(clinic_cap,90) then return '{"code":"rate"}'; end if;
 select s.* into h from rwdent_booking.slots s where s.id=slot_id and s.clinic=c;
 if not found then return '{"code":"unavailable"}'; end if;
 perform pg_advisory_xact_lock(hashtextextended('RW_BOOK_PHONE:'||c||':'||phone_number,0));
 perform rwdent_booking.lock_slot(c,h.prof);
 select s.* into h from rwdent_booking.slots s where s.id=slot_id and s.clinic=c for update;
 if not found or not h.published or h.start_at<t+interval '1 hour' or h.start_at>=t+interval '61 days'
 or not rwdent_booking.free_slot(c,h.prof,h.start_at) or not rwdent_booking.no_pending(c,h.prof,h.start_at)
 or exists(select 1 from rwdent_booking.requests q where q.clinic=c and q.phone=phone_number and q.state='pendente' and q.expires>now())
 then return '{"code":"conflict"}'; end if;
 e:=least((h.start_at at time zone 'America/Fortaleza')-interval '20 minutes',now()+interval '12 hours');
 insert into rwdent_booking.requests(clinic,slot,key_hash,person,phone,expires) values(c,slot_id,receipt,trim(person_name),phone_number,e);
 return jsonb_build_object('code','ok','status','pendente','expires',e);
end $$;

create or replace function rwdent_booking.staff(actor uuid,tenant uuid,action text,professional bigint,day date,hour time,item uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare owner_ok boolean; t timestamp:=timezone('America/Fortaleza',now()); v_start timestamp;
 q rwdent_booking.config%rowtype; h rwdent_booking.slots%rowtype; r rwdent_booking.requests%rowtype;
 p public.profissionais%rowtype; typed public.agendamentos%rowtype; new_id bigint;
begin
 if actor is null or tenant is null then return '{"code":"forbidden"}'; end if;
 select c.user_id=actor into owner_ok from public.clinicas c where c.id=tenant and c.status='aprovado'
 and (c.expira_em is null or c.expira_em>now()) for share of c;
 if not found then return '{"code":"forbidden"}'; end if;
 -- Match the application: one membership takes precedence; multiple
 -- memberships or ownerships are ambiguous, not selectable by body ID.
 if exists(select 1 from public.clinica_membros m where m.user_id=actor) then
  if (select count(*) from public.clinica_membros m where m.user_id=actor)<>1
  or not exists(select 1 from public.clinica_membros m where m.clinica_id=tenant and m.user_id=actor and m.papel='secretaria')
  then return '{"code":"forbidden"}'; end if;
  owner_ok:=false;
 elsif owner_ok is not true or (select count(*) from public.clinicas c where c.user_id=actor)<>1 then return '{"code":"forbidden"}';
 end if;
 if not rwdent_booking.cap(encode(sha256(convert_to('staff:'||actor::text,'UTF8')),'hex'),90) then return '{"code":"rate"}'; end if;
 if action in ('ativar','pausar','publicar','retirar') and owner_ok is not true then return '{"code":"forbidden"}'; end if;
 if action='ativar' then
  insert into rwdent_booking.config as dest(clinic) values(tenant)
  on conflict(clinic) do update set enabled=true,code=coalesce(dest.code,gen_random_uuid());
  return '{"code":"ok"}';
 elsif action='pausar' then
  update rwdent_booking.config set enabled=false,code=null where clinic=tenant;
  update rwdent_booking.requests set state='recusado' where clinic=tenant and state='pendente';
  return '{"code":"ok"}';
 end if;
 select x.* into q from rwdent_booking.config x where x.clinic=tenant for share;
 if action='listar' then
  delete from rwdent_booking.requests where id in
   (select x.id from rwdent_booking.requests x where x.clinic=tenant and x.created<now()-interval '7 days' limit 100 for update skip locked);
  return jsonb_build_object('code','ok','owner',owner_ok is true,'enabled',coalesce(q.enabled,false),
   'link',case when owner_ok is true and q.enabled then q.code end,
   'slots',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'date',to_char(x.start_at,'YYYY-MM-DD'),
     'time',to_char(x.start_at,'HH24:MI'),'professional',x.prof) order by x.start_at) from
    (select * from rwdent_booking.slots y where y.clinic=tenant and y.published and y.start_at>t order by y.start_at limit 120)x),'[]'::jsonb),
   'requests',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'name',x.person,'phone',x.phone,'expires',x.expires,
      'date',to_char(x.start_at,'YYYY-MM-DD'),'time',to_char(x.start_at,'HH24:MI'),'professional',x.prof) order by x.start_at) from
    (select j.*,y.start_at,y.prof from rwdent_booking.requests j join rwdent_booking.slots y on y.id=j.slot and y.clinic=j.clinic
     where j.clinic=tenant and y.published and j.state='pendente' and j.expires>now() order by y.start_at limit 120)x),'[]'::jsonb));
 end if;
 if q.clinic is null or (not q.enabled and action in ('publicar','confirmar')) then return '{"code":"unavailable"}'; end if;
 if current_setting('transaction_isolation') not in ('read committed','read uncommitted') then return '{"code":"conflict"}'; end if;
 if action='publicar' then
  if professional is null or day is null or hour is null or extract(second from hour)<>0 or extract(minute from hour)::int%30<>0 or hour>=time '24:00' then return '{"code":"invalid"}'; end if;
  v_start:=day+hour;
  if v_start<t+interval '1 hour' or v_start>=t+interval '61 days' then return '{"code":"invalid"}'; end if;
  perform pg_advisory_xact_lock(hashtextextended('RW_BOOK_PUBLISH:'||tenant,0));
  perform rwdent_booking.lock_slot(tenant,professional);
  if not rwdent_booking.free_slot(tenant,professional,v_start) then return '{"code":"conflict"}'; end if;
  if not exists(select 1 from rwdent_booking.slots where clinic=tenant and prof=professional and start_at=v_start and published)
    and (select count(*) from rwdent_booking.slots where clinic=tenant and published and start_at>t)>=120 then return '{"code":"limit"}'; end if;
  insert into rwdent_booking.slots(clinic,prof,start_at) values(tenant,professional,v_start)
  on conflict(clinic,prof,start_at) do update set published=true;
  return '{"code":"ok"}';
 end if;
 if action='retirar' then
  select x.* into h from rwdent_booking.slots x where x.id=item and x.clinic=tenant;
 elsif action in ('confirmar','recusar') then
  select x.* into r from rwdent_booking.requests x where x.id=item and x.clinic=tenant;
  if not found then return '{"code":"unavailable"}'; end if;
  select x.* into h from rwdent_booking.slots x where x.id=r.slot and x.clinic=tenant;
 else return '{"code":"invalid"}'; end if;
 if h.id is null then return '{"code":"unavailable"}'; end if;
 perform rwdent_booking.lock_slot(tenant,h.prof);
 select x.* into h from rwdent_booking.slots x where x.id=h.id and x.clinic=tenant for update;
 if not found then return '{"code":"unavailable"}'; end if;
 if action='retirar' then
  update rwdent_booking.slots set published=false where id=h.id and clinic=tenant;
  update rwdent_booking.requests set state='recusado' where slot=h.id and clinic=tenant and state='pendente';
  return '{"code":"ok"}';
 end if;
 select x.* into r from rwdent_booking.requests x where x.id=item and x.clinic=tenant for update;
 if not found then return '{"code":"unavailable"}'; end if;
 if action='confirmar' and r.state='confirmado' then return jsonb_build_object('code','ok','appointment',r.appointment::text); end if;
 if action='recusar' and r.state='recusado' then return '{"code":"ok"}'; end if;
 if not h.published or r.state<>'pendente' or r.expires<=now() then return '{"code":"conflict"}'; end if;
 if action='recusar' then
  update rwdent_booking.requests set state='recusado' where id=r.id;
  return '{"code":"ok"}';
 end if;
 if h.start_at<=t or not rwdent_booking.free_slot(tenant,h.prof,h.start_at) then return '{"code":"conflict"}'; end if;
 select f.* into p from public.profissionais f where f.id=h.prof and f.clinica_id=tenant;
 if not found then return '{"code":"conflict"}'; end if;
 typed:=jsonb_populate_record(null::public.agendamentos,jsonb_build_object('data',h.start_at::date,'horario',to_char(h.start_at,'HH24:MI')));
 begin
  if exists(select 1 from pg_attribute where attrelid='public.agendamentos'::regclass and attname='duracao' and not attisdropped) then
   insert into public.agendamentos(clinica_id,paciente_id,prof_id,prof_nome,prof_cor,data,horario,nome,telefone,procedimento,obs,duracao)
   values(tenant,null,h.prof,p.nome,p.cor,typed.data,typed.horario,r.person,r.phone,'Avaliação inicial','<!--AGSTATUS:confirmado:AGSTATUS-->',30) returning id into new_id;
  else
   insert into public.agendamentos(clinica_id,paciente_id,prof_id,prof_nome,prof_cor,data,horario,nome,telefone,procedimento,obs)
   values(tenant,null,h.prof,p.nome,p.cor,typed.data,typed.horario,r.person,r.phone,'Avaliação inicial','<!--AGSTATUS:confirmado:AGSTATUS-->') returning id into new_id;
  end if;
 exception when exclusion_violation or unique_violation or check_violation then return '{"code":"conflict"}';
 end;
 update rwdent_booking.requests set state='confirmado',appointment=new_id where id=r.id;
 update rwdent_booking.slots set published=false where id=h.id;
 return jsonb_build_object('code','ok','appointment',new_id::text);
end $$;

-- Uso privilegiado para retenção, fora da Data API.
create or replace function rwdent_booking.limpar_retencao()
returns void language sql volatile set search_path='' as $$
 delete from rwdent_booking.requests where id in
  (select x.id from rwdent_booking.requests x where x.created<now()-interval '7 days' order by x.created limit 2000 for update skip locked)
$$;
revoke all on all functions in schema rwdent_booking from public,anon,authenticated,service_role;
grant usage on schema rwdent_booking to service_role;
grant execute on function rwdent_booking.customer(text,uuid,text,text,uuid,text,text,text),
 rwdent_booking.staff(uuid,uuid,text,bigint,date,time,uuid) to service_role;
create or replace function public.rwdent_booking_public_v1(p_acao text,p_codigo uuid,p_rede text,p_teto text,p_slot uuid,p_chave text,p_nome text,p_telefone text)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select rwdent_booking.customer(p_acao,p_codigo,p_rede,p_teto,p_slot,p_chave,p_nome,p_telefone)
$$;
create or replace function public.rwdent_booking_staff_v1(p_usuario uuid,p_clinica uuid,p_acao text,p_prof bigint,p_data date,p_hora time,p_id uuid)
returns jsonb language sql volatile security invoker set search_path='' as $$
 select rwdent_booking.staff(p_usuario,p_clinica,p_acao,p_prof,p_data,p_hora,p_id)
$$;
revoke all on function public.rwdent_booking_public_v1(text,uuid,text,text,uuid,text,text,text),
 public.rwdent_booking_staff_v1(uuid,uuid,text,bigint,date,time,uuid) from public,anon,authenticated,service_role;
grant execute on function public.rwdent_booking_public_v1(text,uuid,text,text,uuid,text,text,text),
 public.rwdent_booking_staff_v1(uuid,uuid,text,bigint,date,time,uuid) to service_role;
commit;
