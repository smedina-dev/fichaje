create table if not exists public.kiosco_codigos_vinculacion (
  punto_id uuid primary key references public.puntos_chequeo(id) on delete cascade,
  codigo_hash text not null unique check (codigo_hash ~ '^[0-9a-f]{64}$'),
  creado_por uuid not null references public.profiles(id),
  expira_at timestamptz not null,
  consumido_at timestamptz,
  created_at timestamptz not null default now()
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
