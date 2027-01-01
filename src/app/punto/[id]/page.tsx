'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';

type FondoKiosco = 'oscuro' | 'blanco';
const CLAVE_FONDO_KIOSCO = 'fichaje-punto-fondo';

function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export default function PaginaPunto({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [qr, setQr] = useState('');
  const [codigo, setCodigo] = useState('');
  const [vence, setVence] = useState('');
  const [ahora, setAhora] = useState<number | null>(null);
  const [qrVencido, setQrVencido] = useState(false);
  const [nombrePunto, setNombrePunto] = useState('');
  const [error, setError] = useState('');
  const [errorVerificacion, setErrorVerificacion] = useState('');
  const [errorPreferencia, setErrorPreferencia] = useState('');
  const [kioscoPendiente, setKioscoPendiente] = useState(false);
  const [kioscoError, setKioscoError] = useState('');
  const [kioscoMensaje, setKioscoMensaje] = useState('');
  const [codigoVinculacion, setCodigoVinculacion] = useState('');
  const [registrandoKiosco, setRegistrandoKiosco] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [reintentoPendiente, setReintentoPendiente] = useState(false);
  const [fondo, setFondo] = useState<FondoKiosco>('oscuro');
  const timerRef = useRef<number | null>(null);
  const emisionEnCursoRef = useRef(false);
  const montadoRef = useRef(false);
  const emitirRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    try {
      const preferencia = window.localStorage.getItem(CLAVE_FONDO_KIOSCO);
      if (preferencia === 'blanco' || preferencia === 'oscuro') {
        setFondo(preferencia);
      }
    } catch {
      setErrorPreferencia('No se pudo leer la preferencia de fondo guardada.');
    }
  }, []);

  useEffect(() => {
    setAhora(Date.now());
    const timer = window.setInterval(() => setAhora(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const verificarEstado = useCallback(async (emissionId: string, expiresAt: string) => {
    if (!montadoRef.current) return;
    const vencimiento = Date.parse(expiresAt);
    if (Date.now() >= vencimiento) {
      setQrVencido(true);
      return;
    }

    try {
      const { id } = await params;
      const response = await fetch(
        `/api/puntos/${encodeURIComponent(id)}/emision?emissionId=${encodeURIComponent(emissionId)}`,
        { cache: 'no-store' },
      );
      const resultado: unknown = await response.json();
      if (!montadoRef.current) return;
      const data = esObjeto(resultado) ? resultado : {};
      if (!response.ok) {
        if (
          data.code === 'KIOSCO_NO_REGISTRADO' ||
          data.code === 'KIOSCO_EQUIPO_NO_AUTORIZADO'
        ) {
          setQr('');
          setCodigo('');
          setVence('');
          setQrVencido(false);
          if (data.code === 'KIOSCO_NO_REGISTRADO') {
            setKioscoPendiente(true);
            setKioscoError('');
          } else {
            setKioscoPendiente(false);
            setKioscoError(
              typeof data.error === 'string'
                ? data.error
                : 'Este navegador no está autorizado para este punto.',
            );
          }
          return;
        }
        throw new Error(
          typeof data.error === 'string'
            ? data.error
            : 'No se pudo consultar el estado del QR.',
        );
      }
      if (typeof data.consumed !== 'boolean') {
        throw new Error('La respuesta de estado del QR no es válida.');
      }
      if (data.consumed) {
        setErrorVerificacion('');
        setQrVencido(false);
        if (emitirRef.current) void emitirRef.current();
        return;
      }
      setErrorVerificacion('');
    } catch {
      if (!montadoRef.current) return;
      setErrorVerificacion('No se pudo comprobar el QR; se reintentará automáticamente.');
    }

    if (!montadoRef.current) return;
    const demora = Math.min(1000, Math.max(250, vencimiento - Date.now()));
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void verificarEstado(emissionId, expiresAt);
    }, demora);
  }, [params]);

  const emitir = useCallback(async () => {
    if (emisionEnCursoRef.current) return;
    emisionEnCursoRef.current = true;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    setCargando(true);
    setError('');
    setErrorVerificacion('');
    setKioscoError('');
    setKioscoPendiente(false);
    setReintentoPendiente(false);
    setQrVencido(false);
    setQr('');
    setCodigo('');
    setVence('');

    try {
      const { id } = await params;
      if (!montadoRef.current) return;
      const response = await fetch(`/api/puntos/${encodeURIComponent(id)}/emision`, {
        method: 'POST',
        cache: 'no-store',
      });
      const resultado: unknown = await response.json();
      if (!montadoRef.current) return;
      const data = esObjeto(resultado) ? resultado : {};

      if (!response.ok) {
        if (data.code === 'KIOSCO_NO_REGISTRADO') {
          setKioscoPendiente(true);
          setKioscoError('');
          return;
        }
        if (data.code === 'KIOSCO_EQUIPO_NO_AUTORIZADO') {
          setKioscoPendiente(false);
          setKioscoError(
            typeof data.error === 'string'
              ? data.error
              : 'Este navegador no está autorizado para este punto.',
          );
          return;
        }
        const mensaje =
          typeof data.error === 'string'
            ? data.error
            : 'No se pudo emitir el QR.';
        const reintento =
          typeof data.retryAfterSeconds === 'number' &&
          Number.isFinite(data.retryAfterSeconds) &&
          data.retryAfterSeconds > 0
            ? data.retryAfterSeconds
            : null;
        if (response.status === 429 && reintento !== null) {
          setReintentoPendiente(true);
          setError(`${mensaje} Se volverá a intentar en ${reintento} segundos.`);
          timerRef.current = window.setTimeout(() => {
            timerRef.current = null;
            void emitirRef.current?.();
          }, reintento * 1000 + 150);
        } else {
          setError(mensaje);
        }
        return;
      }

      if (
        typeof data.qrUrl !== 'string' ||
        typeof data.codigo !== 'string' ||
        typeof data.emissionId !== 'string' ||
        typeof data.expiresAt !== 'string' ||
        typeof data.pointName !== 'string'
      ) {
        throw new Error('El servidor devolvió una emisión incompleta.');
      }

      const qrUrl = data.qrUrl;
      const codigo = data.codigo;
      const emissionId = data.emissionId;
      const expiresAt = data.expiresAt;
      const pointName = data.pointName;
      const vencimiento = Date.parse(expiresAt);
      if (!Number.isFinite(vencimiento)) {
        throw new Error('El servidor devolvió una fecha de vencimiento inválida.');
      }

      const imagenQr = await QRCode.toDataURL(qrUrl, {
        width: 320,
        margin: 2,
        errorCorrectionLevel: 'M',
      });
      if (!montadoRef.current) return;

      setQr(imagenQr);
      setCodigo(codigo);
      setVence(expiresAt);
      setNombrePunto(pointName);
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        void verificarEstado(emissionId, expiresAt);
      }, Math.min(1000, Math.max(250, vencimiento - Date.now())));
    } catch (cause) {
      if (montadoRef.current) {
        setError(
          cause instanceof Error ? cause.message : 'Ocurrió un error al emitir el QR.',
        );
      }
    } finally {
      emisionEnCursoRef.current = false;
      if (montadoRef.current) setCargando(false);
    }
  }, [params, verificarEstado]);

  const registrarKiosco = useCallback(async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (registrandoKiosco) return;
    setRegistrandoKiosco(true);
    setKioscoError('');
    setKioscoMensaje('');
    try {
      const { id } = await params;
      const response = await fetch(`/api/puntos/${encodeURIComponent(id)}/kiosco`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo: codigoVinculacion }),
        cache: 'no-store',
      });
      const resultado: unknown = await response.json();
      const data = esObjeto(resultado) ? resultado : {};
      if (!response.ok) {
        setKioscoError(
          typeof data.error === 'string'
            ? data.error
            : 'No se pudo vincular este equipo como kiosco.',
        );
        return;
      }
      setKioscoPendiente(false);
      setCodigoVinculacion('');
      setKioscoMensaje('Esta computadora quedó vinculada al punto.');
      void emitirRef.current?.();
    } catch (cause) {
      setKioscoError(
        cause instanceof Error ? cause.message : 'No se pudo vincular este equipo como kiosco.',
      );
    } finally {
      setRegistrandoKiosco(false);
    }
  }, [codigoVinculacion, params, registrandoKiosco]);

  useEffect(() => {
    emitirRef.current = emitir;
  }, [emitir]);

  useEffect(() => {
    montadoRef.current = true;
    void emitir();
    return () => {
      montadoRef.current = false;
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [emitir]);

  const horaVencimiento = vence
    ? new Intl.DateTimeFormat('es-AR', {
        timeZone: 'America/Argentina/Buenos_Aires',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      }).format(new Date(vence))
    : '';
  const horaActual = ahora === null
    ? '--:--:--'
    : new Intl.DateTimeFormat('es-AR', {
        timeZone: 'America/Argentina/Buenos_Aires',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      }).format(ahora);
  const segundosRestantes = vence && ahora !== null
    ? Math.max(0, Math.ceil((Date.parse(vence) - ahora) / 1000))
    : null;
  const tiempoRestante =
    segundosRestantes === null
      ? '--:--'
      : `${String(Math.floor(segundosRestantes / 60)).padStart(2, '0')}:${String(
          segundosRestantes % 60,
        ).padStart(2, '0')}`;

  function seleccionarFondo(preferido: FondoKiosco) {
    setFondo(preferido);
    setErrorPreferencia('');
    try {
      window.localStorage.setItem(CLAVE_FONDO_KIOSCO, preferido);
    } catch {
      setErrorPreferencia('No se pudo guardar el fondo; el cambio se mantendrá hasta cerrar esta pantalla.');
    }
  }

  return (
    <main className={`punto-kiosco-main${fondo === 'blanco' ? ' punto-kiosco-light' : ''}`}>
      <section className="punto-kiosco-panel">
        <div className="punto-kiosco-theme-switch" role="group" aria-label="Fondo de pantalla">
          <span>Fondo</span>
          <button
            type="button"
            className={fondo === 'oscuro' ? 'punto-kiosco-theme-active' : ''}
            aria-pressed={fondo === 'oscuro'}
            onClick={() => seleccionarFondo('oscuro')}
          >
            Oscuro
          </button>
          <button
            type="button"
            className={fondo === 'blanco' ? 'punto-kiosco-theme-active' : ''}
            aria-pressed={fondo === 'blanco'}
            onClick={() => seleccionarFondo('blanco')}
          >
            Blanco
          </button>
        </div>
        {errorPreferencia && <p role="status">{errorPreferencia}</p>}
        <p className="eyebrow">Registro presencial</p>
        <h1>Escaneá para fichar</h1>
        {nombrePunto && <p className="punto-kiosco-point">{nombrePunto}</p>}
        <p className="punto-kiosco-intro">
          Abrí la cámara de tu teléfono y apuntá al código QR.
        </p>
        <div className="punto-kiosco-relojes" aria-label="Hora y vigencia del QR">
          <div className="punto-kiosco-reloj">
            <span>Hora actual</span>
            <strong aria-live="off">{horaActual}</strong>
          </div>
          <div className="punto-kiosco-reloj punto-kiosco-cronometro">
            <span>QR vence en</span>
            <strong aria-live="off">{tiempoRestante}</strong>
          </div>
        </div>

        {kioscoPendiente ? (
          <div className="punto-kiosco-emision">
            <p>Esta computadora todavía no está vinculada a este punto.</p>
            <p>Solicita al administrador el código temporal de vinculación de este punto.</p>
            {kioscoMensaje && <p role="status">{kioscoMensaje}</p>}
            {kioscoError && <p role="alert">{kioscoError}</p>}
            <form onSubmit={(event) => void registrarKiosco(event)}>
              <label htmlFor="codigo-vinculacion-kiosco">Código de vinculación</label>
              <input
                id="codigo-vinculacion-kiosco"
                value={codigoVinculacion}
                onChange={(event) => setCodigoVinculacion(event.target.value)}
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={14}
                spellCheck={false}
                placeholder="XXXX-XXXX-XXXX"
                required
              />
              <button type="submit" disabled={registrandoKiosco || !codigoVinculacion.trim()}>
                {registrandoKiosco ? 'Vinculando equipo...' : 'Vincular esta computadora'}
              </button>
            </form>
          </div>
        ) : kioscoError ? (
          <>
            <p role="alert">{kioscoError}</p>
            <button type="button" onClick={() => void emitir()} disabled={cargando}>
              Volver a verificar equipo
            </button>
          </>
        ) : error ? (
          <>
            <p role="alert">{error}</p>
            {!reintentoPendiente && (
              <button type="button" onClick={() => void emitir()} disabled={cargando}>
                Reintentar
              </button>
            )}
          </>
        ) : qr ? (
          <div className="punto-kiosco-emision">
            <img
              className="punto-kiosco-qr"
              src={qr}
              alt="Código QR para registrar el fichaje"
            />
            <p className="punto-kiosco-code-label">Código alternativo</p>
            <strong className="qr-code">{codigo}</strong>
            {errorVerificacion && <p role="status">{errorVerificacion}</p>}
            <p className="punto-kiosco-expira" role={qrVencido ? 'alert' : undefined}>
              {qrVencido
                ? 'El QR venció. Actualízalo para continuar fichando.'
                : `Se renueva al confirmarse el fichaje. Vence a las ${horaVencimiento}.`}
            </p>
            <button type="button" onClick={() => void emitir()} disabled={cargando}>
              {cargando ? 'Actualizando...' : 'Actualizar QR'}
            </button>
          </div>
        ) : (
          <p role="status">
            {cargando ? 'Preparando un código seguro…' : 'Esperando el código…'}
          </p>
        )}
      </section>
      <p className="punto-kiosco-footnote">
        El QR solo se emite en la computadora vinculada. Cada fichaje requiere una cuenta de empleado
        activa, el punto asignado y confirmación con Passkey.
      </p>
    </main>
  );
}
