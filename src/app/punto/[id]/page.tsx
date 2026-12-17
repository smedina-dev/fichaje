'use client';

import { useState } from 'react';
import QRCode from 'qrcode';

export default function PantallaPunto({ params }: { params: Promise<{ id: string }> }) {
  const [codigo, setCodigo] = useState('');
  const [qr, setQr] = useState('');
  const [expira, setExpira] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  async function generar() {
    setCargando(true);
    setError('');
    try {
      const { id } = await params;
      const response = await fetch(`/api/puntos/${id}/emision`, {
        method: 'POST',
      });
      const data = (await response.json()) as {
        payload?: string;
        codigo?: string;
        expiresAt?: string;
        error?: string;
      };
      if (!response.ok || !data.payload || !data.codigo || !data.expiresAt) {
        throw new Error(data.error ?? 'No fue posible generar la emisión.');
      }
      setCodigo(data.codigo);
      setExpira(data.expiresAt);
      setQr(await QRCode.toDataURL(data.payload, { width: 320, margin: 2 }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Error inesperado.');
    } finally {
      setCargando(false);
    }
  }

  return (
    <main>
      <h1>Punto de chequeo</h1>
      <section className="card">
        <button type="button" onClick={generar} disabled={cargando}>
          {cargando ? 'Generando...' : 'Generar ingreso / egreso'}
        </button>
        {error && <p role="alert">{error}</p>}
        {qr && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt="QR firmado del punto" width={320} height={320} />
            <h2>Código alternativo</h2>
            <strong style={{ fontSize: '2rem', letterSpacing: '0.15em' }}>{codigo}</strong>
            <p>Vigencia hasta: {expira}</p>
          </>
        )}
      </section>
    </main>
  );
}
