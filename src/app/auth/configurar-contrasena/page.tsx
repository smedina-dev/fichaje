import { redirect } from 'next/navigation';
import { leerAsignacionUnicaKiosco } from '@/lib/kiosco-acceso';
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
  if (perfil?.estado !== 'ACTIVO') {
    redirect('/login?error=password_access_not_allowed');
  }

  if (perfil.rol === 'ADMIN') {
    return <ConfigurarContrasena destinoPosterior="/admin" />;
  }
  if (perfil.rol !== 'EMPLEADO') {
    redirect('/login?error=password_access_not_allowed');
  }

  const { data: empleado, error: empleadoError } = await supabase
    .from('empleados')
    .select('regla_puntos')
    .eq('id', user.id)
    .maybeSingle();
  if (empleadoError) {
    throw new Error('No se pudo verificar la asignación del empleado.');
  }
  const asignacion = leerAsignacionUnicaKiosco(empleado?.regla_puntos);
  if (!asignacion) {
    redirect('/login?error=password_access_not_allowed');
  }

  const { data: punto, error: puntoError } = await supabase
    .from('puntos_chequeo')
    .select('id, locacion_id')
    .eq('id', asignacion.puntoId)
    .eq('kiosco_empleado_id', user.id)
    .eq('activo', true)
    .maybeSingle();
  if (puntoError) {
    throw new Error('No se pudo verificar el punto de kiosco asignado.');
  }
  if (!punto || !asignacion.locaciones.includes(punto.locacion_id)) {
    redirect('/login?error=password_access_not_allowed');
  }

  const { data: locacion, error: locacionError } = await supabase
    .from('locaciones')
    .select('id')
    .eq('id', punto.locacion_id)
    .eq('activa', true)
    .maybeSingle();
  if (locacionError) {
    throw new Error('No se pudo verificar la locación del kiosco.');
  }
  if (!locacion) {
    redirect('/login?error=password_access_not_allowed');
  }

  return <ConfigurarContrasena destinoPosterior={`/punto/${punto.id}`} />;
}
