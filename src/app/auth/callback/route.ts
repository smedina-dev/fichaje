import { NextResponse, type NextRequest } from 'next/server';
import { crearClienteSupabaseServidor } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const destination = request.nextUrl.searchParams.get('next');
  const safeDestination =
    destination === '/auth/registrar-passkey' ||
    destination === '/auth/continuar' ||
    destination === '/admin'
      ? destination
      : '/fichar';

  if (!code) {
    return NextResponse.redirect(new URL('/login?error=invalid_callback', request.url));
  }

  const supabase = await crearClienteSupabaseServidor();
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) {
    return NextResponse.redirect(new URL('/login?error=invalid_callback', request.url));
  }

  if (safeDestination === '/auth/continuar') {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) {
      return NextResponse.redirect(new URL('/login?error=invalid_callback', request.url));
    }

    const { data: perfil, error: perfilError } = await supabase
      .from('profiles')
      .select('rol')
      .eq('id', user.id)
      .maybeSingle();
    if (perfilError) {
      return NextResponse.redirect(new URL('/login?error=profile_lookup_failed', request.url));
    }
    if (!perfil) {
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL('/login?error=profile_missing', request.url));
    }

    return NextResponse.redirect(
      new URL(perfil.rol === 'ADMIN' ? '/admin' : '/fichar', request.url),
    );
  }

  return NextResponse.redirect(new URL(safeDestination, request.url));
}
