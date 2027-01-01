'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { crearClienteSupabaseNavegador } from '@/lib/supabase/client';

export function ConfigurarContrasena({ destinoPosterior }: { destinoPosterior: string }) {
  const router = useRouter();
  const [contrasena, setContrasena] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (contrasena.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (contrasena !== confirmacion) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setCargando(true);
    try {
      const supabase = crearClienteSupabaseNavegador();
      const { error: updateError } = await supabase.auth.updateUser({
        password: contrasena,
      });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      router.replace(destinoPosterior);
      router.refresh();
    } catch {
      setError('No se pudo actualizar la contraseña. Solicita un enlace nuevo e inténtalo otra vez.');
    } finally {
      setCargando(false);
    }
  }

  return (
    <main>
      <h1>Configurar contraseña</h1>
      <section className="card">
        <p>
          Usa al menos 8 caracteres. Luego podrás ingresar con tu email y esta contraseña. Los
          fichajes continúan requiriendo Passkey.
        </p>
        <form onSubmit={guardar}>
          <label htmlFor="nueva-contrasena">Nueva contraseña</label>
          <input
            id="nueva-contrasena"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={contrasena}
            onChange={(event) => setContrasena(event.target.value)}
            required
          />
          <label htmlFor="confirmar-contrasena">Confirmar contraseña</label>
          <input
            id="confirmar-contrasena"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={confirmacion}
            onChange={(event) => setConfirmacion(event.target.value)}
            required
          />
          <button type="submit" disabled={cargando}>
            {cargando ? 'Guardando...' : 'Guardar contraseña'}
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
      </section>
    </main>
  );
}
