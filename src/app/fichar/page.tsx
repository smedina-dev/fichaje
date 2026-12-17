'use client';

import { useState } from 'react';

export default function FicharPage() {
  const [codigo, setCodigo] = useState('');
  const [mensaje, setMensaje] = useState('');

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMensaje(
      'El backend debe consumir el código una sola vez y verificar WebAuthn antes de guardar.',
    );
  }

  return (
    <main>
      <h1>Fichar</h1>
      <section className="card">
        <form onSubmit={enviar}>
          <label htmlFor="codigo">Código alternativo</label>
          <input
            id="codigo"
            value={codigo}
            onChange={(event) => setCodigo(event.target.value)}
            inputMode="numeric"
            pattern="[0-9]{8}"
            required
          />
          <button type="submit">Continuar con Passkey</button>
        </form>
        {mensaje && <p>{mensaje}</p>}
      </section>
      <section className="card">
        <h2>Mis fichajes</h2>
        <p>Las horas extra remotas aprobadas se muestran solo al cierre.</p>
      </section>
    </main>
  );
}
