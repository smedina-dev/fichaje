'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { crearClienteSupabaseNavegador } from '@/lib/supabase/client';

export function RegistrarPasskey({ destino }: { destino: '/admin' | '/fichar' }) {
  const router = useRouter();
  const supabase = crearClienteSupabaseNavegador();
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  async function registrar() {
    setCargando(true);
    setError('');
    try {
      const { error: registroError } = await supabase.auth.registerPasskey();
      if (registroError) {
        setError(registroError.message);
        return;
      }
      router.replace(destino);
      router.refresh();
    } catch {
      setError('No se pudo registrar la Passkey. Intenta nuevamente desde un dispositivo compatible.');
    } finally {
      setCargando(false);
    }
  }

  return (
    <section className="card">
      <p>Registra la Passkey en el teléfono del empleado. La biometría permanece en el dispositivo.</p>
      <button type="button" onClick={registrar} disabled={cargando}>
        {cargando ? 'Registrando...' : 'Registrar Passkey en este dispositivo'}
      </button>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
