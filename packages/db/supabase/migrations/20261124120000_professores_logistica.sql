-- Bloco A · B1 — Professores: contato, confirmação de participação e logística (passagem e hospedagem) por módulo.
-- Substitui as colunas de logística da aba PROFESSORES da planilha-base (sem cachê: fica para a Gestão Financeira).
--
-- Migração SÓ ADITIVA: 3 tipos novos, 3 tabelas novas, funções, gatilhos e políticas próprias e a versão do esquema.
-- Nenhuma tabela, coluna, política ou dado existente é alterado: a programação acadêmica (atividades, equipe dos
-- módulos, docentes) continua exatamente como está; esta migração só lê `faculty`, `modules`, `module_staff` e
-- `session_faculty` para as permissões.
--
-- Regras (aprovadas em 21–23/11/2026):
-- - Admin vê e edita contatos e logística.
-- - Coordenação ativa CONSULTA (só leitura) contatos e logística dos professores ligados à turma que coordena:
--   participação, situações de passagem e hospedagem, chegada/saída, hotel, check-in/out, responsáveis, observações.
-- - Localizador, número de reserva e links de comprovante ficam numa tabela à parte, SÓ do Admin (decisão de
--   14/12/2026): sem módulo nem turma, então nem o histórico (change_log) desses dados chega à coordenação.
-- - Edição em vários módulos (Admin): plano (prévia) e aplicação atômica com a mesma regra, conferindo a quantidade.
-- - Aluno e visitante: nenhum acesso. Ninguém exclui (situação "cancelado/cancelada"); histórico no change_log.
-- - Situações independentes: participação; passagem; hospedagem. Cada providência tem localizador/número de reserva,
--   link do comprovante, responsável (equipe acadêmica OU operacional), "aguardando quem" e observações.

create type public.participation_status as enum ('a_convidar', 'convidado', 'confirmado', 'recusado', 'cancelado');
create type public.travel_status as enum ('nao_precisa', 'a_providenciar', 'aguardando_confirmacao', 'comprada', 'cancelada');
create type public.lodging_status as enum ('nao_precisa', 'a_reservar', 'aguardando_confirmacao', 'reservada', 'cancelada');

-- ─── Contato dos professores (separado de faculty, que é legível por qualquer pessoa logada) ──────
create table public.faculty_contacts (
  faculty_id uuid primary key references public.faculty (id) on delete cascade,
  email text check (email is null or (length(email) <= 200 and email like '%_@_%')),
  phone text check (phone is null or length(phone) <= 40),
  city text check (city is null or length(city) <= 120),
  notes text check (notes is null or length(notes) <= 1000),
  updated_at timestamptz not null default now()
);

-- ─── Participação e logística por módulo ─────────────────────────────────────────────────────────
create table public.module_faculty_logistics (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules (id) on delete cascade,
  faculty_id uuid not null references public.faculty (id) on delete restrict,
  participation public.participation_status not null default 'a_convidar',
  invited_on date,
  answered_on date,
  -- Passagem
  travel public.travel_status not null default 'a_providenciar',
  travel_arrival timestamp,
  travel_departure timestamp,
  travel_responsible_id uuid references public.faculty (id) on delete set null,
  travel_responsible_ops_id uuid references public.ops_people (id) on delete set null,
  travel_waiting_on text check (travel_waiting_on is null or length(travel_waiting_on) <= 200),
  travel_notes text check (travel_notes is null or length(travel_notes) <= 1000),
  -- Hospedagem
  lodging public.lodging_status not null default 'a_reservar',
  lodging_name text check (lodging_name is null or length(lodging_name) <= 200),
  check_in date,
  check_out date,
  lodging_responsible_id uuid references public.faculty (id) on delete set null,
  lodging_responsible_ops_id uuid references public.ops_people (id) on delete set null,
  lodging_waiting_on text check (lodging_waiting_on is null or length(lodging_waiting_on) <= 200),
  lodging_notes text check (lodging_notes is null or length(lodging_notes) <= 1000),
  notes text check (notes is null or length(notes) <= 1000),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (module_id, faculty_id),
  check (num_nonnulls(travel_responsible_id, travel_responsible_ops_id) <= 1),
  check (num_nonnulls(lodging_responsible_id, lodging_responsible_ops_id) <= 1),
  check (travel_departure is null or travel_arrival is null or travel_departure >= travel_arrival),
  check (check_out is null or check_in is null or check_out >= check_in)
);
create index module_faculty_logistics_faculty_idx on public.module_faculty_logistics (faculty_id);

-- ─── Dados restritos ao Admin: localizador, reserva e comprovantes ───────────────────────────────
-- Mesma chave da linha de logística, sem module_id/cohort_id: o histórico gravado por log_change fica sem turma e,
-- pela política de change_log, só o Admin o lê. A coordenação não alcança estes dados por tabela, relacionamento
-- (embedding), histórico ou função.
create table public.module_faculty_logistics_restricted (
  id uuid primary key references public.module_faculty_logistics (id) on delete cascade,
  travel_locator text check (travel_locator is null or length(travel_locator) <= 100),
  travel_receipt_url text check (travel_receipt_url is null or travel_receipt_url ~* '^https://'),
  lodging_locator text check (lodging_locator is null or length(lodging_locator) <= 100),
  lodging_receipt_url text check (lodging_receipt_url is null or lodging_receipt_url ~* '^https://'),
  updated_by uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
comment on table public.module_faculty_logistics_restricted is
  'Localizador, número de reserva e links de comprovante da logística (só o Admin lê e edita).';

comment on table public.module_faculty_logistics is
  'Participação, passagem e hospedagem de cada professor em cada módulo (Admin edita; coordenação consulta).';

create or replace function public.module_faculty_logistics_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.module_id := old.module_id;
    new.faculty_id := old.faculty_id;
  end if;
  new.updated_by := (select auth.uid());
  return new;
end
$$;

create trigger module_faculty_logistics_guard before insert or update on public.module_faculty_logistics
  for each row execute function public.module_faculty_logistics_guard();
create trigger module_faculty_logistics_updated_at before update on public.module_faculty_logistics
  for each row execute function public.set_updated_at();
create trigger module_faculty_logistics_restricted_updated_at before update on public.module_faculty_logistics_restricted
  for each row execute function public.set_updated_at();
create trigger faculty_contacts_updated_at before update on public.faculty_contacts
  for each row execute function public.set_updated_at();
-- Histórico: logística tem módulo (a coordenação da turma lê); contatos não têm turma (só o Admin lê).
create trigger module_faculty_logistics_log after insert or update or delete on public.module_faculty_logistics
  for each row execute function public.log_change();
create trigger module_faculty_logistics_restricted_log after insert or update or delete on public.module_faculty_logistics_restricted
  for each row execute function public.log_change();
create trigger faculty_contacts_log after insert or update or delete on public.faculty_contacts
  for each row execute function public.log_change();

-- ─── Permissões ──────────────────────────────────────────────────────────────────────────────────
-- Coordenação lê o contato de quem está ligado à turma que coordena (equipe, atividade ou logística de um módulo dela).
create or replace function public.faculty_contact_readable(p_faculty_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1 from public.modules m
    where public.coordinates(m.cohort_id) and (
      exists (select 1 from public.module_staff s where s.module_id = m.id and s.faculty_id = p_faculty_id)
      or exists (select 1 from public.session_faculty sf where sf.module_id = m.id and sf.faculty_id = p_faculty_id)
      or exists (select 1 from public.module_faculty_logistics l where l.module_id = m.id and l.faculty_id = p_faculty_id)
    )
  )
$$;

create or replace function public.module_logistics_readable(p_module_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (select 1 from public.modules m where m.id = p_module_id and public.coordinates(m.cohort_id))
$$;

revoke all on public.faculty_contacts, public.module_faculty_logistics, public.module_faculty_logistics_restricted
  from public, anon, authenticated;
grant select, insert, update on public.faculty_contacts, public.module_faculty_logistics,
  public.module_faculty_logistics_restricted to authenticated;
revoke all on function public.faculty_contact_readable(uuid), public.module_logistics_readable(uuid),
  public.module_faculty_logistics_guard() from public, anon, authenticated;
grant execute on function public.faculty_contact_readable(uuid), public.module_logistics_readable(uuid) to authenticated;

alter table public.faculty_contacts enable row level security;
alter table public.module_faculty_logistics enable row level security;
alter table public.module_faculty_logistics_restricted enable row level security;

create policy faculty_contacts_select on public.faculty_contacts for select to authenticated
  using (public.faculty_contact_readable(faculty_id));
create policy faculty_contacts_insert on public.faculty_contacts for insert to authenticated with check (public.is_admin());
create policy faculty_contacts_update on public.faculty_contacts for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy module_faculty_logistics_select on public.module_faculty_logistics for select to authenticated
  using (public.module_logistics_readable(module_id));
create policy module_faculty_logistics_insert on public.module_faculty_logistics for insert to authenticated
  with check (public.is_admin());
create policy module_faculty_logistics_update on public.module_faculty_logistics for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy module_faculty_logistics_restricted_select on public.module_faculty_logistics_restricted
  for select to authenticated using (public.is_admin());
create policy module_faculty_logistics_restricted_insert on public.module_faculty_logistics_restricted
  for insert to authenticated with check (public.is_admin());
create policy module_faculty_logistics_restricted_update on public.module_faculty_logistics_restricted
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- ─── Gravação de uma linha (dados gerais + restritos numa só transação) ──────────────────────────
-- SECURITY INVOKER: valem as políticas acima (só o Admin grava). p_row traz as colunas de module_faculty_logistics;
-- p_restricted, as quatro colunas restritas. Uma linha restrita só é criada quando há algo a guardar.
create or replace function public.save_module_logistics(p_row jsonb, p_restricted jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.module_faculty_logistics := jsonb_populate_record(null::public.module_faculty_logistics, p_row);
  x public.module_faculty_logistics_restricted := jsonb_populate_record(null::public.module_faculty_logistics_restricted, p_restricted);
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Só o Admin edita professores e logística.' using errcode = '42501';
  end if;
  insert into public.module_faculty_logistics as l (
    module_id, faculty_id, participation, invited_on, answered_on,
    travel, travel_arrival, travel_departure, travel_responsible_id, travel_responsible_ops_id, travel_waiting_on, travel_notes,
    lodging, lodging_name, check_in, check_out, lodging_responsible_id, lodging_responsible_ops_id, lodging_waiting_on,
    lodging_notes, notes)
  values (
    r.module_id, r.faculty_id, coalesce(r.participation, 'a_convidar'), r.invited_on, r.answered_on,
    coalesce(r.travel, 'a_providenciar'), r.travel_arrival, r.travel_departure, r.travel_responsible_id,
    r.travel_responsible_ops_id, r.travel_waiting_on, r.travel_notes,
    coalesce(r.lodging, 'a_reservar'), r.lodging_name, r.check_in, r.check_out, r.lodging_responsible_id,
    r.lodging_responsible_ops_id, r.lodging_waiting_on, r.lodging_notes, r.notes)
  on conflict (module_id, faculty_id) do update set
    participation = excluded.participation, invited_on = excluded.invited_on, answered_on = excluded.answered_on,
    travel = excluded.travel, travel_arrival = excluded.travel_arrival, travel_departure = excluded.travel_departure,
    travel_responsible_id = excluded.travel_responsible_id, travel_responsible_ops_id = excluded.travel_responsible_ops_id,
    travel_waiting_on = excluded.travel_waiting_on, travel_notes = excluded.travel_notes,
    lodging = excluded.lodging, lodging_name = excluded.lodging_name, check_in = excluded.check_in,
    check_out = excluded.check_out, lodging_responsible_id = excluded.lodging_responsible_id,
    lodging_responsible_ops_id = excluded.lodging_responsible_ops_id, lodging_waiting_on = excluded.lodging_waiting_on,
    lodging_notes = excluded.lodging_notes, notes = excluded.notes
  returning l.id into v_id;

  if num_nonnulls(x.travel_locator, x.travel_receipt_url, x.lodging_locator, x.lodging_receipt_url) > 0
     or exists (select 1 from public.module_faculty_logistics_restricted where id = v_id) then
    insert into public.module_faculty_logistics_restricted as t (id, travel_locator, travel_receipt_url, lodging_locator, lodging_receipt_url)
    values (v_id, x.travel_locator, x.travel_receipt_url, x.lodging_locator, x.lodging_receipt_url)
    on conflict (id) do update set
      travel_locator = excluded.travel_locator, travel_receipt_url = excluded.travel_receipt_url,
      lodging_locator = excluded.lodging_locator, lodging_receipt_url = excluded.lodging_receipt_url,
      updated_by = (select auth.uid());
  end if;
  return v_id;
end
$$;

-- ─── Edição em vários módulos (Admin) ────────────────────────────────────────────────────────────
-- Plano: para um professor e uma lista de módulos, o que aconteceria com cada situação escolhida (null = "não
-- alterar"). Sem registro → "criar" (o que não foi escolhido fica no padrão pendente: a convidar / a providenciar /
-- a reservar; nada é confirmado nem dispensado sozinho). Com registro → "preservar", salvo se p_overwrite; aí
-- "atualizar" ou "sem_mudanca". A prévia e a aplicação usam esta mesma função.
create or replace function public.logistics_bulk_plan(
  p_faculty_id uuid,
  p_module_ids uuid[],
  p_participation public.participation_status,
  p_travel public.travel_status,
  p_lodging public.lodging_status,
  p_overwrite boolean default false
)
returns table (
  module_id uuid,
  action text,
  cur_participation public.participation_status,
  cur_travel public.travel_status,
  cur_lodging public.lodging_status,
  new_participation public.participation_status,
  new_travel public.travel_status,
  new_lodging public.lodging_status
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Só o Admin edita professores e logística.' using errcode = '42501';
  end if;
  if num_nonnulls(p_participation, p_travel, p_lodging) = 0 then
    raise exception 'Escolha ao menos uma situação para alterar.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.faculty f where f.id = p_faculty_id) then
    raise exception 'Professor não encontrado.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_module_ids) u(id) where not exists (select 1 from public.modules m where m.id = u.id)) then
    raise exception 'Módulo não encontrado.' using errcode = '22023';
  end if;
  return query
  select m.id,
    case
      when l.id is null then 'criar'
      when not coalesce(p_overwrite, false) then 'preservar'
      when (coalesce(p_participation, l.participation), coalesce(p_travel, l.travel), coalesce(p_lodging, l.lodging))
           is not distinct from (l.participation, l.travel, l.lodging) then 'sem_mudanca'
      else 'atualizar'
    end,
    l.participation, l.travel, l.lodging,
    case when l.id is null then coalesce(p_participation, 'a_convidar')
         when coalesce(p_overwrite, false) then coalesce(p_participation, l.participation) else l.participation end,
    case when l.id is null then coalesce(p_travel, 'a_providenciar')
         when coalesce(p_overwrite, false) then coalesce(p_travel, l.travel) else l.travel end,
    case when l.id is null then coalesce(p_lodging, 'a_reservar')
         when coalesce(p_overwrite, false) then coalesce(p_lodging, l.lodging) else l.lodging end
  from (select distinct u.id from unnest(p_module_ids) u(id)) d
  join public.modules m on m.id = d.id
  left join public.module_faculty_logistics l on l.module_id = m.id and l.faculty_id = p_faculty_id
  order by m.position;
end
$$;

-- Aplicação: refaz o plano dentro da transação e só grava se o número de linhas a criar/atualizar for exatamente o
-- confirmado na prévia (p_expected). Qualquer erro desfaz tudo. Cada linha passa pelos gatilhos (histórico com autor).
create or replace function public.logistics_bulk_apply(
  p_faculty_id uuid,
  p_module_ids uuid[],
  p_participation public.participation_status,
  p_travel public.travel_status,
  p_lodging public.lodging_status,
  p_overwrite boolean,
  p_expected integer
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  p record;
  v_count integer := 0;
begin
  if (select count(*) from public.logistics_bulk_plan(p_faculty_id, p_module_ids, p_participation, p_travel, p_lodging, p_overwrite) x
      where x.action in ('criar', 'atualizar')) is distinct from p_expected then
    raise exception 'A situação mudou desde a prévia. Gere a prévia de novo antes de confirmar.' using errcode = '40001';
  end if;
  for p in
    select * from public.logistics_bulk_plan(p_faculty_id, p_module_ids, p_participation, p_travel, p_lodging, p_overwrite) x
    where x.action in ('criar', 'atualizar')
  loop
    if p.action = 'criar' then
      insert into public.module_faculty_logistics (module_id, faculty_id, participation, travel, lodging)
      values (p.module_id, p_faculty_id, p.new_participation, p.new_travel, p.new_lodging);
    else
      update public.module_faculty_logistics l
         set participation = p.new_participation, travel = p.new_travel, lodging = p.new_lodging
       where l.module_id = p.module_id and l.faculty_id = p_faculty_id;
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$$;

revoke all on function public.save_module_logistics(jsonb, jsonb),
  public.logistics_bulk_plan(uuid, uuid[], public.participation_status, public.travel_status, public.lodging_status, boolean),
  public.logistics_bulk_apply(uuid, uuid[], public.participation_status, public.travel_status, public.lodging_status, boolean, integer)
  from public, anon, authenticated;
grant execute on function public.save_module_logistics(jsonb, jsonb),
  public.logistics_bulk_plan(uuid, uuid[], public.participation_status, public.travel_status, public.lodging_status, boolean),
  public.logistics_bulk_apply(uuid, uuid[], public.participation_status, public.travel_status, public.lodging_status, boolean, integer)
  to authenticated;

update public.schema_info set version = '20261124120000_professores_logistica', updated_at = now();
