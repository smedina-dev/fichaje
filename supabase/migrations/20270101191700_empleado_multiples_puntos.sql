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
  if jsonb_typeof(p_regla_puntos) is distinct from 'object'
    or jsonb_typeof(p_regla_puntos -> 'puntos') is distinct from 'array'
    or jsonb_typeof(p_regla_puntos -> 'locaciones') is distinct from 'array'
    or p_regla_puntos ->> 'modo' is distinct from 'RESTRINGIDO' then
    raise exception 'La asignación de puntos del empleado no es válida.'
      using errcode = '22023';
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
    raise exception 'Los puntos o locaciones asignados no son válidos.'
      using errcode = '22023';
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

  perform public.admin_actualizar_empleado(
    p_empleado_id,
    p_perfil,
    p_empleado,
    p_jornada,
    p_hijos
  );

  update public.empleados
  set regla_puntos = p_regla_puntos,
      updated_at = now()
  where id = p_empleado_id;
  if not found then
    raise exception 'No se encontró el empleado.' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.admin_actualizar_empleado(
  uuid, jsonb, jsonb, jsonb, jsonb, jsonb
) from public;
grant execute on function public.admin_actualizar_empleado(
  uuid, jsonb, jsonb, jsonb, jsonb, jsonb
) to authenticated;
