do $$
begin
  if exists (
    select 1
    from public.profiles
    where rol = 'EMPLEADO'
      and nullif(btrim(dni), '') is null
  ) then
    raise exception 'Completa el DNI de todos los empleados antes de aplicar esta migración.';
  end if;

  if exists (
    select 1
    from public.profiles
    where rol = 'EMPLEADO'
    group by lower(btrim(dni))
    having count(*) > 1
  ) then
    raise exception 'Resuelve los DNI duplicados entre empleados antes de aplicar esta migración.';
  end if;
end;
$$;

update public.profiles
set dni = btrim(dni)
where rol = 'EMPLEADO'
  and dni is not null
  and dni is distinct from btrim(dni);

alter table public.profiles
  add constraint profiles_empleado_dni_obligatorio
  check (rol <> 'EMPLEADO' or nullif(btrim(dni), '') is not null);

create unique index profiles_empleado_dni_unico_idx
  on public.profiles (lower(btrim(dni)))
  where rol = 'EMPLEADO' and nullif(btrim(dni), '') is not null;
