import { createClient } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { anioActualArgentina, CalculadoraVacaciones } from '@/domain/CalculadoraVacaciones';
import { resolverOrigenAplicacion } from '@/lib/app-url';
import { crearClienteSupabaseServidor } from '@/lib/supabase/server';

type HorarioDiario = {
  dia_semana: number;
  hora_ingreso: string;
  hora_salida: string;
  descanso_minutos: number;
};

const formatoHora = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const formatoUuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const politicasRemotas = ['SOLO_PRESENCIAL', 'HIBRIDO', 'REMOTO_PERMANENTE'];
const estadosEmpleado = ['ACTIVO', 'INACTIVO', 'LICENCIA'];
const estadosCiviles = [
  'SOLTERO',
  'CASADO',
  'DIVORCIADO',
  'SEPARADO',
  'VIUDO',
  'UNION_CONVIVENCIAL',
  'OTRO',
];

function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function minutos(hora: string) {
  const [horas, minutos] = hora.split(':').map(Number);
  return horas * 60 + minutos;
}

function esFechaValida(fecha: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const parsed = new Date(`${fecha}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === fecha;
}

function fechaActualArgentina() {
  const partes = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const parte = (tipo: string) => partes.find((item) => item.type === tipo)?.value ?? '';
  return `${parte('year')}-${parte('month')}-${parte('day')}`;
}

function leerHorario(value: unknown): HorarioDiario | null {
  if (!esObjeto(value)) return null;
  const { dia_semana, hora_ingreso, hora_salida, descanso_minutos } = value;
  if (
    typeof dia_semana !== 'number' ||
    !Number.isInteger(dia_semana) ||
    dia_semana < 1 ||
    dia_semana > 7 ||
    typeof hora_ingreso !== 'string' ||
    !formatoHora.test(hora_ingreso) ||
    typeof hora_salida !== 'string' ||
    !formatoHora.test(hora_salida) ||
    minutos(hora_salida) <= minutos(hora_ingreso) ||
    typeof descanso_minutos !== 'number' ||
    !Number.isInteger(descanso_minutos) ||
    descanso_minutos < 0 ||
    descanso_minutos >= minutos(hora_salida) - minutos(hora_ingreso)
  ) {
    return null;
  }
  return { dia_semana, hora_ingreso, hora_salida, descanso_minutos };
}

async function verificarAdministrador() {
  const supabase = await crearClienteSupabaseServidor();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    return { response: NextResponse.json({ error: 'No se pudo validar la sesión.' }, { status: 401 }) };
  }
  if (!sessionData.session) {
    return { response: NextResponse.json({ error: 'Debes iniciar sesión.' }, { status: 401 }) };
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) {
    return { response: NextResponse.json({ error: 'La sesión no es válida.' }, { status: 401 }) };
  }

  const { data: perfil, error: perfilError } = await supabase
    .from('profiles')
    .select('rol')
    .eq('id', user.id)
    .maybeSingle();
  if (perfilError) {
    return { response: NextResponse.json({ error: 'No se pudo verificar el rol.' }, { status: 500 }) };
  }
  if (perfil?.rol !== 'ADMIN') {
    return { response: NextResponse.json({ error: 'Se requiere rol administrador.' }, { status: 403 }) };
  }
  return { user };
}

export async function POST(request: NextRequest) {
  const authorization = await verificarAdministrador();
  if ('response' in authorization) return authorization.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'El cuerpo de la solicitud no es JSON válido.' }, { status: 400 });
  }
  if (!esObjeto(body)) {
    return NextResponse.json({ error: 'Datos de empleado inválidos.' }, { status: 400 });
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
  const apellido = typeof body.apellido === 'string' ? body.apellido.trim() : '';
  const dni = typeof body.dni === 'string' ? body.dni.trim() : '';
  const fechaIngreso = typeof body.fecha_ingreso === 'string' ? body.fecha_ingreso : '';
  const politicaRemota =
    typeof body.politica_remota === 'string' ? body.politica_remota : '';
  const permiteExtrasRemotas = body.permite_extras_remotas;
  const tolerancia = body.tolerancia_llegada_minutos;
  const diasVacacionesTomados = body.dias_vacaciones_tomados;
  const diasEfectivamenteTrabajados = body.dias_efectivamente_trabajados;
  const horariosRaw = body.horarios;
  const puntosPermitidosRaw = Array.isArray(body.puntos_permitidos_ids)
    ? body.puntos_permitidos_ids
    : typeof body.punto_permitido_id === 'string'
      ? [body.punto_permitido_id]
      : [];
  const puntosPermitidosIds = puntosPermitidosRaw.filter(
    (puntoId): puntoId is string =>
      typeof puntoId === 'string' && formatoUuid.test(puntoId),
  ).map((puntoId) => puntoId.toLowerCase());
  if (
    puntosPermitidosIds.length === 0 ||
    puntosPermitidosIds.length !== puntosPermitidosRaw.length
  ) {
    return NextResponse.json(
      { error: 'Selecciona al menos un punto de fichaje activo.' },
      { status: 400 },
    );
  }
  const puntosPermitidosUnicos = [...new Set(puntosPermitidosIds)];

  if (!dni) {
    return NextResponse.json({ error: 'El DNI es obligatorio.' }, { status: 400 });
  }
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !nombre ||
    nombre.length > 100 ||
    !apellido ||
    apellido.length > 100 ||
    dni.length > 30 ||
    !esFechaValida(fechaIngreso) ||
    !politicasRemotas.includes(politicaRemota) ||
    typeof permiteExtrasRemotas !== 'boolean' ||
    typeof diasVacacionesTomados !== 'number' ||
    !Number.isInteger(diasVacacionesTomados) ||
    diasVacacionesTomados < 0 ||
    typeof diasEfectivamenteTrabajados !== 'number' ||
    !Number.isInteger(diasEfectivamenteTrabajados) ||
    diasEfectivamenteTrabajados < 0 ||
    typeof tolerancia !== 'number' ||
    !Number.isInteger(tolerancia) ||
    tolerancia < 0 ||
    tolerancia > 240 ||
    !Array.isArray(horariosRaw) ||
    horariosRaw.length === 0
  ) {
    return NextResponse.json({ error: 'Revisa los datos del empleado y su jornada.' }, { status: 400 });
  }

  const horariosValidos = horariosRaw
    .map(leerHorario)
    .filter((horario): horario is HorarioDiario => horario !== null);
  if (horariosValidos.length !== horariosRaw.length) {
    return NextResponse.json({ error: 'Hay horarios inválidos o una pausa supera la duración del turno.' }, { status: 400 });
  }
  const dias = horariosValidos.map((horario) => horario.dia_semana);
  if (new Set(dias).size !== dias.length) {
    return NextResponse.json({ error: 'No puede haber más de un turno por día.' }, { status: 400 });
  }

  const periodoVacaciones = anioActualArgentina();
  const calculadoraVacaciones = new CalculadoraVacaciones();
  let diasVigentes: number;
  try {
    diasVigentes = calculadoraVacaciones.calcularDiasPorAntiguedad(
      fechaIngreso,
      periodoVacaciones,
      diasEfectivamenteTrabajados,
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error
          ? error.message
          : 'No se pudieron calcular los días de vacaciones.',
      },
      { status: 400 },
    );
  }
  if (diasVacacionesTomados > diasVigentes) {
    return NextResponse.json(
      { error: 'Los días tomados no pueden superar los días vigentes del período.' },
      { status: 400 },
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (
    !url ||
    !serviceRoleKey ||
    /^(TU_|PLACEHOLDER|CHANGE_ME)/i.test(serviceRoleKey)
  ) {
    return NextResponse.json(
      { error: 'El servidor no tiene configurada SUPABASE_SERVICE_ROLE_KEY.' },
      { status: 503 },
    );
  }

  const origenAplicacion = resolverOrigenAplicacion(request.nextUrl.origin);
  if (!origenAplicacion) {
    return NextResponse.json(
      {
        error: process.env.NODE_ENV === 'production'
          ? 'Configura APP_BASE_URL con el dominio público estable de producción.'
          : 'APP_BASE_URL no tiene un origen válido.',
      },
      { status: 503 },
    );
  }

  const serviceClient = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: puntosPermitidos, error: puntosPermitidosError } = await serviceClient
    .from('puntos_chequeo')
    .select('id,locacion_id')
    .in('id', puntosPermitidosUnicos)
    .eq('activo', true);
  if (puntosPermitidosError) {
    return NextResponse.json(
      { error: 'No se pudieron validar los puntos seleccionados.' },
      { status: 500 },
    );
  }
  if (!puntosPermitidos || puntosPermitidos.length !== puntosPermitidosUnicos.length) {
    return NextResponse.json(
      { error: 'Todos los puntos seleccionados deben existir y estar activos.' },
      { status: 400 },
    );
  }
  const locacionesPermitidasIds = [...new Set(
    puntosPermitidos.map((punto) => punto.locacion_id),
  )];
  const { data: locacionesPermitidas, error: locacionesPermitidasError } = await serviceClient
    .from('locaciones')
    .select('id')
    .in('id', locacionesPermitidasIds)
    .eq('activa', true);
  if (locacionesPermitidasError) {
    return NextResponse.json(
      { error: 'No se pudieron validar las locaciones seleccionadas.' },
      { status: 500 },
    );
  }
  if (
    !locacionesPermitidas ||
    locacionesPermitidas.length !== locacionesPermitidasIds.length
  ) {
    return NextResponse.json(
      { error: 'Cada punto seleccionado debe pertenecer a una locación activa.' },
      { status: 400 },
    );
  }

  const dniPattern = dni.replace(/[\\%_]/g, '\\$&');
  const { data: perfilConDni, error: dniLookupError } = await serviceClient
    .from('profiles')
    .select('id')
    .eq('rol', 'EMPLEADO')
    .ilike('dni', dniPattern)
    .limit(1)
    .maybeSingle();
  if (dniLookupError) {
    return NextResponse.json(
      { error: 'No se pudo validar el DNI del empleado.' },
      { status: 500 },
    );
  }
  if (perfilConDni) {
    return NextResponse.json(
      { error: 'Ya existe un empleado con ese DNI.' },
      { status: 409 },
    );
  }

  const minutosSemanales = horariosValidos.reduce(
    (total, horario) =>
      total +
      minutos(horario.hora_salida) -
      minutos(horario.hora_ingreso) -
      horario.descanso_minutos,
    0,
  );
  const primerHorario = horariosValidos[0];
  const { data: jornada, error: jornadaError } = await serviceClient
    .from('jornadas')
    .insert({
      nombre: `${apellido}, ${nombre}`,
      regimen: 'SEMANAL',
      horario_ingreso: primerHorario.hora_ingreso,
      horario_salida: primerHorario.hora_salida,
      tolerancia_llegada_minutos: tolerancia,
      dias_laborables: dias,
      horas_semanales: Number((minutosSemanales / 60).toFixed(2)),
      configuracion: { horarios_semanales: horariosValidos },
    })
    .select('id')
    .single();

  if (jornadaError || !jornada) {
    return NextResponse.json(
      { error: jornadaError?.message ?? 'No se pudo crear la jornada.' },
      { status: 500 },
    );
  }

  const redirectTo = new URL(
    '/auth/callback?next=/auth/registrar-passkey',
    origenAplicacion,
  ).toString();
  const { data: inviteData, error: inviteError } =
    await serviceClient.auth.admin.inviteUserByEmail(email, {
      data: { nombre, apellido },
      redirectTo,
    });

  if (inviteError || !inviteData.user) {
    const { error: cleanupError } = await serviceClient
      .from('jornadas')
      .delete()
      .eq('id', jornada.id);
    if (cleanupError) {
      return NextResponse.json(
        { error: `No se pudo enviar la invitación y tampoco limpiar la jornada: ${cleanupError.message}` },
        { status: 500 },
      );
    }
    return NextResponse.json(
      { error: inviteError?.message ?? 'No se pudo invitar al usuario.' },
      { status: 400 },
    );
  }

  const userId = inviteData.user.id;
  const { error: profileError } = await serviceClient.from('profiles').insert({
    id: userId,
    nombre,
    apellido,
    dni,
    fecha_ingreso: fechaIngreso || null,
    rol: 'EMPLEADO',
  });
  if (profileError) {
    const { error: userCleanupError } = await serviceClient.auth.admin.deleteUser(userId);
    const { error: scheduleCleanupError } = await serviceClient
      .from('jornadas')
      .delete()
      .eq('id', jornada.id);
    const cleanupErrors = [userCleanupError, scheduleCleanupError]
      .filter((cleanupError) => cleanupError !== null)
      .map((cleanupError) => cleanupError.message);
    const dniDuplicado =
      profileError.code === '23505' &&
      profileError.message.includes('profiles_empleado_dni_unico_idx');
    return NextResponse.json(
      {
        error: cleanupErrors.length > 0
          ? `No se pudo guardar el perfil ni completar la limpieza: ${cleanupErrors.join('; ')}`
          : dniDuplicado
            ? 'Ya existe un empleado con ese DNI.'
          : `No se pudo guardar el perfil: ${profileError.message}`,
      },
      { status: cleanupErrors.length > 0 ? 500 : dniDuplicado ? 409 : 500 },
    );
  }

  const { error: employeeError } = await serviceClient.from('empleados').insert({
    id: userId,
    jornada_id: jornada.id,
    politica_remota: politicaRemota,
    permite_extras_remotas: permiteExtrasRemotas,
    vacaciones: {
      periodo: periodoVacaciones,
      dias_vigentes: diasVigentes,
      dias_gozados: diasVacacionesTomados,
      dias_por_vencer: 0,
      dias_efectivamente_trabajados: calculadoraVacaciones.tieneMenosDeSeisMeses(
        fechaIngreso,
        periodoVacaciones,
      )
        ? diasEfectivamenteTrabajados
        : null,
    },
    regla_puntos: {
      locaciones: locacionesPermitidasIds,
      puntos: puntosPermitidosUnicos,
      modo: 'RESTRINGIDO',
    },
  });
  if (employeeError) {
    const { error: userCleanupError } = await serviceClient.auth.admin.deleteUser(userId);
    const { error: scheduleCleanupError } = await serviceClient
      .from('jornadas')
      .delete()
      .eq('id', jornada.id);
    const cleanupErrors = [userCleanupError, scheduleCleanupError]
      .filter((cleanupError) => cleanupError !== null)
      .map((cleanupError) => cleanupError.message);
    return NextResponse.json(
      {
        error: cleanupErrors.length > 0
          ? `No se pudo guardar el empleado ni completar la limpieza: ${cleanupErrors.join('; ')}`
          : `No se pudo guardar el empleado: ${employeeError.message}`,
      },
      { status: 500 },
    );
  }

  return NextResponse.json(
    { id: userId, email, mensaje: 'Empleado creado y enlace de invitación enviado.' },
    { status: 201 },
  );
}

export async function PATCH(request: NextRequest) {
  const authorization = await verificarAdministrador();
  if ('response' in authorization) return authorization.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'El cuerpo de la solicitud no es JSON válido.' }, { status: 400 });
  }
  if (!esObjeto(body) || typeof body.id !== 'string' || !formatoUuid.test(body.id)) {
    return NextResponse.json({ error: 'Identificador de empleado inválido.' }, { status: 400 });
  }

  const { perfil, empleado, jornada, hijos: hijosRaw } = body;
  if (
    !esObjeto(perfil) ||
    !esObjeto(empleado) ||
    !esObjeto(jornada) ||
    !Array.isArray(hijosRaw) ||
    hijosRaw.length > 50
  ) {
    return NextResponse.json({ error: 'Revisa los datos personales, jornada y grupo familiar.' }, { status: 400 });
  }

  const nombre = typeof perfil.nombre === 'string' ? perfil.nombre.trim() : '';
  const apellido = typeof perfil.apellido === 'string' ? perfil.apellido.trim() : '';
  const dni = typeof perfil.dni === 'string' ? perfil.dni.trim() : '';
  const domicilio = perfil.domicilio_real === null || perfil.domicilio_real === ''
    ? null
    : perfil.domicilio_real;
  const telefono = perfil.telefono === null || perfil.telefono === '' ? null : perfil.telefono;
  const estadoCivil = perfil.estado_civil === null || perfil.estado_civil === ''
    ? null
    : perfil.estado_civil;
  const fechaIngreso = typeof perfil.fecha_ingreso === 'string' ? perfil.fecha_ingreso : '';
  const estado = typeof perfil.estado === 'string' ? perfil.estado : '';
  const politicaRemota =
    typeof empleado.politica_remota === 'string' ? empleado.politica_remota : '';
  const permiteExtrasRemotas = empleado.permite_extras_remotas;
  const puntosPermitidosRaw: unknown[] = Array.isArray(empleado.puntos_permitidos_ids)
    ? empleado.puntos_permitidos_ids
    : [];
  const puntosPermitidosIds = puntosPermitidosRaw
    .filter(
      (puntoId): puntoId is string =>
        typeof puntoId === 'string' && formatoUuid.test(puntoId),
    )
    .map((puntoId) => puntoId.toLowerCase());
  if (
    puntosPermitidosIds.length === 0 ||
    puntosPermitidosIds.length !== puntosPermitidosRaw.length
  ) {
    return NextResponse.json(
      { error: 'Asigna al empleado al menos un punto de fichaje activo.' },
      { status: 400 },
    );
  }
  const puntosPermitidosUnicos = [...new Set(puntosPermitidosIds)];

  if (!dni) {
    return NextResponse.json({ error: 'El DNI es obligatorio.' }, { status: 400 });
  }
  if (
    !nombre ||
    nombre.length > 100 ||
    !apellido ||
    apellido.length > 100 ||
    dni.length > 30 ||
    (domicilio !== null && (typeof domicilio !== 'string' || domicilio.trim().length > 300)) ||
    (telefono !== null &&
      (typeof telefono !== 'string' ||
        telefono.length > 30 ||
        !/^[0-9+().\s-]{6,30}$/.test(telefono.trim()))) ||
    (estadoCivil !== null &&
      (typeof estadoCivil !== 'string' || !estadosCiviles.includes(estadoCivil))) ||
    !esFechaValida(fechaIngreso) ||
    fechaIngreso > fechaActualArgentina() ||
    !estadosEmpleado.includes(estado) ||
    !politicasRemotas.includes(politicaRemota) ||
    typeof permiteExtrasRemotas !== 'boolean'
  ) {
    return NextResponse.json({ error: 'Revisa los datos personales y laborales.' }, { status: 400 });
  }

  const tolerancia = jornada.tolerancia_llegada_minutos;
  const horariosRaw = jornada.horarios_semanales;
  if (
    typeof tolerancia !== 'number' ||
    !Number.isInteger(tolerancia) ||
    tolerancia < 0 ||
    tolerancia > 240 ||
    !Array.isArray(horariosRaw) ||
    horariosRaw.length === 0
  ) {
    return NextResponse.json({ error: 'La tolerancia o los horarios no son válidos.' }, { status: 400 });
  }
  const horarios = horariosRaw
    .map(leerHorario)
    .filter((horario): horario is HorarioDiario => horario !== null)
    .sort((a, b) => a.dia_semana - b.dia_semana);
  if (horarios.length !== horariosRaw.length) {
    return NextResponse.json({ error: 'Hay días u horarios inválidos.' }, { status: 400 });
  }
  if (new Set(horarios.map((horario) => horario.dia_semana)).size !== horarios.length) {
    return NextResponse.json({ error: 'No puede haber más de un horario por día.' }, { status: 400 });
  }

  const vacacionesRaw = empleado.vacaciones;
  if (!esObjeto(vacacionesRaw)) {
    return NextResponse.json({ error: 'Los datos de vacaciones no son válidos.' }, { status: 400 });
  }
  const { periodo, dias_vigentes, dias_gozados, dias_por_vencer } = vacacionesRaw;
  const diasEfectivamenteTrabajados = vacacionesRaw.dias_efectivamente_trabajados;
  if (
    typeof periodo !== 'number' ||
    !Number.isInteger(periodo) ||
    periodo < 2000 ||
    periodo > 2100 ||
    typeof dias_vigentes !== 'number' ||
    !Number.isInteger(dias_vigentes) ||
    dias_vigentes < 0 ||
    dias_vigentes > 365 ||
    typeof dias_gozados !== 'number' ||
    !Number.isInteger(dias_gozados) ||
    dias_gozados < 0 ||
    dias_gozados > dias_vigentes ||
    typeof dias_por_vencer !== 'number' ||
    !Number.isInteger(dias_por_vencer) ||
    dias_por_vencer < 0 ||
    dias_por_vencer > dias_vigentes ||
    (diasEfectivamenteTrabajados !== null &&
      (typeof diasEfectivamenteTrabajados !== 'number' ||
        !Number.isInteger(diasEfectivamenteTrabajados) ||
        diasEfectivamenteTrabajados < 0 ||
        diasEfectivamenteTrabajados > 366))
  ) {
    return NextResponse.json({ error: 'Revisa el período y los saldos de vacaciones.' }, { status: 400 });
  }

  const hijos = hijosRaw.map((hijo) => {
    if (!esObjeto(hijo)) return null;
    const nombreHijo = typeof hijo.nombre === 'string' ? hijo.nombre.trim() : '';
    const fechaNacimiento =
      typeof hijo.fecha_nacimiento === 'string' ? hijo.fecha_nacimiento : '';
    if (
      !nombreHijo ||
      nombreHijo.length > 100 ||
      !esFechaValida(fechaNacimiento) ||
      fechaNacimiento > fechaActualArgentina()
    ) {
      return null;
    }
    return { nombre: nombreHijo, fecha_nacimiento: fechaNacimiento };
  });
  if (hijos.some((hijo) => hijo === null)) {
    return NextResponse.json({ error: 'Cada hijo debe tener nombre y fecha de nacimiento válidos.' }, { status: 400 });
  }

  const supabase = await crearClienteSupabaseServidor();
  const { data: puntosPermitidos, error: puntosError } = await supabase
    .from('puntos_chequeo')
    .select('id,locacion_id')
    .in('id', puntosPermitidosUnicos)
    .eq('activo', true);
  if (puntosError) {
    return NextResponse.json(
      { error: 'No se pudieron validar los puntos seleccionados.' },
      { status: 500 },
    );
  }
  if (!puntosPermitidos || puntosPermitidos.length !== puntosPermitidosUnicos.length) {
    return NextResponse.json(
      { error: 'Todos los puntos seleccionados deben existir y estar activos.' },
      { status: 400 },
    );
  }
  const locacionesPermitidasIds = [...new Set(
    puntosPermitidos.map((punto) => punto.locacion_id),
  )];
  const { data: locacionesPermitidas, error: locacionesError } = await supabase
    .from('locaciones')
    .select('id')
    .in('id', locacionesPermitidasIds)
    .eq('activa', true);
  if (locacionesError) {
    return NextResponse.json(
      { error: 'No se pudieron validar las locaciones de los puntos.' },
      { status: 500 },
    );
  }
  if (
    !locacionesPermitidas ||
    locacionesPermitidas.length !== locacionesPermitidasIds.length
  ) {
    return NextResponse.json(
      { error: 'Cada punto debe pertenecer a una locación activa.' },
      { status: 400 },
    );
  }

  const { error } = await supabase.rpc('admin_actualizar_empleado', {
    p_empleado_id: body.id,
    p_perfil: {
      nombre,
      apellido,
      dni,
      domicilio_real: typeof domicilio === 'string' ? domicilio.trim() : null,
      telefono: typeof telefono === 'string' ? telefono.trim() : null,
      estado_civil: typeof estadoCivil === 'string' ? estadoCivil : null,
      fecha_ingreso: fechaIngreso,
      estado,
    },
    p_empleado: {
      politica_remota: politicaRemota,
      permite_extras_remotas: permiteExtrasRemotas,
      vacaciones: {
        periodo,
        dias_vigentes,
        dias_gozados,
        dias_por_vencer,
        dias_efectivamente_trabajados: diasEfectivamenteTrabajados,
      },
    },
    p_jornada: {
      tolerancia_llegada_minutos: tolerancia,
      horarios_semanales: horarios,
    },
    p_hijos: hijos,
    p_regla_puntos: {
      locaciones: locacionesPermitidasIds,
      puntos: puntosPermitidosUnicos,
      modo: 'RESTRINGIDO',
    },
  });
  if (error) {
    console.error('No se pudo actualizar el empleado:', error);
    const dniDuplicado =
      error.code === '23505' &&
      error.message.includes('profiles_empleado_dni_unico_idx');
    return NextResponse.json(
      {
        error: error.code === 'P0002'
          ? 'No se encontró el empleado o su jornada.'
          : dniDuplicado
            ? 'Ya existe un empleado con ese DNI.'
            : error.message,
      },
      { status: error.code === 'P0002' ? 404 : dniDuplicado ? 409 : 500 },
    );
  }

  return NextResponse.json({ id: body.id, mensaje: 'Empleado actualizado.' });
}
