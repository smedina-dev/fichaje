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
    <main>
      <h1>Administración</h1>
      <section className="card">
        <p>Sesión iniciada como {perfil.nombre} {perfil.apellido}.</p>
        <p>Este panel está protegido y disponible solo para administradores.</p>
        <a href="/auth/registrar-passkey">Registrar otra Passkey</a>
        <form action={cerrarSesion}>
          <button type="submit">Cerrar sesión</button>
        </form>
      </section>
      <AdminSections />
    </main>
  );
}
