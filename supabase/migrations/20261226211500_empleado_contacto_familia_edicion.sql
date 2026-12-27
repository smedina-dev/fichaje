alter table public.profiles
  add column if not exists telefono text,
  add column if not exists estado_civil text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_estado_civil_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_estado_civil_check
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
      );
  end if;
end;
$$;

create table if not exists public.hijos_empleado (
  id uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references public.empleados(id) on delete cascade,
  nombre text not null,
  fecha_nacimiento date not null,
  created_at timestamptz not null default now()
);

create index if not exists hijos_empleado_empleado_fecha_idx
  on public.hijos_empleado(empleado_id, fecha_nacimiento);

alter table public.hijos_empleado enable row level security;

drop policy if exists hijos_empleado_self_select on public.hijos_empleado;
create policy hijos_empleado_self_select on public.hijos_empleado
  for select using (empleado_id = auth.uid() or public.es_admin());

drop policy if exists hijos_empleado_admin_write on public.hijos_empleado;
create policy hijos_empleado_admin_write on public.hijos_empleado
  for all using (public.es_admin()) with check (public.es_admin());

create or replace function public.admin_actualizar_empleado(
  p_empleado_id uuid,
  p_perfil jsonb,
  p_empleado jsonb,
  p_jornada jsonb,
  p_hijos jsonb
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
begin
  if auth.uid() is null or not public.es_admin() then
    raise exception 'Se requiere rol administrador.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_perfil) is distinct from 'object'
    or jsonb_typeof(p_empleado) is distinct from 'object'
    or jsonb_typeof(p_jornada) is distinct from 'object'
    or jsonb_typeof(p_hijos) is distinct from 'array' then
    raise exception 'Datos de empleado inválidos.' using errcode = '22023';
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

revoke all on function public.admin_actualizar_empleado(uuid, jsonb, jsonb, jsonb, jsonb) from public;
grant execute on function public.admin_actualizar_empleado(uuid, jsonb, jsonb, jsonb, jsonb) to authenticated;
