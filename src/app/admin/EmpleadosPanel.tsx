'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { anioActualArgentina, CalculadoraVacaciones } from '@/domain/CalculadoraVacaciones';
import { crearClienteSupabaseNavegador } from '@/lib/supabase/client';
import {
  EmpleadoEditor,
  type EmpleadoConfig,
  type HijoEmpleado,
  type JornadaEmpleado,
  type PerfilEmpleado,
} from './EmpleadoEditor';

const diasSemana = [
  { numero: 1, nombre: 'Lunes' },
  { numero: 2, nombre: 'Martes' },
  { numero: 3, nombre: 'Miércoles' },
  { numero: 4, nombre: 'Jueves' },
  { numero: 5, nombre: 'Viernes' },
  { numero: 6, nombre: 'Sábado' },
  { numero: 7, nombre: 'Domingo' },
];

type HorarioForm = {
  entrada: string;
  salida: string;
  descansoMinutos: number;
};

function nombreParaDiaSemana(numero: number) {
  return diasSemana.find((dia) => dia.numero === numero)?.nombre ?? `Día ${numero}`;
}

type LocacionConfig = {
  id: string;
  nombre: string;
  activa: boolean;
};

type PuntoConfig = {
  id: string;
  locacion_id: string;
  nombre: string;
  activo: boolean;
};

function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function esFechaISOValida(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function EmpleadosPanel({ soloAccesos = false }: { soloAccesos?: boolean }) {
  const supabase = useMemo(() => crearClienteSupabaseNavegador(), []);
  const [vistaEmpleado, setVistaEmpleado] = useState<'alta' | 'modificar'>('alta');
  const [perfiles, setPerfiles] = useState<PerfilEmpleado[]>([]);
  const [empleados, setEmpleados] = useState<EmpleadoConfig[]>([]);
  const [jornadas, setJornadas] = useState<JornadaEmpleado[]>([]);
  const [hijos, setHijos] = useState<HijoEmpleado[]>([]);
  const [locaciones, setLocaciones] = useState<LocacionConfig[]>([]);
  const [puntos, setPuntos] = useState<PuntoConfig[]>([]);
  const [puntoAltaId, setPuntoAltaId] = useState('');
  const [accesosEmpleados, setAccesosEmpleados] = useState<Record<string, string>>({});
  const [email, setEmail] = useState('');
  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [dni, setDni] = useState('');
  const [fechaIngreso, setFechaIngreso] = useState('');
  const [politicaRemota, setPoliticaRemota] = useState('SOLO_PRESENCIAL');
  const [permiteExtrasRemotas, setPermiteExtrasRemotas] = useState(false);
  const [tolerancia, setTolerancia] = useState(0);
  const [horarios, setHorarios] = useState<Record<number, HorarioForm>>({});
  const [diaOrigenHorario, setDiaOrigenHorario] = useState<number | null>(null);
  const [diasDestinoHorario, setDiasDestinoHorario] = useState<number[]>([]);
  const [diasVacacionesTomados, setDiasVacacionesTomados] = useState(0);
  const [diasEfectivamenteTrabajados, setDiasEfectivamenteTrabajados] = useState<number | null>(null);
  const [cargando, setCargando] = useState(false);
  const [cargandoLista, setCargandoLista] = useState(true);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const calculadoraVacaciones = useMemo(() => new CalculadoraVacaciones(), []);
  const periodoVacaciones = anioActualArgentina();

  const cargarEmpleados = useCallback(async () => {
    setCargandoLista(true);
    setError('');
    const [
      perfilesResult,
      empleadosResult,
      jornadasResult,
      locacionesResult,
      puntosResult,
      hijosResult,
    ] = await Promise.all([
      supabase
        .from('profiles')
        .select('id,nombre,apellido,dni,domicilio_real,telefono,estado_civil,estado,fecha_ingreso')
        .eq('rol', 'EMPLEADO')
        .order('apellido'),
      supabase
        .from('empleados')
        .select('id,jornada_id,politica_remota,permite_extras_remotas,regla_puntos,vacaciones'),
      supabase
        .from('jornadas')
        .select('id,horas_semanales,dias_laborables,tolerancia_llegada_minutos,horario_ingreso,horario_salida,configuracion'),
      supabase.from('locaciones').select('id,nombre,activa').order('nombre'),
      supabase.from('puntos_chequeo').select('id,locacion_id,nombre,activo').order('nombre'),
      supabase.from('hijos_empleado').select('id,empleado_id,nombre,fecha_nacimiento'),
    ]);

    const queryError =
      perfilesResult.error ??
      empleadosResult.error ??
      jornadasResult.error ??
      locacionesResult.error ??
      puntosResult.error ??
      hijosResult.error;
    if (queryError) {
      setError(`No se pudo cargar la lista de empleados: ${queryError.message}`);
    } else {
      setPerfiles(perfilesResult.data ?? []);
      setEmpleados(empleadosResult.data ?? []);
      setJornadas(jornadasResult.data ?? []);
      setHijos(hijosResult.data ?? []);
      const locacionesData = locacionesResult.data ?? [];
      const puntosData = puntosResult.data ?? [];
      const empleadosData = empleadosResult.data ?? [];
      setLocaciones(locacionesData);
      setPuntos(puntosData);
      setAccesosEmpleados(
        Object.fromEntries(
          empleadosData.map((empleado: EmpleadoConfig) => [
            empleado.id,
            Array.isArray(empleado.regla_puntos?.puntos) &&
            empleado.regla_puntos.puntos.length === 1 &&
            typeof empleado.regla_puntos.puntos[0] === 'string'
              ? empleado.regla_puntos.puntos[0]
              : '',
          ]),
        ),
      );
      const locacionesActivas = new Set(
        locacionesData.filter((locacion) => locacion.activa).map(({ id }) => id),
      );
      const puntosActivos = puntosData.filter(
        (punto) => punto.activo && locacionesActivas.has(punto.locacion_id),
      );
      setPuntoAltaId((actual) =>
        puntosActivos.some((punto) => punto.id === actual)
          ? actual
          : puntosActivos[0]?.id ?? '',
      );
    }
    setCargandoLista(false);
  }, [supabase]);

  useEffect(() => {
    void cargarEmpleados();
  }, [cargarEmpleados]);

  function cambiarDia(dia: number, activo: boolean) {
    setHorarios((actuales) => {
      const nuevos = { ...actuales };
      if (activo) {
        nuevos[dia] = { entrada: '', salida: '', descansoMinutos: 0 };
      } else {
        delete nuevos[dia];
      }
      return nuevos;
    });
    if (activo) {
      setDiaOrigenHorario((actual) => actual ?? dia);
    } else {
      setDiaOrigenHorario((actual) => (actual === dia ? null : actual));
      setDiasDestinoHorario((actuales) => actuales.filter((destino) => destino !== dia));
    }
  }

  function alternarDiaDestinoHorario(dia: number, activo: boolean) {
    setDiasDestinoHorario((actuales) =>
      activo
        ? [...new Set([...actuales, dia])]
        : actuales.filter((destino) => destino !== dia),
    );
  }

  function copiarHorarioSeleccionado() {
    if (diaOrigenHorario === null || diasDestinoHorario.length === 0) return;
    const horarioOrigen = horarios[diaOrigenHorario];
    if (!horarioOrigen) return;

    setHorarios((actuales) => {
      const nuevos = { ...actuales };
      for (const dia of diasDestinoHorario) {
        nuevos[dia] = { ...horarioOrigen };
      }
      return nuevos;
    });
    setDiasDestinoHorario([]);
  }

  function cambiarHorario(dia: number, campo: keyof HorarioForm, valor: string) {
    setHorarios((actuales) => ({
      ...actuales,
      [dia]: {
        ...actuales[dia],
        [campo]: campo === 'descansoMinutos' ? Number(valor) : valor,
      },
    }));
  }

  async function guardarAccesoEmpleado(empleadoId: string) {
    const puntoId = accesosEmpleados[empleadoId] ?? '';
    const punto = puntos.find(
      (item) =>
        item.id === puntoId &&
        item.activo &&
        locaciones.some((locacion) => locacion.id === item.locacion_id && locacion.activa),
    );
    if (!punto) {
      setError('Asigna al empleado un punto de fichaje activo.');
      return;
    }

    setCargando(true);
    setError('');
    setMensaje('');
    const { error: updateError } = await supabase
      .from('empleados')
      .update({
        regla_puntos: {
          locaciones: [punto.locacion_id],
          puntos: [punto.id],
          modo: 'RESTRINGIDO',
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', empleadoId);

    if (updateError) {
      setError(`No se pudo guardar el punto permitido: ${updateError.message}`);
    } else {
      setMensaje('Punto de fichaje permitido actualizado.');
      await cargarEmpleados();
    }
    setCargando(false);
  }

  async function crearEmpleado(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCargando(true);
    setError('');
    setMensaje('');
    if (!puntoAltaId) {
      setError('Selecciona un punto de fichaje activo para este empleado.');
      setCargando(false);
      return;
    }
    if (!fechaIngreso || fechaIngreso > `${periodoVacaciones}-12-31`) {
      setError(`La fecha de ingreso debe ser anterior al 31/12/${periodoVacaciones}.`);
      setCargando(false);
      return;
    }
    let diasVigentes: number;
    try {
      if (
        calculadoraVacaciones.tieneMenosDeSeisMeses(fechaIngreso, periodoVacaciones) &&
        diasEfectivamenteTrabajados === null
      ) {
        setError('Indica los días efectivamente trabajados para calcular las vacaciones proporcionales.');
        setCargando(false);
        return;
      }
      diasVigentes = calculadoraVacaciones.calcularDiasPorAntiguedad(
        fechaIngreso,
        periodoVacaciones,
        diasEfectivamenteTrabajados ?? 0,
      );
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : 'No se pudieron calcular las vacaciones.',
      );
      setCargando(false);
      return;
    }
    if (diasVacacionesTomados > diasVigentes) {
      setError('Los días tomados no pueden superar los días vigentes calculados.');
      setCargando(false);
      return;
    }
    const datos = {
      email,
      nombre,
      apellido,
      dni,
      fecha_ingreso: fechaIngreso,
      politica_remota: politicaRemota,
      permite_extras_remotas: permiteExtrasRemotas,
      dias_vacaciones_tomados: diasVacacionesTomados,
      dias_efectivamente_trabajados: diasEfectivamenteTrabajados ?? 0,
      punto_permitido_id: puntoAltaId,
      tolerancia_llegada_minutos: tolerancia,
      horarios: Object.entries(horarios).map(([dia, horario]) => ({
        dia_semana: Number(dia),
        hora_ingreso: horario.entrada,
        hora_salida: horario.salida,
        descanso_minutos: horario.descansoMinutos,
      })),
    };

    try {
      const response = await fetch('/api/admin/empleados', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datos),
      });
      const resultado: unknown = await response.json();
      const errorRespuesta =
        esObjeto(resultado) && typeof resultado.error === 'string'
          ? resultado.error
          : undefined;
      const mensajeRespuesta =
        esObjeto(resultado) && typeof resultado.mensaje === 'string'
          ? resultado.mensaje
          : undefined;
      if (!response.ok) {
        setError(errorRespuesta ?? 'No se pudo crear el empleado.');
        return;
      }

      setMensaje(mensajeRespuesta ?? 'Empleado creado.');
      setEmail('');
      setNombre('');
      setApellido('');
      setDni('');
      setFechaIngreso('');
      setPoliticaRemota('SOLO_PRESENCIAL');
      setPermiteExtrasRemotas(false);
      setTolerancia(0);
      setHorarios({});
      setDiaOrigenHorario(null);
      setDiasDestinoHorario([]);
      setDiasVacacionesTomados(0);
      setDiasEfectivamenteTrabajados(null);
      await cargarEmpleados();
    } catch {
      setError('No se pudo completar la solicitud. Verifica la conexión e intenta nuevamente.');
    } finally {
      setCargando(false);
    }
  }

  const empleadoPorId = new Map(empleados.map((empleado) => [empleado.id, empleado]));
  const jornadaPorId = new Map(jornadas.map((jornada) => [jornada.id, jornada]));
  const hijosPorEmpleado = new Map<string, HijoEmpleado[]>();
  for (const hijo of hijos) {
    hijosPorEmpleado.set(hijo.empleado_id, [
      ...(hijosPorEmpleado.get(hijo.empleado_id) ?? []),
      hijo,
    ]);
  }
  const fechaIngresoValida = esFechaISOValida(fechaIngreso) &&
    fechaIngreso <= `${periodoVacaciones}-12-31`;
  let requiereCalculoProporcional = false;
  let diasVigentesCalculados = 0;
  let errorCalculoVacaciones = '';
  if (fechaIngresoValida) {
    try {
      requiereCalculoProporcional = calculadoraVacaciones.tieneMenosDeSeisMeses(
        fechaIngreso,
        periodoVacaciones,
      );
      diasVigentesCalculados = calculadoraVacaciones.calcularDiasPorAntiguedad(
        fechaIngreso,
        periodoVacaciones,
        diasEfectivamenteTrabajados ?? 0,
      );
    } catch (error) {
      errorCalculoVacaciones = error instanceof Error
        ? error.message
        : 'No se pudieron calcular las vacaciones.';
    }
  }

  return (
    <>
      {!soloAccesos && (
        <div className="admin-subsection-tabs" role="tablist" aria-label="Gestión de empleados">
          <button
            type="button"
            role="tab"
            aria-selected={vistaEmpleado === 'alta'}
            className={vistaEmpleado === 'alta' ? 'admin-subsection-active' : ''}
            onClick={() => {
              setVistaEmpleado('alta');
              setError('');
              setMensaje('');
            }}
          >
            Alta
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={vistaEmpleado === 'modificar'}
            className={vistaEmpleado === 'modificar' ? 'admin-subsection-active' : ''}
            onClick={() => {
              setVistaEmpleado('modificar');
              setError('');
              setMensaje('');
            }}
          >
            Modificación
          </button>
        </div>
      )}
      {!soloAccesos && vistaEmpleado === 'alta' && (
      <section className="card">
        <h2>Alta de empleado</h2>
        <p>Se enviará un enlace al email para que registre su Passkey en su propio dispositivo.</p>
        <form className="employee-create-form" onSubmit={crearEmpleado}>
          <div className="employee-create-grid">
            <label className="compact-field">Email
              <input
                id="empleado-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
            <label className="compact-field">Nombre
              <input
                id="empleado-nombre"
                value={nombre}
                onChange={(event) => setNombre(event.target.value)}
                required
              />
            </label>
            <label className="compact-field">Apellido
              <input
                id="empleado-apellido"
                value={apellido}
                onChange={(event) => setApellido(event.target.value)}
                required
              />
            </label>
            <label className="compact-field">DNI
              <input
                id="empleado-dni"
                value={dni}
                onChange={(event) => setDni(event.target.value)}
                maxLength={30}
                required
              />
            </label>
            <label className="compact-field">Fecha de ingreso
              <input
                id="empleado-fecha-ingreso"
                type="date"
                value={fechaIngreso}
                onChange={(event) => setFechaIngreso(event.target.value)}
                required
              />
            </label>
          </div>

          <h3>Jornada semanal — un turno por día</h3>
          <div className="employee-create-grid employee-create-grid-single">
            <label className="compact-field">Tolerancia de llegada (minutos)
              <input
                id="tolerancia"
                type="number"
                min="0"
                max="240"
                value={tolerancia}
                onChange={(event) => setTolerancia(Number(event.target.value))}
                required
              />
            </label>
          </div>
          <fieldset>
            <legend>Copiar horario a varios días</legend>
            <label htmlFor="dia-origen-horario">Copiar horario de</label>
            <select
              id="dia-origen-horario"
              value={diaOrigenHorario ?? ''}
              onChange={(event) => {
                const dia = event.target.value ? Number(event.target.value) : null;
                setDiaOrigenHorario(dia);
                if (dia !== null) {
                  setDiasDestinoHorario((actuales) =>
                    actuales.filter((destino) => destino !== dia),
                  );
                }
              }}
            >
              <option value="">Selecciona un día configurado</option>
              {Object.keys(horarios)
                .map(Number)
                .sort((a, b) => a - b)
                .map((dia) => (
                  <option key={dia} value={dia}>{nombreParaDiaSemana(dia)}</option>
                ))}
            </select>
            <p>Selecciona los días de destino. Si ya tienen horario, se reemplazará.</p>
            <div className="schedule-copy-days">
              {diasSemana
                .filter((dia) => dia.numero !== diaOrigenHorario)
                .map((dia) => (
                  <label key={dia.numero}>
                    <input
                      type="checkbox"
                      checked={diasDestinoHorario.includes(dia.numero)}
                      onChange={(event) =>
                        alternarDiaDestinoHorario(dia.numero, event.target.checked)
                      }
                    />
                    {dia.nombre}
                  </label>
                ))}
            </div>
            <button
              type="button"
              onClick={copiarHorarioSeleccionado}
              disabled={
                diaOrigenHorario === null ||
                !horarios[diaOrigenHorario] ||
                diasDestinoHorario.length === 0
              }
            >
              Aplicar horario a {diasDestinoHorario.length}{' '}
              {diasDestinoHorario.length === 1 ? 'día seleccionado' : 'días seleccionados'}
            </button>
          </fieldset>
          <div className="weekday-grid">
            {diasSemana.map((dia) => {
              const horario = horarios[dia.numero];
              return (
                <fieldset
                  key={dia.numero}
                  className={`weekday-card${horario ? ' weekday-card-active' : ''}`}
                >
                  <label className="weekday-toggle">
                    <input
                      type="checkbox"
                      checked={Boolean(horario)}
                      onChange={(event) => cambiarDia(dia.numero, event.target.checked)}
                    />
                    <span>{dia.nombre}</span>
                    <strong>{horario ? 'Laborable' : 'Descanso'}</strong>
                  </label>
                  {horario && (
                    <div className="weekday-hours">
                      <div className="schedule-field">
                        <label htmlFor={`entrada-${dia.numero}`}>Entrada</label>
                        <input
                          id={`entrada-${dia.numero}`}
                          type="time"
                          value={horario.entrada}
                          onChange={(event) =>
                            cambiarHorario(dia.numero, 'entrada', event.target.value)
                          }
                          required
                        />
                      </div>
                      <div className="schedule-field">
                        <label htmlFor={`salida-${dia.numero}`}>Salida</label>
                        <input
                          id={`salida-${dia.numero}`}
                          type="time"
                          value={horario.salida}
                          onChange={(event) =>
                            cambiarHorario(dia.numero, 'salida', event.target.value)
                          }
                          required
                        />
                      </div>
                      <div className="schedule-field">
                        <label htmlFor={`descanso-${dia.numero}`}>Pausa (min)</label>
                        <input
                          id={`descanso-${dia.numero}`}
                          type="number"
                          min="0"
                          value={horario.descansoMinutos}
                          onChange={(event) =>
                            cambiarHorario(dia.numero, 'descansoMinutos', event.target.value)
                          }
                          required
                        />
                      </div>
                    </div>
                  )}
                </fieldset>
              );
            })}
          </div>

          <h3>Vacaciones del período {periodoVacaciones}</h3>
          <p>
            Los días vigentes se calculan según la antigüedad al 31 de diciembre. Informa los
            días ya tomados en este período.
          </p>
          {fechaIngreso && !fechaIngresoValida && (
            <p role="alert">
              La fecha de ingreso debe estar dentro del período {periodoVacaciones}.
            </p>
          )}
          {errorCalculoVacaciones && <p role="alert">{errorCalculoVacaciones}</p>}
          {requiereCalculoProporcional && (
            <>
              <label htmlFor="dias-efectivamente-trabajados">
                Días efectivamente trabajados en {periodoVacaciones}
              </label>
              <input
                id="dias-efectivamente-trabajados"
                type="number"
                min="0"
                step="1"
                value={diasEfectivamenteTrabajados ?? ''}
                onChange={(event) => {
                  const value = event.target.value;
                  setDiasEfectivamenteTrabajados(value === '' ? null : Number(value));
                }}
                required
              />
              <p>Se computa 1 día de vacaciones cada 20 días efectivamente trabajados.</p>
            </>
          )}
          <div className="vacation-summary">
            <span>Días vigentes calculados</span>
            <strong>{diasVigentesCalculados}</strong>
            <span>Disponibles luego de los días tomados</span>
            <strong>{Math.max(0, diasVigentesCalculados - diasVacacionesTomados)}</strong>
          </div>
          <label htmlFor="dias-vacaciones-tomados">Días ya tomados en {periodoVacaciones}</label>
          <input
            id="dias-vacaciones-tomados"
            type="number"
            min="0"
            max={diasVigentesCalculados}
            step="1"
            value={diasVacacionesTomados}
            onChange={(event) => setDiasVacacionesTomados(Number(event.target.value))}
            required
          />
          {diasVacacionesTomados > diasVigentesCalculados && (
            <p role="alert">Los días tomados no pueden superar los días vigentes calculados.</p>
          )}

          <label htmlFor="politica-remota">Modalidad remota</label>
          <select
            id="politica-remota"
            value={politicaRemota}
            onChange={(event) => setPoliticaRemota(event.target.value)}
          >
            <option value="SOLO_PRESENCIAL">Solo presencial</option>
            <option value="HIBRIDO">Híbrido</option>
            <option value="REMOTO_PERMANENTE">Remoto permanente</option>
          </select>
          <label>
            <input
              type="checkbox"
              checked={permiteExtrasRemotas}
              onChange={(event) => setPermiteExtrasRemotas(event.target.checked)}
            />
            Permitir horas extra remotas
          </label>

          <label htmlFor="punto-permitido-alta">Punto de fichaje asignado</label>
          <select
            id="punto-permitido-alta"
            value={puntoAltaId}
            onChange={(event) => setPuntoAltaId(event.target.value)}
            required
          >
            <option value="">Selecciona un punto activo</option>
            {puntos
              .filter(
                (punto) =>
                  punto.activo &&
                  locaciones.some(
                    (locacion) => locacion.id === punto.locacion_id && locacion.activa,
                  ),
              )
              .map((punto) => (
                <option key={punto.id} value={punto.id}>
                  {locaciones.find((locacion) => locacion.id === punto.locacion_id)?.nombre}
                  {' — '}
                  {punto.nombre}
                </option>
              ))}
          </select>
          {puntos.filter((punto) => punto.activo).length === 0 && (
            <p>Primero crea un punto de fichaje activo.</p>
          )}

          <button type="submit" disabled={cargando}>
            {cargando ? 'Creando empleado...' : 'Crear empleado e invitar'}
          </button>
        </form>
        {mensaje && <p role="status">{mensaje}</p>}
        {error && <p role="alert">{error}</p>}
      </section>
      )}

      {(soloAccesos || vistaEmpleado === 'modificar') && (
      <section className="card">
        <h2>{soloAccesos ? 'Accesos por empleado' : 'Modificar empleados'}</h2>
        {soloAccesos && (
          <p>Asigna exactamente un punto activo a cada empleado. El servidor rechazará fichajes desde otros puntos.</p>
        )}
        <button
          type="button"
          onClick={() => void cargarEmpleados()}
          disabled={cargandoLista}
        >
          Actualizar lista y locaciones
        </button>
        {cargandoLista ? (
          <p>Cargando empleados...</p>
        ) : perfiles.length === 0 ? (
          <p>Todavía no hay empleados cargados.</p>
        ) : (
          <ul>
            {perfiles.map((perfil) => {
              const empleado = empleadoPorId.get(perfil.id);
              const jornada = empleado?.jornada_id
                ? jornadaPorId.get(empleado.jornada_id)
                : undefined;
              return (
                <li key={perfil.id} className="employee-list-item">
                  <details className="employee-record">
                    <summary>
                      <strong>{perfil.apellido}, {perfil.nombre}</strong>
                      <span>{perfil.estado}</span>
                      {jornada && <span>{jornada.horas_semanales ?? 0} h/semana</span>}
                      {empleado?.vacaciones && (
                        <span>
                          Vacaciones {empleado.vacaciones.periodo ?? periodoVacaciones}:{' '}
                          {empleado.vacaciones.dias_gozados ?? 0}/
                          {empleado.vacaciones.dias_vigentes ?? 0} tomadas
                        </span>
                      )}
                    </summary>
                    <div className="employee-record-content">
                      {!soloAccesos && empleado && jornada ? (
                        <EmpleadoEditor
                          key={perfil.id}
                          perfil={perfil}
                          empleado={empleado}
                          jornada={jornada}
                          hijos={hijosPorEmpleado.get(perfil.id) ?? []}
                          onSaved={cargarEmpleados}
                        />
                      ) : !soloAccesos && (
                        <p role="alert">No se pudo cargar la jornada de este empleado.</p>
                      )}
                      {soloAccesos && empleado && (
                        <fieldset className="employee-location-access">
                          <legend>Punto de fichaje asignado</legend>
                          <label htmlFor={`punto-empleado-${empleado.id}`}>
                            Punto permitido
                          </label>
                          <select
                            id={`punto-empleado-${empleado.id}`}
                            value={accesosEmpleados[empleado.id] ?? ''}
                            onChange={(event) =>
                              setAccesosEmpleados((actuales) => ({
                                ...actuales,
                                [empleado.id]: event.target.value,
                              }))
                            }
                          >
                            <option value="">Selecciona un punto activo</option>
                            {puntos
                              .filter(
                                (punto) =>
                                  punto.activo &&
                                  locaciones.some(
                                    (locacion) =>
                                      locacion.id === punto.locacion_id && locacion.activa,
                                  ),
                              )
                              .map((punto) => (
                                <option key={punto.id} value={punto.id}>
                                  {locaciones.find(
                                    (locacion) => locacion.id === punto.locacion_id,
                                  )?.nombre}
                                  {' — '}
                                  {punto.nombre}
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            disabled={cargando}
                            onClick={() => void guardarAccesoEmpleado(empleado.id)}
                          >
                            Guardar punto permitido
                          </button>
                        </fieldset>
                      )}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
        {mensaje && <p role="status">{mensaje}</p>}
        {error && <p role="alert">{error}</p>}
      </section>
      )}
    </>
  );
}
