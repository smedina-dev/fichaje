import { redirect } from 'next/navigation';
import { crearClienteSupabaseServidor } from '@/lib/supabase/server';
import { AdminSections } from './AdminSections';

async function cerrarSesion() {
  'use server';
  const supabase = await crearClienteSupabaseServidor();
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error('No se pudo cerrar la sesión.');
  }
  redirect('/login');
}

export default async function AdminPage() {
  const supabase = await crearClienteSupabaseServidor();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    throw new Error('No se pudo leer la sesión.');
  }
  if (!sessionData.session) {
    redirect('/login');
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) {
    throw new Error('No se pudo verificar la sesión.');
  }
  if (!user) {
    redirect('/login');
  }

  const { data: perfil, error: perfilError } = await supabase
    .from('profiles')
    .select('nombre, apellido, rol')
    .eq('id', user.id)
    .maybeSingle();
  if (perfilError) {
    throw new Error('No se pudo verificar el perfil.');
  }
  if (!perfil || perfil.rol !== 'ADMIN') {
    redirect('/fichar');
  }

  return (
    <main className="admin-page">
      <header className="admin-page-heading">
        <div className="admin-heading-copy">
          <p className="eyebrow">Marcovecchio Bikes <span>/</span> Operaciones</p>
          <h1>Administración</h1>
          <p>Equipo, jornadas y puntos de control, bajo una misma gestión.</p>
        </div>
        <section className="admin-account-panel" aria-label="Cuenta de administrador">
          <span className="admin-account-mark" aria-hidden="true">
            {perfil.nombre.charAt(0)}{perfil.apellido.charAt(0)}
          </span>
          <div className="admin-account-info">
            <span>SESIÓN ADMINISTRATIVA</span>
            <strong>{perfil.nombre} {perfil.apellido}</strong>
          </div>
          <div className="admin-account-actions">
            <a className="admin-passkey-link" href="/auth/registrar-passkey">Gestionar Passkey</a>
            <form className="admin-logout-form" action={cerrarSesion}>
              <button className="admin-logout-button" type="submit">
                Cerrar sesión <span aria-hidden="true">↗</span>
              </button>
            </form>
          </div>
        </section>
      </header>
      <AdminSections />
    </main>
  );
}
