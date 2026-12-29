alter table public.puntos_chequeo
  add column if not exists kiosco_empleado_id uuid
  references public.profiles(id) on delete set null;

alter table public.puntos_chequeo
  alter column qr_vigencia_segundos set default 60;

create unique index if not exists puntos_chequeo_kiosco_empleado_unico_idx
  on public.puntos_chequeo(kiosco_empleado_id)
  where kiosco_empleado_id is not null;

create table if not exists public.kioscos_punto (
  punto_id uuid primary key references public.puntos_chequeo(id) on delete cascade,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  registrado_por uuid not null references public.profiles(id),
  registrado_at timestamptz not null default now()
);

alter table public.kioscos_punto enable row level security;
revoke all on table public.kioscos_punto from public, anon, authenticated;
grant all on table public.kioscos_punto to service_role;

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
  if jsonb_array_length(v_regla -> 'puntos') <> 1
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

drop trigger if exists fichajes_validar_punto_asignado on public.fichajes;
create trigger fichajes_validar_punto_asignado
  before insert on public.fichajes
  for each row execute function public.validar_punto_asignado_fichaje();
