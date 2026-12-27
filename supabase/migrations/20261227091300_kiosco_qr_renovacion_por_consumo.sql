alter table public.limites_emision_punto
  add column if not exists ultima_emision_id uuid
  references public.emisiones_punto(id) on delete set null;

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
