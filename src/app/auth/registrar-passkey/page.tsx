import { redirect } from 'next/navigation';
import { crearClienteSupabaseServidor } from '@/lib/supabase/server';
import { RegistrarPasskey } from './RegistrarPasskey';

export default async function RegistrarPasskeyPage() {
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
    .select('rol')
    .eq('id', user.id)
    .maybeSingle();
  if (perfilError) {
    throw new Error('No se pudo verificar el perfil.');
  }
  if (!perfil) {
    return (
      <main>
        <h1>Cuenta pendiente de habilitación</h1>
        <p>Contacta al administrador para completar el alta.</p>
      </main>
    );
  }

  return (
    <main>
      <h1>Registrar Passkey</h1>
      <RegistrarPasskey destino={perfil.rol === 'ADMIN' ? '/admin' : '/fichar'} />
    </main>
  );
}
