create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  apellido text not null,
  dni text,
  domicilio_real text,
  fecha_ingreso date,
  estado text not null default 'ACTIVO'
    check (estado in ('ACTIVO', 'INACTIVO', 'LICENCIA')),
  rol text not null default 'EMPLEADO'
    check (rol in ('EMPLEADO', 'ADMIN')),
  preferencias jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.locaciones (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  activa boolean not null default true,
  configuracion jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.puntos_chequeo (
  id uuid primary key default gen_random_uuid(),
  locacion_id uuid not null references public.locaciones(id) on delete restrict,
  nombre text not null,
  activo boolean not null default true,
  qr_vigencia_segundos integer not null default 45
    check (qr_vigencia_segundos between 15 and 300),
  configuracion jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.jornadas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  regimen text not null check (regimen in ('DIARIA', 'SEMANAL', 'MENSUAL')),
  horario_ingreso time,
  horario_salida time,
  tolerancia_llegada_minutos integer not null default 0
    check (tolerancia_llegada_minutos between 0 and 240),
  dias_laborables smallint[] not null default array[1,2,3,4,5],
  horas_semanales numeric(5,2),
  horas_mensuales numeric(6,2),
  configuracion jsonb not null default '{}'::jsonb,
  activo boolean not null default true
);

create table public.empleados (
  id uuid primary key references public.profiles(id) on delete cascade,
  jornada_id uuid references public.jornadas(id),
  politica_remota text not null default 'SOLO_PRESENCIAL'
    check (politica_remota in ('SOLO_PRESENCIAL', 'HIBRIDO', 'REMOTO_PERMANENTE')),
  permite_extras_remotas boolean not null default false,
  dias_home_office jsonb not null default '[]'::jsonb,
  regla_puntos jsonb not null default
    '{"locaciones": [], "puntos": [], "modo": "RESTRINGIDO"}'::jsonb,
  vacaciones jsonb not null default
    '{"dias_vigentes":0,"dias_gozados":0,"dias_por_vencer":0}'::jsonb,
  configuracion jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.passkey_credenciales (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados(id) on delete cascade,
  tipo_dispositivo text not null
    check (tipo_dispositivo in ('MOVIL_PERSONAL', 'NOTEBOOK_TRABAJO')),
  credencial_id text not null unique,
  public_key text not null,
  counter bigint not null default 0,
  transports jsonb not null default '[]'::jsonb,
  activa boolean not null default true,
  revocada_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.web_authn_challenges (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados(id) on delete cascade,
  challenge text not null,
  purpose text not null check (purpose in ('REGISTRO', 'FICHAJE')),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.emisiones_punto (
  id uuid primary key default gen_random_uuid(),
  punto_id uuid not null references public.puntos_chequeo(id) on delete restrict,
  nonce_hash text not null,
  codigo_hash text not null,
  signature_hash text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_by uuid references public.empleados(id),
  created_at timestamptz not null default now(),
  unique (nonce_hash)
);

create index emisiones_punto_expires_idx
  on public.emisiones_punto(punto_id, expires_at)
  where consumed_at is null;

create table public.fichajes (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados(id),
  movimiento text not null check (movimiento in ('INGRESO', 'EGRESO')),
  modalidad text not null
    check (modalidad in ('PRESENCIAL', 'REMOTO')),
  locacion_id uuid references public.locaciones(id),
  punto_id uuid references public.puntos_chequeo(id),
  fecha_hora_servidor timestamptz not null,
  fecha_local text not null,
  es_extra_remota boolean not null default false,
  estado_extra text
    check (estado_extra in ('PENDIENTE', 'APROBADA', 'RECHAZADA')),
  emission_id uuid references public.emisiones_punto(id),
  passkey_credential_id uuid references public.passkey_credenciales(id),
  idempotency_key text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (empleado_id, idempotency_key)
);

create or replace function public.definir_fecha_local_fichaje()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.fecha_local := to_char(
    new.fecha_hora_servidor at time zone 'America/Argentina/Buenos_Aires',
    'YYYY-MM-DD'
  );
  return new;
end;
$$;

create trigger fichajes_definir_fecha_local
  before insert or update of fecha_hora_servidor on public.fichajes
  for each row execute function public.definir_fecha_local_fichaje();

create index fichajes_empleado_fecha_idx
  on public.fichajes(empleado_id, fecha_hora_servidor);

create table public.novedades (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados(id) on delete cascade,
  tipo text not null
    check (tipo in ('ENFERMEDAD_PARTICULAR', 'ENFERMEDAD_ART', 'LICENCIA')),
  fecha_desde date not null,
  fecha_hasta date,
  horas_cubiertas_por_dia numeric(5,2),
  certificado_bucket text,
  certificado_path text,
  observaciones text,
  aprobada boolean not null default false,
  configuracion jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.correcciones_fichaje (
  id uuid primary key default gen_random_uuid(),
  fichaje_id uuid not null references public.fichajes(id),
  editado_por uuid not null references public.empleados(id),
  motivo text not null,
  valor_anterior jsonb not null,
  valor_nuevo jsonb not null,
  fecha_edicion timestamptz not null default now()
);

create table public.cierres_mensuales (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados(id),
  periodo text not null check (periodo ~ '^\d{4}-\d{2}$'),
  estado text not null default 'ABIERTO'
    check (estado in ('ABIERTO', 'CERRADO', 'REABIERTO')),
  resultado jsonb not null default '{}'::jsonb,
  cerrado_por uuid references public.empleados(id),
  cerrado_at timestamptz,
  created_at timestamptz not null default now(),
  unique (empleado_id, periodo)
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.empleados(id),
  accion text not null,
  entidad text not null,
  entidad_id text,
  valor_anterior jsonb,
  valor_nuevo jsonb,
  created_at timestamptz not null default now()
);

insert into storage.buckets (id, name, public)
values ('certificados-medicos', 'certificados-medicos', false)
on conflict (id) do update set public = false;

create or replace function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and rol = 'ADMIN'
  );
$$;

alter table public.profiles enable row level security;
alter table public.locaciones enable row level security;
alter table public.puntos_chequeo enable row level security;
alter table public.jornadas enable row level security;
alter table public.empleados enable row level security;
alter table public.passkey_credenciales enable row level security;
alter table public.web_authn_challenges enable row level security;
alter table public.emisiones_punto enable row level security;
alter table public.fichajes enable row level security;
alter table public.novedades enable row level security;
alter table public.correcciones_fichaje enable row level security;
alter table public.cierres_mensuales enable row level security;
alter table public.audit_log enable row level security;

create policy profiles_self_select on public.profiles
  for select using (id = auth.uid());
create policy profiles_admin_all on public.profiles
  for all using (es_admin()) with check (es_admin());

create policy locaciones_admin_select on public.locaciones
  for select using (es_admin() or activa);
create policy locaciones_admin_write on public.locaciones
  for all using (es_admin()) with check (es_admin());

create policy puntos_admin_select on public.puntos_chequeo
  for select using (es_admin() or activo);
create policy puntos_admin_write on public.puntos_chequeo
  for all using (es_admin()) with check (es_admin());

create policy jornadas_admin on public.jornadas
  for all using (es_admin()) with check (es_admin());

create policy empleados_self_admin on public.empleados
  for select using (id = auth.uid() or es_admin());
create policy empleados_admin_write on public.empleados
  for all using (es_admin()) with check (es_admin());

create policy passkey_self_admin on public.passkey_credenciales
  for all using (empleado_id = auth.uid() or es_admin())
  with check (empleado_id = auth.uid() or es_admin());

create policy challenges_self on public.web_authn_challenges
  for all using (empleado_id = auth.uid() or es_admin())
  with check (empleado_id = auth.uid() or es_admin());

create policy emisiones_admin_or_punto on public.emisiones_punto
  for select using (es_admin());
create policy emisiones_insert_admin on public.emisiones_punto
  for insert with check (es_admin());
create policy emisiones_update_admin on public.emisiones_punto
  for update using (es_admin()) with check (es_admin());

create policy fichajes_self_admin on public.fichajes
  for select using (empleado_id = auth.uid() or es_admin());
create policy fichajes_insert_self_admin on public.fichajes
  for insert with check (empleado_id = auth.uid() or es_admin());

create policy novedades_self_admin on public.novedades
  for select using (empleado_id = auth.uid() or es_admin());
create policy novedades_admin_write on public.novedades
  for all using (es_admin()) with check (es_admin());

create policy correcciones_admin on public.correcciones_fichaje
  for all using (es_admin()) with check (es_admin());

create policy cierres_self_admin on public.cierres_mensuales
  for select using (empleado_id = auth.uid() or es_admin());
create policy cierres_admin_write on public.cierres_mensuales
  for all using (es_admin()) with check (es_admin());

create policy audit_admin on public.audit_log
  for select using (es_admin());

create policy certificados_privados_lectura on storage.objects
  for select using (
    bucket_id = 'certificados-medicos'
    and (es_admin() or name like ('certificados/' || auth.uid()::text || '/%'))
  );

create policy certificados_privados_escritura on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'certificados-medicos'
    and (es_admin() or name like ('certificados/' || auth.uid()::text || '/%'))
  );

create policy certificados_privados_admin_delete on storage.objects
  for delete using (bucket_id = 'certificados-medicos' and es_admin());

create or replace function public.consumir_emision_punto(
  p_emission_id uuid,
  p_nonce_hash text,
  p_codigo_hash text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_punto uuid;
begin
  select punto_id into v_punto
  from public.emisiones_punto
  where id = p_emission_id
    and nonce_hash = p_nonce_hash
    and codigo_hash = p_codigo_hash
    and consumed_at is null
    and expires_at > now()
  for update;

  if v_punto is null then
    raise exception 'Emisión inválida, vencida o ya utilizada';
  end if;

  update public.emisiones_punto
  set consumed_at = now()
  where id = p_emission_id;

  return v_punto;
end;
$$;

revoke all on function public.consumir_emision_punto(uuid, text, text) from public;
grant execute on function public.consumir_emision_punto(uuid, text, text) to authenticated;
