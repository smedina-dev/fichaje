'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { crearClienteSupabaseNavegador } from '@/lib/supabase/client';

export default function LoginPage() {
  const router = useRouter();
  const supabase = crearClienteSupabaseNavegador();
  const [email, setEmail] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  async function continuarConPasskey() {
    setCargando(true);
    setError('');
    setMensaje('');
    try {
      const { data, error: authError } = await supabase.auth.signInWithPasskey();
      if (authError) {
        setError(authError.message);
        return;
      }
      if (!data.user) {
        setError('No se pudo confirmar la identidad de la cuenta.');
        return;
      }

      const { data: perfil, error: perfilError } = await supabase
        .from('profiles')
        .select('rol')
        .eq('id', data.user.id)
        .maybeSingle();
      if (perfilError) {
        setError('No se pudo verificar el perfil. Intenta nuevamente.');
        return;
      }
      if (!perfil) {
        await supabase.auth.signOut();
        setError('La cuenta no tiene un perfil habilitado. Contacta al administrador.');
        return;
      }

      router.replace(perfil.rol === 'ADMIN' ? '/admin' : '/fichar');
      router.refresh();
    } catch {
      setError('No se pudo iniciar sesión con Passkey. Intenta nuevamente.');
    } finally {
      setCargando(false);
    }
  }

  async function enviarEnlaceDeAlta(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCargando(true);
    setError('');
    setMensaje('');
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/auth/registrar-passkey`,
        },
      });
      if (otpError) {
        setError(otpError.message);
        return;
      }
      setMensaje('Si la cuenta existe y está habilitada, recibirás un enlace para registrar tu Passkey.');
    } catch {
      setError('No se pudo enviar el enlace. Intenta nuevamente.');
    } finally {
      setCargando(false);
    }
  }

  return (
    <main>
      <h1>Ingresar a Fichaje</h1>
      <section className="card">
        <p>Usa la Passkey registrada en tu dispositivo.</p>
        <button type="button" onClick={continuarConPasskey} disabled={cargando}>
          {cargando ? 'Procesando...' : 'Continuar con Passkey'}
        </button>
      </section>
      <section className="card">
        <h2>Alta inicial o recuperación</h2>
        <p>El administrador debe haber creado previamente tu cuenta.</p>
        <form onSubmit={enviarEnlaceDeAlta}>
          <label htmlFor="email">Email de la cuenta</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <button type="submit" disabled={cargando}>
            Enviar enlace seguro
          </button>
        </form>
        {mensaje && <p role="status">{mensaje}</p>}
        {error && <p role="alert">{error}</p>}
      </section>
    </main>
  );
}
