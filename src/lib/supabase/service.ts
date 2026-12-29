import { createClient } from '@supabase/supabase-js';

export function crearClienteSupabaseServicio() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (
    !supabaseUrl ||
    !serviceRoleKey ||
    /^(TU_|PLACEHOLDER|CHANGE_ME)/i.test(serviceRoleKey)
  ) {
    return null;
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
