'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { crearClienteSupabaseNavegador } from '@/lib/supabase/client';

const rutaPunto =
  /^\/punto\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function leerDestinoPunto() {
  const destino = new URLSearchParams(window.location.search).get('next');
  return destino && rutaPunto.test(destino) ? destino : null;
}

export function LoginForm({ appBaseUrl }: { appBaseUrl: string | null }) {
  const router = useRouter();
  const supabase = useMemo(() => crearClienteSupabaseNavegador(), []);
  const [email, setEmail] = useState('');
  const [emailEmpleado, setEmailEmpleado] = useState('');
  const [password, setPassword] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const [solicitandoRecuperacion, setSolicitandoRecuperacion] = useState(false);

  useEffect(() => {
    const errorCode = new URLSearchParams(window.location.search).get('error');
    if (errorCode === 'profile_lookup_failed') {
      setError('No se pudo consultar tu perfil. Intenta nuevamente o contacta al administrador.');
    } else if (errorCode === 'profile_missing') {
      setError('La cuenta no tiene un perfil habilitado. Contacta al administrador.');
    } else if (errorCode === 'invalid_callback') {
      setError('El enlace no es válido o venció. Solicita uno nuevo desde el dominio de producción.');
    } else if (errorCode === 'admin_password_only') {
      setError('El acceso con contraseña está habilitado solo para administradores.');
    } else if (errorCode === 'invalid_password_recovery') {
      setError('El enlace para configurar la contraseña venció. Solicita uno nuevo.');
    }
  }, []);

  async function ingresarAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCargando(true);
    setError('');
    setMensaje('');
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (authError || !data.user) {
        setError('No se pudo iniciar sesión. Revisa el email y la contraseña.');
        return;
      }

      const { data: perfil, error: perfilError } = await supabase
        .from('profiles')
        .select('rol,estado')
        .eq('id', data.user.id)
        .maybeSingle();
      if (perfilError) {
        await supabase.auth.signOut();
        setError('No se pudo verificar el perfil. Intenta nuevamente.');
        return;
      }

      if (!perfil || perfil.rol !== 'ADMIN' || perfil.estado !== 'ACTIVO') {
        await supabase.auth.signOut();
        setError('El acceso con contraseña está habilitado solo para administradores activos.');
        return;
      }

      router.replace('/admin');
      router.refresh();
    } catch {
      await supabase.auth.signOut();
      setError('No se pudo iniciar sesión. Intenta nuevamente.');
    } finally {
      setCargando(false);
    }
  }

  async function configurarContrasena() {
    setCargando(true);
    setError('');
    setMensaje('');
    if (!email.trim()) {
      setError('Ingresa el email del administrador para recibir el enlace de configuración.');
      setCargando(false);
      return;
    }
    if (!appBaseUrl) {
      setError('Configura APP_BASE_URL con el dominio estable de producción antes de enviar enlaces.');
      setCargando(false);
      return;
    }

    setSolicitandoRecuperacion(true);
    try {
      const callback = new URL('/auth/callback', appBaseUrl);
      callback.searchParams.set('next', '/auth/configurar-contrasena');
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim().toLowerCase(),
        { redirectTo: callback.toString() },
      );
      if (resetError) {
        if (resetError.status === 429) {
          setError(
            'Supabase Auth aplicó un límite temporal (429). Si el proyecto usa el proveedor de email integrado, permite solo 2 envíos por hora para todo el proyecto. Espera antes de reintentar y revisa Authentication > Rate Limits; para envíos habituales, configura SMTP propio.',
          );
          return;
        }
        setError(`Supabase no pudo enviar el enlace: ${resetError.message}`);
        return;
      }
      setMensaje(
        'Solicitud para crear o restablecer la contraseña enviada. Si el email corresponde a una cuenta habilitada, recibirás un enlace para continuar.',
      );
    } catch {
      setError('No se pudo completar la solicitud. Comprueba la conexión e inténtalo nuevamente.');
    } finally {
      setCargando(false);
      setSolicitandoRecuperacion(false);
    }
  }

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
    if (!appBaseUrl) {
      setError('Configura APP_BASE_URL con el dominio estable de producción antes de enviar enlaces.');
      setCargando(false);
      return;
    }

    try {
      const callback = new URL('/auth/callback', appBaseUrl);
      callback.searchParams.set(
        'next',
        destino === 'ingresar'
          ? leerDestinoPunto() ?? '/auth/continuar'
          : '/auth/registrar-passkey',
      );
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: emailEmpleado.trim().toLowerCase(),
        options: {
          shouldCreateUser: false,
          emailRedirectTo: callback.toString(),
        },
      });
      if (otpError) {
        setError(otpError.message);
        return;
      }
      setMensaje(
        destino === 'ingresar'
          ? 'Si la cuenta existe, recibirás un enlace de acceso en el dominio estable de producción.'
          : 'Si la cuenta existe y está habilitada, recibirás un enlace para registrar tu Passkey en producción.',
      );
    } catch {
      setError('No se pudo enviar el enlace. Intenta nuevamente.');
    } finally {
      setCargando(false);
    }
  }

  return (
    <main className="login-page">
      <header className="login-heading">
        <p className="eyebrow">Marcovecchio Bikes <span>/</span> Acceso seguro</p>
        <h1>Ingresar a Fichaje</h1>
        <p className="login-intro">
          Accede a tu jornada o administra el equipo desde una experiencia segura y simple.
        </p>
      </header>
      {(solicitandoRecuperacion || mensaje || error) && (
        <div className="login-feedback" aria-live="polite">
          {solicitandoRecuperacion && !mensaje && !error && (
            <p role="status">Enviando solicitud de recuperación...</p>
          )}
          {mensaje && <p role="status">{mensaje}</p>}
          {error && <p role="alert">{error}</p>}
        </div>
      )}
      <div className="login-grid">
        <section className="card login-card login-card-employee">
          <div className="login-card-heading">
            <span className="login-card-kicker">Acceso de uso diario</span>
            <h2>Empleados</h2>
          </div>
          <p>
            Usa tu Passkey para ingresar. Si es tu primer acceso, solicita por email el enlace para
            registrarla.
          </p>
          <h3>Ingresar con Passkey</h3>
          <button
            className="login-passkey-button"
            type="button"
            onClick={continuarConPasskey}
            disabled={cargando}
          >
            {cargando ? 'Procesando...' : 'Continuar con Passkey'}
          </button>
          <div className="login-email-options">
            <h3>O usa tu email</h3>
            <label htmlFor="email-empleado">Email de la cuenta</label>
            <input
              id="email-empleado"
              type="email"
              autoComplete="email"
              value={emailEmpleado}
              onChange={(event) => setEmailEmpleado(event.target.value)}
              required
            />
            <button
              className="button-secondary"
              type="button"
              onClick={() => void enviarEnlace('ingresar')}
              disabled={cargando || !emailEmpleado}
            >
              {cargando ? 'Enviando...' : 'Enviar enlace para ingresar'}
            </button>
            <button
              className="button-secondary"
              type="button"
              onClick={() => void enviarEnlace('registrar-passkey')}
              disabled={cargando || !emailEmpleado}
            >
              Enviar enlace para registrar Passkey
            </button>
          </div>
        </section>
        <section className="card login-card login-card-admin">
          <div className="login-card-heading">
            <span className="login-card-kicker">Gestión del sistema</span>
            <h2>Administración</h2>
          </div>
          <p>Ingresa con el email de la cuenta administradora y su contraseña.</p>
          <form onSubmit={ingresarAdmin}>
            <label htmlFor="admin-email">Usuario (email)</label>
            <input
              id="admin-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <label htmlFor="admin-password">Contraseña</label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <button type="submit" disabled={cargando || !email || !password}>
              {cargando ? 'Ingresando...' : 'Ingresar como administrador'}
            </button>
            <button
              className="button-secondary"
              type="button"
              onClick={() => void configurarContrasena()}
              disabled={cargando || !email}
            >
              {solicitandoRecuperacion
                ? 'Enviando solicitud...'
                : 'Establecer o restablecer contraseña'}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
