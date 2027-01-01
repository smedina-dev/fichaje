'use client';

import { useState, type FormEvent } from 'react';
import { anioActualArgentina } from '@/domain/CalculadoraVacaciones';

const diasSemana = [
  { numero: 1, nombre: 'Lunes' },
  { numero: 2, nombre: 'Martes' },
  { numero: 3, nombre: 'Miércoles' },
  { numero: 4, nombre: 'Jueves' },
  { numero: 5, nombre: 'Viernes' },
  { numero: 6, nombre: 'Sábado' },
  { numero: 7, nombre: 'Domingo' },
];

const estadosCiviles = [
  { value: 'SOLTERO', label: 'Soltero/a' },
  { value: 'CASADO', label: 'Casado/a' },
  { value: 'DIVORCIADO', label: 'Divorciado/a' },
  { value: 'SEPARADO', label: 'Separado/a' },
  { value: 'VIUDO', label: 'Viudo/a' },
  { value: 'UNION_CONVIVENCIAL', label: 'Unión convivencial' },
  { value: 'OTRO', label: 'Otro' },
];

type HorarioForm = {
  entrada: string;
  salida: string;
  descansoMinutos: number;
};

export type PerfilEmpleado = {
  id: string;
  nombre: string;
  apellido: string;
  dni: string | null;
  domicilio_real: string | null;
  telefono: string | null;
  estado_civil: string | null;
  estado: string;
  fecha_ingreso: string | null;
};

export type EmpleadoConfig = {
  id: string;
  jornada_id: string | null;
  politica_remota: string;
  permite_extras_remotas: boolean;
  vacaciones: {
    periodo?: number;
    dias_vigentes?: number;
    dias_gozados?: number;
    dias_por_vencer?: number;
    dias_efectivamente_trabajados?: number | null;
  } | null;
  regla_puntos: {
    locaciones?: string[];
    puntos?: string[];
    modo?: string;
  } | null;
};

export type JornadaEmpleado = {
  id: string;
  horas_semanales: number | null;
  dias_laborables: number[];
  tolerancia_llegada_minutos: number | null;
  horario_ingreso: string | null;
  horario_salida: string | null;
  configuracion: unknown;
};

export type HijoEmpleado = {
  id: string;
  empleado_id: string;
  nombre: string;
  fecha_nacimiento: string;
};

type LocacionPunto = {
  id: string;
  nombre: string;
  activa: boolean;
};

type PuntoEmpleado = {
  id: string;
  locacion_id: string;
  nombre: string;
  activo: boolean;
};

type HijoForm = {
  clave: string;
  nombre: string;
  fecha_nacimiento: string;
};

type Props = {
  perfil: PerfilEmpleado;
  empleado: EmpleadoConfig;
  jornada: JornadaEmpleado;
  hijos: HijoEmpleado[];
  locaciones: LocacionPunto[];
  puntos: PuntoEmpleado[];
  onSaved: () => Promise<void>;
};

function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function horaCorta(value: string | null) {
  return value?.slice(0, 5) ?? '';
}

function leerHorarios(jornada: JornadaEmpleado) {
  const configuracion = esObjeto(jornada.configuracion) ? jornada.configuracion : {};
  const guardados = configuracion.horarios_semanales;
  if (Array.isArray(guardados)) {
    const resultado: Record<number, HorarioForm> = {};
    for (const value of guardados) {
      if (!esObjeto(value) || typeof value.dia_semana !== 'number') continue;
      const entrada = typeof value.hora_ingreso === 'string' ? horaCorta(value.hora_ingreso) : '';
      const salida = typeof value.hora_salida === 'string' ? horaCorta(value.hora_salida) : '';
      if (!entrada || !salida) continue;
      resultado[value.dia_semana] = {
        entrada,
        salida,
        descansoMinutos:
          typeof value.descanso_minutos === 'number' ? value.descanso_minutos : 0,
      };
    }
    if (Object.keys(resultado).length > 0) return resultado;
  }

  const resultado: Record<number, HorarioForm> = {};
  for (const dia of jornada.dias_laborables ?? []) {
    resultado[dia] = {
      entrada: horaCorta(jornada.horario_ingreso),
      salida: horaCorta(jornada.horario_salida),
      descansoMinutos: 0,
    };
  }
  return resultado;
}

function valorEntero(value: number | null | undefined, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function EmpleadoEditor({
  perfil,
  empleado,
  jornada,
  hijos,
  locaciones,
  puntos,
  onSaved,
}: Props) {
  const [nombre, setNombre] = useState(perfil.nombre);
  const [apellido, setApellido] = useState(perfil.apellido);
  const [dni, setDni] = useState(perfil.dni ?? '');
  const [domicilio, setDomicilio] = useState(perfil.domicilio_real ?? '');
  const [telefono, setTelefono] = useState(perfil.telefono ?? '');
  const [estadoCivil, setEstadoCivil] = useState(perfil.estado_civil ?? '');
  const [estado, setEstado] = useState(perfil.estado);
  const [fechaIngreso, setFechaIngreso] = useState(perfil.fecha_ingreso ?? '');
  const [politicaRemota, setPoliticaRemota] = useState(empleado.politica_remota);
  const [permiteExtrasRemotas, setPermiteExtrasRemotas] = useState(
    empleado.permite_extras_remotas,
  );
  const [puntosPermitidosIds, setPuntosPermitidosIds] = useState<string[]>(() =>
    [...new Set(empleado.regla_puntos?.puntos ?? [])],
  );
  const [tolerancia, setTolerancia] = useState(
    valorEntero(jornada.tolerancia_llegada_minutos),
  );
  const [horarios, setHorarios] = useState<Record<number, HorarioForm>>(() =>
    leerHorarios(jornada),
  );
  const [diaOrigen, setDiaOrigen] = useState<number | ''>('');
  const [diasDestino, setDiasDestino] = useState<number[]>([]);
  const [periodo, setPeriodo] = useState(
    valorEntero(empleado.vacaciones?.periodo, anioActualArgentina()),
  );
  const [diasVigentes, setDiasVigentes] = useState(
    valorEntero(empleado.vacaciones?.dias_vigentes),
  );
  const [diasGozados, setDiasGozados] = useState(
    valorEntero(empleado.vacaciones?.dias_gozados),
  );
  const [diasPorVencer, setDiasPorVencer] = useState(
    valorEntero(empleado.vacaciones?.dias_por_vencer),
  );
  const [listaHijos, setListaHijos] = useState<HijoForm[]>(() =>
    hijos.map((hijo) => ({
      clave: hijo.id,
      nombre: hijo.nombre,
      fecha_nacimiento: hijo.fecha_nacimiento,
    })),
  );
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');

  function cambiarHorario(dia: number, campo: keyof HorarioForm, valor: string) {
    setHorarios((actuales) => ({
      ...actuales,
      [dia]: {
        ...actuales[dia],
        [campo]: campo === 'descansoMinutos' ? Number(valor) : valor,
      },
    }));
  }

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
  }

  function copiarHorario() {
    const origen = typeof diaOrigen === 'number' ? horarios[diaOrigen] : undefined;
    if (!origen || diasDestino.length === 0) return;
    setHorarios((actuales) => {
      const nuevos = { ...actuales };
      diasDestino.forEach((dia) => {
        nuevos[dia] = { ...origen };
      });
      return nuevos;
    });
    setDiasDestino([]);
  }

  function actualizarHijo(clave: string, campo: keyof Omit<HijoForm, 'clave'>, valor: string) {
    setListaHijos((actuales) =>
      actuales.map((hijo) => hijo.clave === clave ? { ...hijo, [campo]: valor } : hijo),
    );
  }

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setGuardando(true);
    setError('');
    setMensaje('');

    const horariosSemanales = Object.entries(horarios)
      .map(([dia, horario]) => ({
        dia_semana: Number(dia),
        hora_ingreso: horario.entrada,
        hora_salida: horario.salida,
        descanso_minutos: horario.descansoMinutos,
      }))
      .sort((a, b) => a.dia_semana - b.dia_semana);
    if (horariosSemanales.length === 0) {
      setError('Configura al menos un día de trabajo.');
      setGuardando(false);
      return;
    }
    if (diasGozados > diasVigentes || diasPorVencer > diasVigentes) {
      setError('Los días tomados y por vencer no pueden superar los días vigentes.');
      setGuardando(false);
      return;
    }
    const puntosSeleccionados = puntosPermitidosIds.map((id) =>
      puntos.find((punto) => punto.id === id),
    );
    if (
      puntosPermitidosIds.length === 0 ||
      puntosSeleccionados.some(
        (punto) =>
          !punto ||
          !punto.activo ||
          !locaciones.some(
            (locacion) => locacion.id === punto.locacion_id && locacion.activa,
          ),
      )
    ) {
      setError('Asigna al empleado al menos un punto activo y quita los puntos inactivos.');
      setGuardando(false);
      return;
    }

    try {
      const response = await fetch('/api/admin/empleados', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: perfil.id,
          perfil: {
            nombre,
            apellido,
            dni: dni.trim() || null,
            domicilio_real: domicilio.trim() || null,
            telefono: telefono.trim() || null,
            estado_civil: estadoCivil || null,
            estado,
            fecha_ingreso: fechaIngreso,
          },
          empleado: {
            politica_remota: politicaRemota,
            permite_extras_remotas: permiteExtrasRemotas,
            puntos_permitidos_ids: puntosPermitidosIds,
            vacaciones: {
              periodo,
              dias_vigentes: diasVigentes,
              dias_gozados: diasGozados,
              dias_por_vencer: diasPorVencer,
              dias_efectivamente_trabajados:
                empleado.vacaciones?.dias_efectivamente_trabajados ?? null,
            },
          },
          jornada: {
            tolerancia_llegada_minutos: tolerancia,
            horarios_semanales: horariosSemanales,
          },
          hijos: listaHijos.map(({ nombre: nombreHijo, fecha_nacimiento }) => ({
            nombre: nombreHijo,
            fecha_nacimiento,
          })),
        }),
      });
      const resultado: unknown = await response.json();
      const mensajeRespuesta =
        esObjeto(resultado) && typeof resultado.mensaje === 'string'
          ? resultado.mensaje
          : undefined;
      const errorRespuesta =
        esObjeto(resultado) && typeof resultado.error === 'string'
          ? resultado.error
          : undefined;
      if (!response.ok) {
        setError(errorRespuesta ?? 'No se pudo actualizar el empleado.');
        return;
      }

      setMensaje(mensajeRespuesta ?? 'Empleado actualizado.');
      await onSaved();
    } catch {
      setError('No se pudo completar la solicitud. Verifica la conexión e intenta nuevamente.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form className="employee-edit-form" onSubmit={guardar}>
      <section className="employee-edit-section">
        <h3>Datos personales y legajo</h3>
        <div className="employee-edit-grid">
          <label className="compact-field">Nombre
            <input value={nombre} onChange={(event) => setNombre(event.target.value)} required maxLength={100} />
          </label>
          <label className="compact-field">Apellido
            <input value={apellido} onChange={(event) => setApellido(event.target.value)} required maxLength={100} />
          </label>
          <label className="compact-field">DNI / N.º de legajo
            <input value={dni} onChange={(event) => setDni(event.target.value)} maxLength={30} required />
          </label>
          <label className="compact-field">Fecha de ingreso
            <input type="date" value={fechaIngreso} onChange={(event) => setFechaIngreso(event.target.value)} required />
          </label>
          <label className="compact-field">Teléfono
            <input type="tel" value={telefono} onChange={(event) => setTelefono(event.target.value)} maxLength={30} />
          </label>
          <label className="compact-field">Estado civil
            <select value={estadoCivil} onChange={(event) => setEstadoCivil(event.target.value)}>
              <option value="">Sin especificar</option>
              {estadosCiviles.map((opcion) => (
                <option key={opcion.value} value={opcion.value}>{opcion.label}</option>
              ))}
            </select>
          </label>
          <label className="compact-field employee-edit-wide">Domicilio
            <input value={domicilio} onChange={(event) => setDomicilio(event.target.value)} maxLength={300} />
          </label>
          <label className="compact-field">Estado
            <select value={estado} onChange={(event) => setEstado(event.target.value)}>
              <option value="ACTIVO">Activo</option>
              <option value="INACTIVO">Inactivo</option>
              <option value="LICENCIA">Licencia</option>
            </select>
          </label>
        </div>
      </section>

      <section className="employee-edit-section">
        <h3>Grupo familiar</h3>
        {listaHijos.map((hijo, indice) => (
          <div className="employee-child-row" key={hijo.clave}>
            <label className="compact-field">Nombre
              <input
                value={hijo.nombre}
                onChange={(event) => actualizarHijo(hijo.clave, 'nombre', event.target.value)}
                maxLength={100}
                required
              />
            </label>
            <label className="compact-field">Fecha de nacimiento
              <input
                type="date"
                value={hijo.fecha_nacimiento}
                onChange={(event) => actualizarHijo(hijo.clave, 'fecha_nacimiento', event.target.value)}
                required
              />
            </label>
            <button
              className="button-secondary employee-remove-child"
              type="button"
              onClick={() => setListaHijos((actuales) => actuales.filter((item) => item.clave !== hijo.clave))}
              aria-label={`Quitar hijo ${indice + 1}`}
            >
              Quitar
            </button>
          </div>
        ))}
        <button
          className="button-secondary employee-add-child"
          type="button"
          disabled={listaHijos.length >= 50}
          onClick={() =>
            setListaHijos((actuales) => [
              ...actuales,
              { clave: crypto.randomUUID(), nombre: '', fecha_nacimiento: '' },
            ])
          }
        >
          Agregar hijo
        </button>
      </section>

      <section className="employee-edit-section">
        <h3>Puntos de fichaje habilitados</h3>
        <p>
          El empleado podrá iniciar y terminar su jornada en cualquiera de los puntos marcados,
          por ejemplo comenzar en el local y finalizar en el galpón.
        </p>
        <div className="schedule-copy-days">
          {puntos.map((punto) => {
            const locacion = locaciones.find((item) => item.id === punto.locacion_id);
            const puntoActivo = punto.activo && Boolean(locacion?.activa);
            const seleccionado = puntosPermitidosIds.includes(punto.id);
            return (
              <label key={punto.id}>
                <input
                  type="checkbox"
                  checked={seleccionado}
                  disabled={!puntoActivo && !seleccionado}
                  onChange={(event) =>
                    setPuntosPermitidosIds((actuales) =>
                      event.target.checked
                        ? [...new Set([...actuales, punto.id])]
                        : actuales.filter((id) => id !== punto.id),
                    )
                  }
                />
                {locacion?.nombre ?? 'Locación desconocida'}
                {' — '}
                {punto.nombre}
                {!puntoActivo && ' (inactivo)'}
              </label>
            );
          })}
        </div>
        {puntos.length === 0 && <p>No hay puntos de fichaje cargados.</p>}
      </section>

      <section className="employee-edit-section">
        <h3>Jornada y modalidad</h3>
        <div className="employee-edit-grid employee-edit-grid-small">
          <label className="compact-field">Modalidad
            <select value={politicaRemota} onChange={(event) => setPoliticaRemota(event.target.value)}>
              <option value="SOLO_PRESENCIAL">Solo presencial</option>
              <option value="HIBRIDO">Híbrido</option>
              <option value="REMOTO_PERMANENTE">Remoto permanente</option>
            </select>
          </label>
          <label className="compact-field">Tolerancia (min)
            <input
              type="number"
              min="0"
              max="240"
              value={tolerancia}
              onChange={(event) => setTolerancia(Number(event.target.value))}
              required
            />
          </label>
          <label className="employee-inline-check">
            <input
              type="checkbox"
              checked={permiteExtrasRemotas}
              onChange={(event) => setPermiteExtrasRemotas(event.target.checked)}
            />
            Permitir horas extra remotas
          </label>
        </div>

        <div className="employee-schedule-copy">
          <label className="compact-field">Copiar horario de
            <select
              value={diaOrigen}
              onChange={(event) => setDiaOrigen(event.target.value ? Number(event.target.value) : '')}
            >
              <option value="">Seleccionar día</option>
              {Object.keys(horarios).map(Number).sort((a, b) => a - b).map((dia) => (
                <option key={dia} value={dia}>
                  {diasSemana.find((item) => item.numero === dia)?.nombre}
                </option>
              ))}
            </select>
          </label>
          <div className="schedule-copy-days">
            {diasSemana
              .filter((dia) => dia.numero !== diaOrigen)
              .map((dia) => (
                <label key={dia.numero}>
                  <input
                    type="checkbox"
                    checked={diasDestino.includes(dia.numero)}
                    onChange={(event) =>
                      setDiasDestino((actuales) =>
                        event.target.checked
                          ? [...new Set([...actuales, dia.numero])]
                          : actuales.filter((item) => item !== dia.numero),
                      )
                    }
                  />
                  {dia.nombre}
                </label>
              ))}
          </div>
          <button
            className="button-secondary"
            type="button"
            disabled={typeof diaOrigen !== 'number' || diasDestino.length === 0}
            onClick={copiarHorario}
          >
            Copiar a días seleccionados
          </button>
        </div>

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
                    <label className="schedule-field">Entrada
                      <input
                        type="time"
                        value={horario.entrada}
                        onChange={(event) => cambiarHorario(dia.numero, 'entrada', event.target.value)}
                        required
                      />
                    </label>
                    <label className="schedule-field">Salida
                      <input
                        type="time"
                        value={horario.salida}
                        onChange={(event) => cambiarHorario(dia.numero, 'salida', event.target.value)}
                        required
                      />
                    </label>
                    <label className="schedule-field">Pausa (min)
                      <input
                        type="number"
                        min="0"
                        value={horario.descansoMinutos}
                        onChange={(event) =>
                          cambiarHorario(dia.numero, 'descansoMinutos', event.target.value)
                        }
                        required
                      />
                    </label>
                  </div>
                )}
              </fieldset>
            );
          })}
        </div>
      </section>

      <section className="employee-edit-section">
        <h3>Vacaciones</h3>
        <p>Saldo manual del período seleccionado. Los días tomados deben quedar dentro de los vigentes.</p>
        <div className="employee-edit-grid employee-edit-grid-small employee-vacation-grid">
          <label className="compact-field">Período
            <input
              type="number"
              min="2000"
              max="2100"
              value={periodo}
              onChange={(event) => setPeriodo(Number(event.target.value))}
              required
            />
          </label>
          <label className="compact-field">Días vigentes
            <input
              type="number"
              min="0"
              max="365"
              value={diasVigentes}
              onChange={(event) => setDiasVigentes(Number(event.target.value))}
              required
            />
          </label>
          <label className="compact-field">Días tomados
            <input
              type="number"
              min="0"
              max={diasVigentes}
              value={diasGozados}
              onChange={(event) => setDiasGozados(Number(event.target.value))}
              required
            />
          </label>
          <label className="compact-field">Por vencer
            <input
              type="number"
              min="0"
              max={diasVigentes}
              value={diasPorVencer}
              onChange={(event) => setDiasPorVencer(Number(event.target.value))}
              required
            />
          </label>
        </div>
      </section>

      <div className="employee-edit-actions">
        <button type="submit" disabled={guardando}>
          {guardando ? 'Guardando...' : 'Guardar cambios'}
        </button>
        {mensaje && <p role="status">{mensaje}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </form>
  );
}
