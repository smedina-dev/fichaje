create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  apellido text not null,
  dni text,
  domicilio_real text,
  telefono text,
  estado_civil text
    check (
      estado_civil is null
      or estado_civil in (
        'SOLTERO',
        'CASADO',
        'DIVORCIADO',
        'SEPARADO',
        'VIUDO',
        'UNION_CONVIVENCIAL',
        'OTRO'
      )
    ),
  fecha_ingreso date,
  estado text not null default 'ACTIVO'
    check (estado in ('ACTIVO', 'INACTIVO', 'LICENCIA')),
  rol text not null default 'EMPLEADO'
    check (rol in ('EMPLEADO', 'ADMIN')),
  preferencias jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (rol <> 'EMPLEADO' or nullif(btrim(dni), '') is not null)
);

create unique index profiles_empleado_dni_unico_idx
  on public.profiles (lower(btrim(dni)))
  where rol = 'EMPLEADO' and nullif(btrim(dni), '') is not null;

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
  kiosco_empleado_id uuid references public.profiles(id) on delete set null,
  nombre text not null,
  activo boolean not null default true,
  qr_vigencia_segundos integer not null default 60
    check (qr_vigencia_segundos between 15 and 300),
  configuracion jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create unique index puntos_chequeo_kiosco_empleado_unico_idx
  on public.puntos_chequeo(kiosco_empleado_id)
  where kiosco_empleado_id is not null;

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

create table public.hijos_empleado (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados(id) on delete cascade,
  nombre text not null,
  fecha_nacimiento date not null,
  created_at timestamptz not null default now()
);

create index hijos_empleado_empleado_fecha_idx
  on public.hijos_empleado(empleado_id, fecha_nacimiento);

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
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (nonce_hash)
);

create index emisiones_punto_expires_idx
  on public.emisiones_punto(punto_id, expires_at)
  where consumed_at is null;

create table public.kioscos_punto (
  punto_id uuid primary key references public.puntos_chequeo(id) on delete cascade,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  registrado_por uuid not null references public.profiles(id),
  registrado_at timestamptz not null default now()
);

create table public.kiosco_codigos_vinculacion (
  punto_id uuid primary key references public.puntos_chequeo(id) on delete cascade,
  codigo_hash text not null unique check (codigo_hash ~ '^[0-9a-f]{64}$'),
  creado_por uuid not null references public.profiles(id),
  expira_at timestamptz not null,
  consumido_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.limites_emision_punto (
  punto_id uuid primary key references public.puntos_chequeo(id) on delete cascade,
  ultima_emision_at timestamptz not null,
  ultima_emision_id uuid references public.emisiones_punto(id) on delete set null
);

alter table public.kiosco_codigos_vinculacion enable row level security;
revoke all on table public.kiosco_codigos_vinculacion from public, anon, authenticated;
grant all on table public.kiosco_codigos_vinculacion to service_role;

create or replace function public.vincular_kiosco_con_codigo(
  p_punto_id uuid,
  p_codigo_hash text,
  p_token_hash text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_creado_por uuid;
  v_punto_activo boolean;
  v_locacion_activa boolean;
begin
  if p_punto_id is null
    or p_codigo_hash is null
    or p_codigo_hash !~ '^[0-9a-f]{64}$'
    or p_token_hash is null
    or p_token_hash !~ '^[0-9a-f]{64}$' then
    return 'CODIGO_INVALIDO';
  end if;

  select creado_por
  into v_creado_por
  from public.kiosco_codigos_vinculacion
  where punto_id = p_punto_id
    and codigo_hash = p_codigo_hash
    and consumido_at is null
    and expira_at > now()
  for update;

  if not found or v_creado_por is null then
    return 'CODIGO_INVALIDO';
  end if;

  if not exists (
    select 1
    from public.profiles
    where id = v_creado_por and rol = 'ADMIN' and estado = 'ACTIVO'
  ) then
    return 'CODIGO_INVALIDO';
  end if;

  select p.activo, l.activa
  into v_punto_activo, v_locacion_activa
  from public.puntos_chequeo p
  join public.locaciones l on l.id = p.locacion_id
  where p.id = p_punto_id;

  if not found or v_punto_activo is not true or v_locacion_activa is not true then
    return 'PUNTO_INACTIVO';
  end if;

  if exists (
    select 1 from public.kioscos_punto where punto_id = p_punto_id
  ) then
    return 'KIOSCO_YA_VINCULADO';
  end if;

  begin
    insert into public.kioscos_punto (punto_id, token_hash, registrado_por)
    values (p_punto_id, p_token_hash, v_creado_por);
  exception
    when unique_violation then
      return 'KIOSCO_YA_VINCULADO';
  end;

  update public.kiosco_codigos_vinculacion
  set consumido_at = now()
  where punto_id = p_punto_id;

  return 'OK';
end;
$$;

revoke all on function public.vincular_kiosco_con_codigo(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.vincular_kiosco_con_codigo(uuid, text, text)
  to service_role;

create or replace function public.emitir_emision_punto_publica(
  p_punto_id uuid,
  p_nonce_hash text,
  p_codigo_hash text,
  p_signature_hash text,
  p_expires_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_ttl integer;
  v_ahora timestamptz;
  v_ultima_emision timestamptz;
  v_ultima_emision_id uuid;
  v_reintento integer;
  v_emision_id uuid;
begin
  if p_punto_id is null
    or p_nonce_hash is null
    or p_nonce_hash !~ '^[0-9a-f]{64}$'
    or p_codigo_hash is null
    or p_codigo_hash !~ '^[0-9a-f]{64}$'
    or p_signature_hash is null
    or p_signature_hash !~ '^[0-9a-f]{64}$'
    or p_expires_at is null then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Emisión inválida.');
  end if;

  select qr_vigencia_segundos
  into v_ttl
  from public.puntos_chequeo
  where id = p_punto_id
    and activo
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'status', 404, 'error', 'Punto no encontrado o inactivo.');
  end if;

  v_ahora := clock_timestamp();
  if p_expires_at <= v_ahora
    or p_expires_at > v_ahora + make_interval(secs => v_ttl + 2) then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'La vigencia de la emisión no es válida.');
  end if;

  select ultima_emision_at, ultima_emision_id
  into v_ultima_emision, v_ultima_emision_id
  from public.limites_emision_punto
  where punto_id = p_punto_id
  for update;

  if found
    and v_ultima_emision > v_ahora - interval '10 seconds'
    and (
      v_ultima_emision_id is null
      or not exists (
        select 1
        from public.emisiones_punto
        where id = v_ultima_emision_id
          and punto_id = p_punto_id
          and consumed_at is not null
      )
    ) then
    v_reintento := greatest(
      1,
      ceil(extract(epoch from (v_ultima_emision + interval '10 seconds' - v_ahora)))::integer
    );
    return jsonb_build_object(
      'ok', false,
      'status', 429,
      'error', 'El QR se acaba de actualizar. Espera un momento.',
      'retry_after_seconds', v_reintento
    );
  end if;

  update public.emisiones_punto
  set consumed_at = v_ahora
  where punto_id = p_punto_id
    and consumed_at is null
    and expires_at > v_ahora;

  insert into public.emisiones_punto (
    punto_id,
    nonce_hash,
    codigo_hash,
    signature_hash,
    expires_at
  )
  values (
    p_punto_id,
    p_nonce_hash,
    p_codigo_hash,
    p_signature_hash,
    p_expires_at
  )
  returning id into v_emision_id;

  insert into public.limites_emision_punto (
    punto_id,
    ultima_emision_at,
    ultima_emision_id
  )
  values (p_punto_id, v_ahora, v_emision_id)
  on conflict (punto_id)
  do update set
    ultima_emision_at = excluded.ultima_emision_at,
    ultima_emision_id = excluded.ultima_emision_id;

  return jsonb_build_object(
    'ok', true,
    'emission_id', v_emision_id,
    'expires_at', p_expires_at
  );
end;
$$;

revoke all on function public.emitir_emision_punto_publica(uuid, text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.emitir_emision_punto_publica(uuid, text, text, text, timestamptz)
  to service_role;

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

create or replace function public.validar_punto_asignado_fichaje()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_regla jsonb;
  v_locacion_punto uuid;
begin
  if new.modalidad <> 'PRESENCIAL' then
    return new;
  end if;

  select pc.locacion_id
  into v_locacion_punto
  from public.puntos_chequeo pc
  join public.locaciones l on l.id = pc.locacion_id and l.activa
  where pc.id = new.punto_id and pc.activo;

  select regla_puntos
  into v_regla
  from public.empleados
  where id = new.empleado_id;

  if not found
    or new.punto_id is null
    or new.locacion_id is null
    or v_locacion_punto is distinct from new.locacion_id then
    raise exception 'El empleado no tiene asignado este punto de fichaje.'
      using errcode = '42501';
  end if;
  if jsonb_typeof(v_regla -> 'puntos') is distinct from 'array' then
    raise exception 'El empleado no tiene asignado este punto de fichaje.'
      using errcode = '42501';
  end if;
  if jsonb_array_length(v_regla -> 'puntos') = 0
    or not ((v_regla -> 'puntos') ? new.punto_id::text) then
    raise exception 'El empleado no tiene asignado este punto de fichaje.'
      using errcode = '42501';
  end if;
  if jsonb_typeof(v_regla -> 'locaciones') is distinct from 'array' then
    raise exception 'El empleado no tiene asignado este punto de fichaje.'
      using errcode = '42501';
  end if;
  if not ((v_regla -> 'locaciones') ? new.locacion_id::text) then
    raise exception 'El empleado no tiene asignado este punto de fichaje.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger fichajes_validar_punto_asignado
  before insert on public.fichajes
  for each row execute function public.validar_punto_asignado_fichaje();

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

create table public.fichaje_intentos_codigo (
  usuario_id uuid not null references auth.users(id) on delete cascade,
  ventana timestamptz not null,
  intentos integer not null default 0 check (intentos >= 0),
  primary key (usuario_id, ventana)
);
create index fichaje_intentos_codigo_ventana_idx
  on public.fichaje_intentos_codigo(ventana);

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

create or replace function public.admin_actualizar_empleado(
  p_empleado_id uuid,
  p_perfil jsonb,
  p_empleado jsonb,
  p_jornada jsonb,
  p_hijos jsonb,
  p_regla_puntos jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, pg_temp
as $$
declare
  v_jornada_id uuid;
  v_dias smallint[];
  v_dia_count integer;
  v_dia_unico_count integer;
  v_hora_ingreso time;
  v_hora_salida time;
  v_horas_semanales numeric(5,2);
  v_horarios jsonb;
  v_puntos_count integer;
  v_puntos_unicos integer;
  v_puntos_activos integer;
  v_locaciones_count integer;
  v_locaciones_unicas integer;
  v_locaciones_requeridas integer;
begin
  if auth.uid() is null or not public.es_admin() then
    raise exception 'Se requiere rol administrador.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_perfil) is distinct from 'object'
    or jsonb_typeof(p_empleado) is distinct from 'object'
    or jsonb_typeof(p_jornada) is distinct from 'object'
    or jsonb_typeof(p_hijos) is distinct from 'array'
    or jsonb_typeof(p_regla_puntos) is distinct from 'object'
    or jsonb_typeof(p_regla_puntos -> 'puntos') is distinct from 'array'
    or jsonb_typeof(p_regla_puntos -> 'locaciones') is distinct from 'array'
    or p_regla_puntos ->> 'modo' is distinct from 'RESTRINGIDO' then
    raise exception 'Datos de empleado inválidos.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements_text(p_regla_puntos -> 'puntos') as items(id)
    where id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  ) or exists (
    select 1
    from jsonb_array_elements_text(p_regla_puntos -> 'locaciones') as items(id)
    where id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  ) then
    raise exception 'Los puntos o locaciones asignados no son válidos.' using errcode = '22023';
  end if;

  select count(*), count(distinct id)
  into v_puntos_count, v_puntos_unicos
  from jsonb_array_elements_text(p_regla_puntos -> 'puntos') as items(id);
  select count(*), count(distinct id)
  into v_locaciones_count, v_locaciones_unicas
  from jsonb_array_elements_text(p_regla_puntos -> 'locaciones') as items(id);
  if v_puntos_count = 0
    or v_puntos_count <> v_puntos_unicos
    or v_locaciones_count = 0
    or v_locaciones_count <> v_locaciones_unicas then
    raise exception 'Asigna puntos y locaciones únicos.' using errcode = '22023';
  end if;

  select count(*), count(distinct pc.locacion_id)
  into v_puntos_activos, v_locaciones_requeridas
  from jsonb_array_elements_text(p_regla_puntos -> 'puntos') as items(id)
  join public.puntos_chequeo pc on pc.id = items.id::uuid and pc.activo
  join public.locaciones l on l.id = pc.locacion_id and l.activa
  where (p_regla_puntos -> 'locaciones') ? pc.locacion_id::text;
  if v_puntos_activos <> v_puntos_count
    or v_locaciones_requeridas <> v_locaciones_count then
    raise exception 'Todos los puntos deben estar activos y pertenecer a las locaciones asignadas.'
      using errcode = '22023';
  end if;

  v_horarios := p_jornada -> 'horarios_semanales';
  if jsonb_typeof(v_horarios) is distinct from 'array'
    or jsonb_array_length(v_horarios) = 0
    or jsonb_array_length(p_hijos) > 50 then
    raise exception 'La jornada o los datos familiares no son válidos.' using errcode = '22023';
  end if;

  select
    count(*),
    count(distinct (horario ->> 'dia_semana')::integer),
    array_agg((horario ->> 'dia_semana')::smallint order by (horario ->> 'dia_semana')::integer)
  into v_dia_count, v_dia_unico_count, v_dias
  from jsonb_array_elements(v_horarios) as items(horario);

  if v_dia_count <> v_dia_unico_count
    or exists (
      select 1
      from jsonb_array_elements(v_horarios) as items(horario)
      where (horario ->> 'dia_semana')::integer not between 1 and 7
        or (horario ->> 'hora_salida')::time <= (horario ->> 'hora_ingreso')::time
        or (horario ->> 'descanso_minutos')::integer < 0
        or (horario ->> 'descanso_minutos')::integer >= extract(
          epoch from (
            (horario ->> 'hora_salida')::time -
            (horario ->> 'hora_ingreso')::time
          )
        ) / 60
    ) then
    raise exception 'La jornada contiene días u horarios inválidos.' using errcode = '22023';
  end if;

  select
    (horario ->> 'hora_ingreso')::time,
    (horario ->> 'hora_salida')::time
  into v_hora_ingreso, v_hora_salida
  from jsonb_array_elements(v_horarios) as items(horario)
  order by (horario ->> 'dia_semana')::integer
  limit 1;

  select round(
    sum(
      extract(
        epoch from (
          (horario ->> 'hora_salida')::time -
          (horario ->> 'hora_ingreso')::time
        )
      ) / 60 - (horario ->> 'descanso_minutos')::integer
    ) / 60,
    2
  )
  into v_horas_semanales
  from jsonb_array_elements(v_horarios) as items(horario);

  select jornada_id
  into v_jornada_id
  from public.empleados
  where id = p_empleado_id
  for update;
  if not found or v_jornada_id is null then
    raise exception 'No se encontró la jornada del empleado.' using errcode = 'P0002';
  end if;

  update public.profiles
  set nombre = p_perfil ->> 'nombre',
      apellido = p_perfil ->> 'apellido',
      dni = nullif(p_perfil ->> 'dni', ''),
      domicilio_real = nullif(p_perfil ->> 'domicilio_real', ''),
      telefono = nullif(p_perfil ->> 'telefono', ''),
      estado_civil = nullif(p_perfil ->> 'estado_civil', ''),
      fecha_ingreso = (p_perfil ->> 'fecha_ingreso')::date,
      estado = p_perfil ->> 'estado',
      updated_at = now()
  where id = p_empleado_id;
  if not found then
    raise exception 'No se encontró el perfil del empleado.' using errcode = 'P0002';
  end if;

  update public.empleados
  set politica_remota = p_empleado ->> 'politica_remota',
      permite_extras_remotas = (p_empleado ->> 'permite_extras_remotas')::boolean,
      vacaciones = p_empleado -> 'vacaciones',
      regla_puntos = p_regla_puntos,
      updated_at = now()
  where id = p_empleado_id;

  update public.jornadas
  set horario_ingreso = v_hora_ingreso,
      horario_salida = v_hora_salida,
      tolerancia_llegada_minutos =
        (p_jornada ->> 'tolerancia_llegada_minutos')::integer,
      dias_laborables = v_dias,
      horas_semanales = v_horas_semanales,
      configuracion = coalesce(configuracion, '{}'::jsonb)
        || jsonb_build_object('horarios_semanales', v_horarios)
  where id = v_jornada_id;

  delete from public.hijos_empleado
  where empleado_id = p_empleado_id;

  insert into public.hijos_empleado (empleado_id, nombre, fecha_nacimiento)
  select p_empleado_id, hijo ->> 'nombre', (hijo ->> 'fecha_nacimiento')::date
  from jsonb_array_elements(p_hijos) as items(hijo);
end;
$$;

revoke all on function public.admin_actualizar_empleado(uuid, jsonb, jsonb, jsonb, jsonb, jsonb)
  from public;
grant execute on function public.admin_actualizar_empleado(uuid, jsonb, jsonb, jsonb, jsonb, jsonb)
  to authenticated;

alter table public.profiles enable row level security;
alter table public.locaciones enable row level security;
alter table public.puntos_chequeo enable row level security;
alter table public.jornadas enable row level security;
alter table public.empleados enable row level security;
alter table public.hijos_empleado enable row level security;
alter table public.passkey_credenciales enable row level security;
alter table public.web_authn_challenges enable row level security;
alter table public.emisiones_punto enable row level security;
alter table public.kioscos_punto enable row level security;
alter table public.limites_emision_punto enable row level security;
revoke all on table public.limites_emision_punto from public, anon, authenticated;
revoke all on table public.kioscos_punto from public, anon, authenticated;
grant all on table public.kioscos_punto to service_role;
alter table public.fichajes enable row level security;
alter table public.fichaje_intentos_codigo enable row level security;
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

create policy hijos_empleado_self_select on public.hijos_empleado
  for select using (empleado_id = auth.uid() or es_admin());
create policy hijos_empleado_admin_write on public.hijos_empleado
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

create or replace function public.registrar_fichaje_por_codigo(
  p_codigo text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, extensions, public, pg_temp
as $$
declare
  v_usuario uuid := auth.uid();
  v_estado text;
  v_regla jsonb;
  v_codigo_hash text;
  v_ventana timestamptz;
  v_intentos integer;
  v_emisiones integer;
  v_emision_id uuid;
  v_punto_id uuid;
  v_locacion_id uuid;
  v_expira timestamptz;
  v_ultimo_movimiento text;
  v_movimiento text;
  v_ahora timestamptz;
  v_fichaje public.fichajes%rowtype;
  v_puntos_permitidos jsonb;
begin
  if v_usuario is null then
    return jsonb_build_object('ok', false, 'status', 401, 'error', 'No autenticado.');
  end if;

  if p_idempotency_key is null then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Falta la clave de idempotencia.');
  end if;

  select e.regla_puntos, p.estado
  into v_regla, v_estado
  from public.empleados e
  join public.profiles p on p.id = e.id
  where e.id = v_usuario
  for update of e;

  if not found then
    return jsonb_build_object('ok', false, 'status', 403, 'error', 'El usuario no tiene un perfil de empleado habilitado.');
  end if;
  if v_estado <> 'ACTIVO' then
    return jsonb_build_object('ok', false, 'status', 403, 'error', 'El perfil del empleado no está activo.');
  end if;

  select f.*
  into v_fichaje
  from public.fichajes f
  where f.empleado_id = v_usuario
    and f.idempotency_key = p_idempotency_key::text;
  if found then
    return jsonb_build_object(
      'ok', true,
      'id', v_fichaje.id,
      'movimiento', v_fichaje.movimiento,
      'fecha_hora_servidor', v_fichaje.fecha_hora_servidor,
      'locacion_id', v_fichaje.locacion_id,
      'punto_id', v_fichaje.punto_id,
      'repetido', true
    );
  end if;

  v_ahora := clock_timestamp();
  v_ventana := date_trunc('minute', v_ahora);
  delete from public.fichaje_intentos_codigo
  where ventana < v_ventana - interval '10 minutes';

  insert into public.fichaje_intentos_codigo (usuario_id, ventana, intentos)
  values (v_usuario, v_ventana, 1)
  on conflict (usuario_id, ventana)
  do update set intentos = public.fichaje_intentos_codigo.intentos + 1
  returning intentos into v_intentos;

  if v_intentos > 8 then
    return jsonb_build_object('ok', false, 'status', 429, 'error', 'Demasiados intentos. Espera un minuto e inténtalo nuevamente.');
  end if;

  if p_codigo is null or p_codigo !~ '^[0-9]{8}$' then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'El código debe tener 8 dígitos.');
  end if;

  v_codigo_hash := encode(digest(p_codigo, 'sha256'), 'hex');
  select count(*)
  into v_emisiones
  from public.emisiones_punto em
  join public.puntos_chequeo pc on pc.id = em.punto_id and pc.activo
  join public.locaciones l on l.id = pc.locacion_id and l.activa
  where em.codigo_hash = v_codigo_hash
    and em.consumed_at is null
    and em.expires_at > v_ahora;

  if v_emisiones = 0 then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Código inválido, vencido o ya utilizado.');
  end if;
  if v_emisiones > 1 then
    return jsonb_build_object('ok', false, 'status', 409, 'error', 'El código no es único. Solicita una nueva emisión.');
  end if;

  select em.id, pc.id, pc.locacion_id, em.expires_at
  into v_emision_id, v_punto_id, v_locacion_id, v_expira
  from public.emisiones_punto em
  join public.puntos_chequeo pc on pc.id = em.punto_id and pc.activo
  join public.locaciones l on l.id = pc.locacion_id and l.activa
  where em.codigo_hash = v_codigo_hash
    and em.consumed_at is null
    and em.expires_at > v_ahora
  for update of em;

  if not found then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Código inválido, vencido o ya utilizado.');
  end if;
  v_ahora := clock_timestamp();
  if v_expira <= v_ahora then
    return jsonb_build_object('ok', false, 'status', 400, 'error', 'Código inválido, vencido o ya utilizado.');
  end if;

  if coalesce(v_regla ->> 'modo', 'RESTRINGIDO') <> 'SIN_RESTRICCION' then
    if not coalesce((v_regla -> 'locaciones') ? v_locacion_id::text, false) then
      return jsonb_build_object('ok', false, 'status', 403, 'error', 'No tienes permiso para fichar en esta locación.');
    end if;

    v_puntos_permitidos := coalesce(v_regla -> 'puntos', '[]'::jsonb);
    if jsonb_typeof(v_puntos_permitidos) <> 'array' then
      return jsonb_build_object('ok', false, 'status', 403, 'error', 'La configuración de puntos del empleado no es válida.');
    end if;
    if jsonb_array_length(v_puntos_permitidos) > 0
      and not (v_puntos_permitidos ? v_punto_id::text) then
      return jsonb_build_object('ok', false, 'status', 403, 'error', 'No tienes permiso para fichar en este punto.');
    end if;
  end if;

  select f.movimiento
  into v_ultimo_movimiento
  from public.fichajes f
  where f.empleado_id = v_usuario
    and f.fecha_local = to_char(
      v_ahora at time zone 'America/Argentina/Buenos_Aires',
      'YYYY-MM-DD'
    )
  order by f.fecha_hora_servidor desc, f.created_at desc, f.id desc
  limit 1;

  v_movimiento := case
    when v_ultimo_movimiento = 'INGRESO' then 'EGRESO'
    else 'INGRESO'
  end;

  update public.emisiones_punto
  set consumed_at = v_ahora
  where id = v_emision_id;

  insert into public.fichajes (
    empleado_id,
    movimiento,
    modalidad,
    locacion_id,
    punto_id,
    fecha_hora_servidor,
    emission_id,
    idempotency_key
  )
  values (
    v_usuario,
    v_movimiento,
    'PRESENCIAL',
    v_locacion_id,
    v_punto_id,
    v_ahora,
    v_emision_id,
    p_idempotency_key::text
  )
  returning * into v_fichaje;

  return jsonb_build_object(
    'ok', true,
    'id', v_fichaje.id,
    'movimiento', v_fichaje.movimiento,
    'fecha_hora_servidor', v_fichaje.fecha_hora_servidor,
    'locacion_id', v_fichaje.locacion_id,
    'punto_id', v_fichaje.punto_id,
    'repetido', false
  );
end;
$$;

revoke all on function public.registrar_fichaje_por_codigo(text, uuid) from public;
grant execute on function public.registrar_fichaje_por_codigo(text, uuid) to authenticated;
