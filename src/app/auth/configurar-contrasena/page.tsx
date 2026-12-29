import { redirect } from 'next/navigation';
import { crearClienteSupabaseServidor } from '@/lib/supabase/server';
import { ConfigurarContrasena } from './ConfigurarContrasena';

export default async function ConfigurarContrasenaPage() {
  const supabase = await crearClienteSupabaseServidor();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) {
    throw new Error('No se pudo validar la sesión para configurar la contraseña.');
  }
  if (!user) {
    redirect('/login?error=invalid_password_recovery');
  }

  const { data: perfil, error: perfilError } = await supabase
    .from('profiles')
    .select('rol, estado')
    .eq('id', user.id)
    .maybeSingle();
  if (perfilError) {
    throw new Error('No se pudo verificar el perfil para configurar la contraseña.');
  }
  if (perfil?.rol !== 'ADMIN' || perfil.estado !== 'ACTIVO') {
    redirect('/login?error=admin_password_only');
  }

  return <ConfigurarContrasena />;
}
