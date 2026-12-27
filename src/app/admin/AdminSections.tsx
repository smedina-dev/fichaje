'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { crearClienteSupabaseNavegador } from '@/lib/supabase/client';
import { EmpleadosPanel } from './EmpleadosPanel';
import { LocacionesPanel } from './LocacionesPanel';

type SeccionAdmin = 'empleados' | 'locaciones' | 'resumenes';

type PerfilResumen = {
  id: string;
  nombre: string;
  apellido: string;
  estado: string;
};

type EmpleadoResumen = {
  id: string;
  jornada_id: string | null;
  politica_remota: string;
  vacaciones: {
    periodo?: number;
    dias_vigentes?: number;
    dias_gozados?: number;
  } | null;
};

type JornadaResumen = {
  id: string;
  horas_semanales: number | null;
};

const secciones: { id: SeccionAdmin; titulo: string; detalle: string }[] = [
  { id: 'empleados', titulo: 'Empleados', detalle: 'Altas y modificaciones' },
  { id: 'locaciones', titulo: 'Locaciones y accesos', detalle: 'Puntos QR y permisos' },
  { id: 'resumenes', titulo: 'Resúmenes', detalle: 'Dotación y horas planificadas' },
];

function etiquetaEstado(estado: string) {
  if (estado === 'ACTIVO') return 'Activo';
  if (estado === 'INACTIVO') return 'Inactivo';
  if (estado === 'LICENCIA') return 'Licencia';
  return estado;
}

function etiquetaModalidad(modalidad: string | undefined) {
  if (modalidad === 'SOLO_PRESENCIAL') return 'Presencial';
  if (modalidad === 'HIBRIDO') return 'Híbrido';
  if (modalidad === 'REMOTO_PERMANENTE') return 'Remoto';
  return '—';
}

export function AdminSections() {
  const [seccion, setSeccion] = useState<SeccionAdmin>('empleados');

  return (
    <section className="admin-workspace">
      <div className="admin-section-tabs" role="tablist" aria-label="Secciones de administración">
        {secciones.map((item) => (
          <button
            key={item.id}
            id={`admin-tab-${item.id}`}
            className={`admin-section-tab${seccion === item.id ? ' admin-section-tab-active' : ''}`}
            type="button"
            role="tab"
            aria-selected={seccion === item.id}
            aria-controls="admin-section-panel"
            onClick={() => setSeccion(item.id)}
          >
            <strong>{item.titulo}</strong>
            <span>{item.detalle}</span>
          </button>
        ))}
      </div>

      <div
        id="admin-section-panel"
        className="admin-section-panel"
        role="tabpanel"
        aria-labelledby={`admin-tab-${seccion}`}
      >
        {seccion === 'empleados' && <EmpleadosPanel />}
        {seccion === 'locaciones' && (
          <>
            <LocacionesPanel />
            <EmpleadosPanel soloAccesos />
          </>
        )}
        {seccion === 'resumenes' && <ResumenPanel />}
      </div>
    </section>
  );
}

function ResumenPanel() {
  const supabase = useMemo(() => crearClienteSupabaseNavegador(), []);
  const [perfiles, setPerfiles] = useState<PerfilResumen[]>([]);
  const [empleados, setEmpleados] = useState<EmpleadoResumen[]>([]);
  const [jornadas, setJornadas] = useState<JornadaResumen[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  const cargarResumen = useCallback(async () => {
    setCargando(true);
    setError('');
    const [perfilesResult, empleadosResult, jornadasResult] = await Promise.all([
      supabase
        .from('profiles')
        .select('id,nombre,apellido,estado')
        .eq('rol', 'EMPLEADO')
        .order('apellido'),
      supabase
        .from('empleados')
        .select('id,jornada_id,politica_remota,vacaciones'),
      supabase.from('jornadas').select('id,horas_semanales'),
    ]);
    const queryError =
      perfilesResult.error ?? empleadosResult.error ?? jornadasResult.error;
    if (queryError) {
      setError(`No se pudo cargar el resumen: ${queryError.message}`);
    } else {
      setPerfiles(perfilesResult.data ?? []);
      setEmpleados(empleadosResult.data ?? []);
      setJornadas(jornadasResult.data ?? []);
    }
    setCargando(false);
  }, [supabase]);

  useEffect(() => {
    void cargarResumen();
  }, [cargarResumen]);

  const empleadosPorId = new Map(empleados.map((empleado) => [empleado.id, empleado]));
  const jornadasPorId = new Map(jornadas.map((jornada) => [jornada.id, jornada]));
  const activos = perfiles.filter((perfil) => perfil.estado === 'ACTIVO');
  const licencias = perfiles.filter((perfil) => perfil.estado === 'LICENCIA');
  const inactivos = perfiles.filter((perfil) => perfil.estado === 'INACTIVO');
  const horasSemanalesActivos = activos.reduce((total, perfil) => {
    const empleado = empleadosPorId.get(perfil.id);
    const jornada = empleado?.jornada_id
      ? jornadasPorId.get(empleado.jornada_id)
      : undefined;
    return total + (jornada?.horas_semanales ?? 0);
  }, 0);
  const vacacionesDisponibles = perfiles.reduce((total, perfil) => {
    const vacaciones = empleadosPorId.get(perfil.id)?.vacaciones;
    return total + Math.max(
      0,
      (vacaciones?.dias_vigentes ?? 0) - (vacaciones?.dias_gozados ?? 0),
    );
  }, 0);

  return (
    <section className="card admin-summary">
      <div className="admin-summary-heading">
        <div>
          <h2>Resumen de empleados</h2>
          <p>Horas de jornada planificadas; no representan horas efectivamente fichadas.</p>
        </div>
        <button
          className="button-secondary"
          type="button"
          onClick={() => void cargarResumen()}
          disabled={cargando}
        >
          Actualizar
        </button>
      </div>
      {cargando ? (
        <p>Cargando resumen...</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : (
        <>
          <div className="admin-summary-cards">
            <article className="admin-summary-card">
              <span>Empleados</span>
              <strong>{perfiles.length}</strong>
            </article>
            <article className="admin-summary-card">
              <span>Activos</span>
              <strong>{activos.length}</strong>
            </article>
            <article className="admin-summary-card">
              <span>En licencia</span>
              <strong>{licencias.length}</strong>
            </article>
            <article className="admin-summary-card">
              <span>Inactivos</span>
              <strong>{inactivos.length}</strong>
            </article>
            <article className="admin-summary-card">
              <span>Horas planificadas / semana</span>
              <strong>{horasSemanalesActivos.toFixed(2)}</strong>
            </article>
            <article className="admin-summary-card">
              <span>Vacaciones disponibles</span>
              <strong>{vacacionesDisponibles}</strong>
              <small>días acumulados en las fichas</small>
            </article>
          </div>

          {perfiles.length === 0 ? (
            <p>Todavía no hay empleados cargados.</p>
          ) : (
            <div className="admin-summary-table-wrap">
              <table className="admin-summary-table">
                <thead>
                  <tr>
                    <th>Empleado</th>
                    <th>Estado</th>
                    <th>Modalidad</th>
                    <th>Horas / semana</th>
                    <th>Vacaciones disponibles</th>
                  </tr>
                </thead>
                <tbody>
                  {perfiles.map((perfil) => {
                    const empleado = empleadosPorId.get(perfil.id);
                    const jornada = empleado?.jornada_id
                      ? jornadasPorId.get(empleado.jornada_id)
                      : undefined;
                    const vacaciones = empleado?.vacaciones;
                    const disponibles = Math.max(
                      0,
                      (vacaciones?.dias_vigentes ?? 0) - (vacaciones?.dias_gozados ?? 0),
                    );
                    return (
                      <tr key={perfil.id}>
                        <td>{perfil.apellido}, {perfil.nombre}</td>
                        <td>{etiquetaEstado(perfil.estado)}</td>
                        <td>{etiquetaModalidad(empleado?.politica_remota)}</td>
                        <td>{jornada?.horas_semanales?.toFixed(2) ?? '—'}</td>
                        <td>
                          {disponibles}
                          {vacaciones?.periodo ? ` días · ${vacaciones.periodo}` : ' días'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
