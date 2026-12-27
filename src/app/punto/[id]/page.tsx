'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
  const [nombrePunto, setNombrePunto] = useState('');
  const [error, setError] = useState('');
  const [errorVerificacion, setErrorVerificacion] = useState('');
  const [errorPreferencia, setErrorPreferencia] = useState('');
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

  const verificarEstado = useCallback(async (emissionId: string, expiresAt: string) => {
    if (!montadoRef.current) return;
    const vencimiento = Date.parse(expiresAt);
    if (Date.now() >= vencimiento) {
      if (emitirRef.current) void emitirRef.current();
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
    setReintentoPendiente(false);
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
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(new Date(vence))
    : '';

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

        {error ? (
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
            <p className="punto-kiosco-expira">
              Se renueva al confirmarse el fichaje. Válido hasta las {horaVencimiento}.
            </p>
          </div>
        ) : (
          <p role="status">
            {cargando ? 'Preparando un código seguro…' : 'Esperando el código…'}
          </p>
        )}
      </section>
      <p className="punto-kiosco-footnote">
        El registro requiere una cuenta de empleado activa.
      </p>
    </main>
  );
}
