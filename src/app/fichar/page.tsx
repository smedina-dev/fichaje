'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { crearClienteSupabaseNavegador } from '@/lib/supabase/client';

type FichajeDelDia = {
  id: string;
  movimiento: 'INGRESO' | 'EGRESO';
  fecha_hora_servidor: string;
  locacion_id: string | null;
  punto_id: string | null;
};

function fechaLocalArgentina() {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const parte = (tipo: string) => partes.find((item) => item.type === tipo)?.value ?? '';
  return `${parte('year')}-${parte('month')}-${parte('day')}`;
}

function horaLocal(fecha: string) {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(fecha));
}

function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export default function FicharPage() {
  const supabase = useMemo(() => crearClienteSupabaseNavegador(), []);
  const idempotencyKey = useRef<string | null>(null);
  const fechaConsultadaRef = useRef(fechaLocalArgentina());
  const [codigo, setCodigo] = useState('');
  const [historial, setHistorial] = useState<FichajeDelDia[]>([]);
  const [locaciones, setLocaciones] = useState<Record<string, string>>({});
  const [puntos, setPuntos] = useState<Record<string, string>>({});
  const [autenticado, setAutenticado] = useState<boolean | null>(null);
  const [qrPayload, setQrPayload] = useState('');
  const [cargando, setCargando] = useState(false);
  const [cargandoHistorial, setCargandoHistorial] = useState(true);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setQrPayload(new URLSearchParams(window.location.search).get('qr') ?? '');
  }, []);

  const cargarHistorial = useCallback(async () => {
    setCargandoHistorial(true);
    setError('');

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError) {
      setError('No se pudo validar la sesión.');
      setAutenticado(false);
      setCargandoHistorial(false);
      return;
    }
    if (!user) {
      setAutenticado(false);
      setHistorial([]);
      setCargandoHistorial(false);
      return;
    }
    setAutenticado(true);

    const fechaConsultada = fechaLocalArgentina();
    const { data: fichajes, error: fichajesError } = await supabase
      .from('fichajes')
      .select('id,movimiento,fecha_hora_servidor,locacion_id,punto_id')
      .eq('empleado_id', user.id)
      .eq('fecha_local', fechaConsultada)
      .order('fecha_hora_servidor', { ascending: false })
      .limit(30);

    if (fichajesError) {
      setError(`No se pudo cargar el historial de hoy: ${fichajesError.message}`);
      setCargandoHistorial(false);
      return;
    }

    fechaConsultadaRef.current = fechaConsultada;
    const registros = fichajes ?? [];
    setHistorial(registros);
    const locacionIds = [...new Set(registros.flatMap((item) => item.locacion_id ?? []))];
    const puntoIds = [...new Set(registros.flatMap((item) => item.punto_id ?? []))];

    if (locacionIds.length > 0) {
      const { data, error: locacionesError } = await supabase
        .from('locaciones')
        .select('id,nombre')
        .in('id', locacionIds);
      if (locacionesError) {
        setError(`No se pudieron cargar los nombres de locaciones: ${locacionesError.message}`);
      } else {
        setLocaciones(Object.fromEntries((data ?? []).map((item) => [item.id, item.nombre])));
      }
    }

    if (puntoIds.length > 0) {
      const { data, error: puntosError } = await supabase
        .from('puntos_chequeo')
        .select('id,nombre')
        .in('id', puntoIds);
      if (puntosError) {
        setError(`No se pudieron cargar los nombres de puntos: ${puntosError.message}`);
      } else {
        setPuntos(Object.fromEntries((data ?? []).map((item) => [item.id, item.nombre])));
      }
    }
    setCargandoHistorial(false);
  }, [supabase]);

  useEffect(() => {
    void cargarHistorial();
  }, [cargarHistorial]);

  useEffect(() => {
    if (autenticado !== true) return;
    const timer = window.setInterval(() => {
      const fechaActual = fechaLocalArgentina();
      if (fechaConsultadaRef.current !== fechaActual) {
        void cargarHistorial();
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [autenticado, cargarHistorial]);

  const enviarFichaje = useCallback(async (params: { codigo?: string; qrPayload?: string }) => {
    setCargando(true);
    setError('');
    setMensaje('');
    idempotencyKey.current ??= crypto.randomUUID();

    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPasskey();
      if (authError) {
        idempotencyKey.current = null;
        setError(
          `No se pudo confirmar con Passkey. Si es tu primer uso, ingresa con el enlace de email y registra una Passkey. ${authError.message}`,
        );
        return;
      }
      if (!authData.user || !authData.session) {
        idempotencyKey.current = null;
        setError('No se pudo confirmar la identidad con Passkey.');
        return;
      }

      setAutenticado(true);
      const response = await fetch('/api/fichajes/presencial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(params.qrPayload
            ? { qr_payload: params.qrPayload }
            : { codigo: params.codigo }),
          idempotency_key: idempotencyKey.current,
        }),
      });
      const result: unknown = await response.json();
      const errorRespuesta =
        esObjeto(result) && typeof result.error === 'string'
          ? result.error
          : undefined;
      if (!response.ok) {
        idempotencyKey.current = null;
        setError(errorRespuesta ?? 'No se pudo registrar el fichaje.');
        return;
      }

      const movimiento =
        esObjeto(result) && (result.movimiento === 'INGRESO' || result.movimiento === 'EGRESO')
          ? result.movimiento
          : 'fichaje';
      idempotencyKey.current = null;
      setCodigo('');
      setMensaje(`Se registró el ${movimiento.toLowerCase()} en el punto asociado al código.`);
      if (params.qrPayload) {
        const url = new URL(window.location.href);
        url.searchParams.delete('qr');
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
        setQrPayload('');
      }
      await cargarHistorial();
    } catch {
      setError('No se pudo conectar con el servidor. Puedes reintentar sin duplicar el fichaje.');
    } finally {
      setCargando(false);
    }
  }, [cargarHistorial]);

  async function registrar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await enviarFichaje({ codigo });
  }

  const ultimoMovimiento = historial[0]?.movimiento;
  const movimientoEsperado = ultimoMovimiento === 'INGRESO' ? 'EGRESO' : 'INGRESO';

  return (
    <main>
      <h1>Fichar</h1>
      {qrPayload ? (
        <section className="card">
          <h2>Confirmar fichaje</h2>
          <p>
            La página conserva el QR mientras confirmas tu identidad. Usa la Passkey registrada
            en tu cuenta; si el QR vence, escanea el nuevo que muestra el punto.
          </p>
          <button
            type="button"
            onClick={() => void enviarFichaje({ qrPayload })}
            disabled={cargando}
          >
            {cargando ? 'Validando y registrando...' : 'Confirmar con Passkey y fichar'}
          </button>
          {mensaje && <p role="status">{mensaje}</p>}
          {error && <p role="alert">{error}</p>}
          <p>
            ¿Todavía no registraste una Passkey?{' '}
            <a href="/login">Solicita el enlace de email para registrarla</a>; luego escanea un QR
            vigente.
          </p>
        </section>
      ) : (
        <>
          {autenticado === true ? (
            <>
              <section className="card">
                <h2>Fichaje presencial</h2>
                <p>
                  Escanea el QR del punto o introduce manualmente el código. Cada fichaje requiere
                  confirmar tu identidad con Passkey.
                </p>
                <p>
                  El próximo movimiento será <strong>{movimientoEsperado}</strong>, determinado
                  automáticamente por tus fichajes de hoy.
                </p>
                <form onSubmit={registrar}>
                  <label htmlFor="codigo">Código de 8 dígitos del punto</label>
                  <input
                    id="codigo"
                    value={codigo}
                    onChange={(event) =>
                      setCodigo(event.target.value.replace(/\D/g, '').slice(0, 8))
                    }
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{8}"
                    minLength={8}
                    maxLength={8}
                    required
                  />
                  <button type="submit" disabled={cargando || codigo.length !== 8}>
                    {cargando
                      ? 'Validando y registrando...'
                      : `Confirmar con Passkey y registrar ${movimientoEsperado.toLowerCase()}`}
                  </button>
                </form>
                {mensaje && <p role="status">{mensaje}</p>}
                {error && <p role="alert">{error}</p>}
                <p>
                  ¿Primera vez? <a href="/login">Solicita el enlace de email para registrar tu Passkey</a>.
                </p>
              </section>

              <section className="card">
                <h2>Mis fichajes de hoy</h2>
                {cargandoHistorial ? (
                  <p>Cargando...</p>
                ) : historial.length === 0 ? (
                  <p>Aún no hay fichajes registrados hoy.</p>
                ) : (
                  <ol>
                    {historial.map((fichaje) => (
                      <li key={fichaje.id}>
                        {fichaje.movimiento} — {horaLocal(fichaje.fecha_hora_servidor)} —{' '}
                        {fichaje.locacion_id
                          ? locaciones[fichaje.locacion_id] ?? 'Locación'
                          : 'Sin locación'}
                        {fichaje.punto_id ? ` / ${puntos[fichaje.punto_id] ?? 'Punto'}` : ''}
                      </li>
                    ))}
                  </ol>
                )}
                <button
                  type="button"
                  onClick={() => void cargarHistorial()}
                  disabled={cargandoHistorial}
                >
                  Actualizar historial
                </button>
              </section>
            </>
          ) : (
            <section className="card">
              <p>
                {autenticado === null
                  ? 'Verificando tu cuenta...'
                  : 'Inicia sesión con el enlace de email y registra tu Passkey para fichar.'}
              </p>
              {autenticado === false && <a href="/login">Ingresar o registrar Passkey</a>}
            </section>
          )}
        </>
      )}
      <section className="card">
        <p>El horario oficial se registra con la hora del servidor en Argentina.</p>
      </section>
    </main>
  );
}
