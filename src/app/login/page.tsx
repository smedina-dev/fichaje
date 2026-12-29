'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { crearClienteSupabaseNavegador } from '@/lib/supabase/client';

const rutaPunto =
  /^\/punto\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function leerDestinoPunto() {
  const destino = new URLSearchParams(window.location.search).get('next');
  return destino && rutaPunto.test(destino) ? destino : null;
}

export default function LoginPage() {
  const router = useRouter();
  const supabase = crearClienteSupabaseNavegador();
  const [email, setEmail] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    const errorCode = new URLSearchParams(window.location.search).get('error');
    if (errorCode === 'profile_lookup_failed') {
      setError('No se pudo consultar tu perfil. Intenta nuevamente o contacta al administrador.');
    } else if (errorCode === 'profile_missing') {
      setError('La cuenta no tiene un perfil habilitado. Contacta al administrador.');
    } else if (errorCode === 'invalid_callback') {
      setError('El enlace no es válido o venció. Solicita uno nuevo.');
    }
  }, []);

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

      router.replace(
        leerDestinoPunto() ?? (perfil.rol === 'ADMIN' ? '/admin' : '/fichar'),
      );
      router.refresh();
    } catch {
      setError('No se pudo iniciar sesión con Passkey. Intenta nuevamente.');
    } finally {
      setCargando(false);
    }
  }

  async function enviarEnlace(destino: 'ingresar' | 'registrar-passkey') {
    setCargando(true);
    setError('');
    setMensaje('');
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
            destino === 'ingresar'
              ? leerDestinoPunto() ?? '/auth/continuar'
              : '/auth/registrar-passkey',
          )}`,
        },
      });
      if (otpError) {
        setError(otpError.message);
        return;
      }
      setMensaje(
        destino === 'ingresar'
          ? 'Si la cuenta existe, recibirás un enlace de acceso por email.'
          : 'Si la cuenta existe y está habilitada, recibirás un enlace para registrar tu Passkey.',
      );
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
        <h2>Validar cuenta por email</h2>
        <p>
          Usa el email de la cuenta creada por el administrador. El enlace sirve para ingresar y,
          en el primer acceso, registrar la Passkey. Cada fichaje requiere Passkey.
        </p>
        <div>
          <label htmlFor="email">Email de la cuenta</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <button
            type="button"
            onClick={() => void enviarEnlace('ingresar')}
            disabled={cargando || !email}
          >
            {cargando ? 'Enviando...' : 'Enviar enlace para ingresar'}
          </button>
          <button
            type="button"
            onClick={() => void enviarEnlace('registrar-passkey')}
            disabled={cargando || !email}
          >
            Enviar enlace para registrar Passkey
          </button>
        </div>
        {mensaje && <p role="status">{mensaje}</p>}
        {error && <p role="alert">{error}</p>}
      </section>
      <section className="card">
        <h2>Ingresar con Passkey</h2>
        <p>Si ya registraste una Passkey, puedes usarla para ingresar a tu cuenta.</p>
        <button type="button" onClick={continuarConPasskey} disabled={cargando}>
          {cargando ? 'Procesando...' : 'Continuar con Passkey'}
        </button>
      </section>
    </main>
  );
}
