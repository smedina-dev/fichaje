'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { crearClienteSupabaseNavegador } from '@/lib/supabase/client';

type Locacion = {
  id: string;
  nombre: string;
  activa: boolean;
};

type PuntoChequeo = {
  id: string;
  locacion_id: string;
  nombre: string;
  activo: boolean;
  qr_vigencia_segundos: number;
};

type LocacionDraft = {
  nombre: string;
  activa: boolean;
};

type PuntoDraft = {
  locacion_id: string;
  nombre: string;
  activo: boolean;
  qr_vigencia_segundos: number;
};

function objetoDesde<T extends { id: string }>(
  rows: T[],
  crearDraft: (row: T) => Omit<T, 'id'>,
): Record<string, Omit<T, 'id'>> {
  return Object.fromEntries(rows.map((row) => [row.id, crearDraft(row)]));
}

export function LocacionesPanel() {
  const supabase = useMemo(() => crearClienteSupabaseNavegador(), []);
  const [locaciones, setLocaciones] = useState<Locacion[]>([]);
  const [puntos, setPuntos] = useState<PuntoChequeo[]>([]);
  const [locacionesDraft, setLocacionesDraft] = useState<Record<string, LocacionDraft>>({});
  const [puntosDraft, setPuntosDraft] = useState<Record<string, PuntoDraft>>({});
  const [nuevoNombreLocacion, setNuevoNombreLocacion] = useState('');
  const [nuevaLocacionId, setNuevaLocacionId] = useState('');
  const [nuevoNombrePunto, setNuevoNombrePunto] = useState('');
  const [nuevaVigencia, setNuevaVigencia] = useState(45);
  const [cargando, setCargando] = useState(false);
  const [cargandoLista, setCargandoLista] = useState(true);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');

  const cargar = useCallback(async () => {
    setCargandoLista(true);
    setError('');
    const [locacionesResult, puntosResult] = await Promise.all([
      supabase
        .from('locaciones')
        .select('id,nombre,activa')
        .order('nombre'),
      supabase
        .from('puntos_chequeo')
        .select('id,locacion_id,nombre,activo,qr_vigencia_segundos')
        .order('nombre'),
    ]);

    const queryError = locacionesResult.error ?? puntosResult.error;
    if (queryError) {
      setError(`No se pudieron cargar las locaciones y puntos: ${queryError.message}`);
    } else {
      const locacionesData = locacionesResult.data ?? [];
      const puntosData = puntosResult.data ?? [];
      setLocaciones(locacionesData);
      setPuntos(puntosData);
      setLocacionesDraft(
        objetoDesde(locacionesData, ({ nombre, activa }) => ({ nombre, activa })),
      );
      setPuntosDraft(
        objetoDesde(puntosData, ({ locacion_id, nombre, activo, qr_vigencia_segundos }) => ({
          locacion_id,
          nombre,
          activo,
          qr_vigencia_segundos,
        })),
      );
      if (!nuevaLocacionId && locacionesData[0]) {
        setNuevaLocacionId(locacionesData[0].id);
      }
    }
    setCargandoLista(false);
  }, [nuevaLocacionId, supabase]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function crearLocacion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCargando(true);
    setError('');
    setMensaje('');
    const nombre = nuevoNombreLocacion.trim();
    const { data, error: insertError } = await supabase
      .from('locaciones')
      .insert({ nombre })
      .select('id')
      .single();

    if (insertError || !data) {
      setError(`No se pudo crear la locación: ${insertError?.message ?? 'respuesta vacía'}`);
    } else {
      setNuevoNombreLocacion('');
      setNuevaLocacionId(data.id);
      setMensaje('Locación creada.');
      await cargar();
    }
    setCargando(false);
  }

  async function guardarLocacion(id: string) {
    const draft = locacionesDraft[id];
    if (!draft?.nombre.trim()) {
      setError('El nombre de la locación no puede quedar vacío.');
      return;
    }
    setCargando(true);
    setError('');
    setMensaje('');
    const { error: updateError } = await supabase
      .from('locaciones')
      .update({ nombre: draft.nombre.trim(), activa: draft.activa })
      .eq('id', id);

    if (updateError) {
      setError(`No se pudo guardar la locación: ${updateError.message}`);
    } else {
      setMensaje('Locación actualizada.');
      await cargar();
    }
    setCargando(false);
  }

  async function crearPunto(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCargando(true);
    setError('');
    setMensaje('');
    const { error: insertError } = await supabase.from('puntos_chequeo').insert({
      locacion_id: nuevaLocacionId,
      nombre: nuevoNombrePunto.trim(),
      qr_vigencia_segundos: nuevaVigencia,
    });

    if (insertError) {
      setError(`No se pudo crear el punto: ${insertError.message}`);
    } else {
      setNuevoNombrePunto('');
      setNuevaVigencia(45);
      setMensaje('Punto de chequeo creado.');
      await cargar();
    }
    setCargando(false);
  }

  async function guardarPunto(id: string) {
    const draft = puntosDraft[id];
    if (!draft?.nombre.trim()) {
      setError('El nombre del punto no puede quedar vacío.');
      return;
    }
    setCargando(true);
    setError('');
    setMensaje('');
    const { error: updateError } = await supabase
      .from('puntos_chequeo')
      .update({
        locacion_id: draft.locacion_id,
        nombre: draft.nombre.trim(),
        activo: draft.activo,
        qr_vigencia_segundos: draft.qr_vigencia_segundos,
      })
      .eq('id', id);

    if (updateError) {
      setError(`No se pudo guardar el punto: ${updateError.message}`);
    } else {
      setMensaje('Punto actualizado.');
      await cargar();
    }
    setCargando(false);
  }

  const nombreLocacion = new Map(locaciones.map((locacion) => [locacion.id, locacion.nombre]));

  return (
    <>
      <section className="card">
        <h2>Locaciones</h2>
        <p>Agrega o cambia nombres. Desactiva una locación para impedir su uso sin borrar historial.</p>
        <form onSubmit={crearLocacion}>
          <label htmlFor="nueva-locacion">Nueva locación</label>
          <input
            id="nueva-locacion"
            value={nuevoNombreLocacion}
            onChange={(event) => setNuevoNombreLocacion(event.target.value)}
            maxLength={100}
            required
          />
          <button type="submit" disabled={cargando}>
            Agregar locación
          </button>
        </form>

        {cargandoLista ? (
          <p>Cargando locaciones...</p>
        ) : locaciones.length === 0 ? (
          <p>Todavía no hay locaciones.</p>
        ) : (
          <ul>
            {locaciones.map((locacion) => {
              const draft = locacionesDraft[locacion.id];
              if (!draft) return null;
              return (
                <li key={locacion.id}>
                  <label htmlFor={`locacion-${locacion.id}`}>Nombre</label>
                  <input
                    id={`locacion-${locacion.id}`}
                    value={draft.nombre}
                    maxLength={100}
                    onChange={(event) =>
                      setLocacionesDraft((actuales) => ({
                        ...actuales,
                        [locacion.id]: { ...draft, nombre: event.target.value },
                      }))
                    }
                    required
                  />
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.activa}
                      onChange={(event) =>
                        setLocacionesDraft((actuales) => ({
                          ...actuales,
                          [locacion.id]: { ...draft, activa: event.target.checked },
                        }))
                      }
                    />
                    Activa
                  </label>
                  <button
                    type="button"
                    onClick={() => void guardarLocacion(locacion.id)}
                    disabled={cargando}
                  >
                    Guardar locación
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>Puntos de chequeo y QR</h2>
        {locaciones.length === 0 ? (
          <p>Primero agrega una locación.</p>
        ) : (
          <>
            <form onSubmit={crearPunto}>
              <label htmlFor="punto-locacion">Locación</label>
              <select
                id="punto-locacion"
                value={nuevaLocacionId}
                onChange={(event) => setNuevaLocacionId(event.target.value)}
                required
              >
                {locaciones.map((locacion) => (
                  <option key={locacion.id} value={locacion.id} disabled={!locacion.activa}>
                    {locacion.nombre}{locacion.activa ? '' : ' (inactiva)'}
                  </option>
                ))}
              </select>
              <label htmlFor="nuevo-punto">Nombre del punto</label>
              <input
                id="nuevo-punto"
                value={nuevoNombrePunto}
                onChange={(event) => setNuevoNombrePunto(event.target.value)}
                maxLength={100}
                required
              />
              <label htmlFor="vigencia-punto">Vigencia del QR (segundos)</label>
              <input
                id="vigencia-punto"
                type="number"
                min="15"
                max="300"
                value={nuevaVigencia}
                onChange={(event) => setNuevaVigencia(Number(event.target.value))}
                required
              />
              <button type="submit" disabled={cargando || !nuevaLocacionId}>
                Agregar punto
              </button>
            </form>

            {cargandoLista ? (
              <p>Cargando puntos...</p>
            ) : puntos.length === 0 ? (
              <p>Todavía no hay puntos de chequeo.</p>
            ) : (
              <ul>
                {puntos.map((punto) => {
                  const draft = puntosDraft[punto.id];
                  if (!draft) return null;
                  return (
                    <li key={punto.id}>
                      <strong>{nombreLocacion.get(draft.locacion_id) ?? 'Locación desconocida'}</strong>
                      <label htmlFor={`punto-nombre-${punto.id}`}>Nombre</label>
                      <input
                        id={`punto-nombre-${punto.id}`}
                        value={draft.nombre}
                        maxLength={100}
                        onChange={(event) =>
                          setPuntosDraft((actuales) => ({
                            ...actuales,
                            [punto.id]: { ...draft, nombre: event.target.value },
                          }))
                        }
                        required
                      />
                      <label htmlFor={`punto-locacion-${punto.id}`}>Locación</label>
                      <select
                        id={`punto-locacion-${punto.id}`}
                        value={draft.locacion_id}
                        onChange={(event) =>
                          setPuntosDraft((actuales) => ({
                            ...actuales,
                            [punto.id]: { ...draft, locacion_id: event.target.value },
                          }))
                        }
                        required
                      >
                        {locaciones.map((locacion) => (
                          <option key={locacion.id} value={locacion.id}>
                            {locacion.nombre}{locacion.activa ? '' : ' (inactiva)'}
                          </option>
                        ))}
                      </select>
                      <label htmlFor={`vigencia-${punto.id}`}>Vigencia QR (segundos)</label>
                      <input
                        id={`vigencia-${punto.id}`}
                        type="number"
                        min="15"
                        max="300"
                        value={draft.qr_vigencia_segundos}
                        onChange={(event) =>
                          setPuntosDraft((actuales) => ({
                            ...actuales,
                            [punto.id]: {
                              ...draft,
                              qr_vigencia_segundos: Number(event.target.value),
                            },
                          }))
                        }
                        required
                      />
                      <label>
                        <input
                          type="checkbox"
                          checked={draft.activo}
                          onChange={(event) =>
                            setPuntosDraft((actuales) => ({
                              ...actuales,
                              [punto.id]: { ...draft, activo: event.target.checked },
                            }))
                          }
                        />
                        Activo
                      </label>
                      <button
                        type="button"
                        onClick={() => void guardarPunto(punto.id)}
                        disabled={cargando}
                      >
                        Guardar punto
                      </button>
                      {draft.activo && (
                        <Link href={`/punto/${punto.id}`}>Abrir pantalla para emitir QR</Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
        {mensaje && <p role="status">{mensaje}</p>}
        {error && <p role="alert">{error}</p>}
      </section>
    </>
  );
}
