create table if not exists public.fichaje_intentos_codigo (
  usuario_id uuid not null references auth.users(id) on delete cascade,
  ventana timestamptz not null,
  intentos integer not null default 0 check (intentos >= 0),
  primary key (usuario_id, ventana)
);

alter table public.fichaje_intentos_codigo enable row level security;
create index if not exists fichaje_intentos_codigo_ventana_idx
  on public.fichaje_intentos_codigo(ventana);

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
