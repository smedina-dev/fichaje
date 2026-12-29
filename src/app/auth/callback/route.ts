import { NextResponse, type NextRequest } from 'next/server';
import { crearClienteSupabaseServidor } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const tokenHash = request.nextUrl.searchParams.get('token_hash');
  const otpType = request.nextUrl.searchParams.get('type');
  const isPasswordRecovery = otpType === 'recovery' && Boolean(tokenHash);
  const destination = request.nextUrl.searchParams.get('next');
  const rutaPunto =
    destination &&
    /^\/punto\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      destination,
    )
      ? destination
      : null;
  const safeDestination =
    destination === '/auth/registrar-passkey' ||
    destination === '/auth/configurar-contrasena' ||
    destination === '/auth/continuar' ||
    destination === '/admin'
      ? destination
      : rutaPunto ?? '/fichar';

  if (!code && !isPasswordRecovery) {
    return NextResponse.redirect(new URL('/login?error=invalid_callback', request.url));
  }

  const supabase = await crearClienteSupabaseServidor();
  if (tokenHash && otpType === 'recovery') {
    const { error: recoveryError } = await supabase.auth.verifyOtp({
      type: 'recovery',
      token_hash: tokenHash,
    });
    if (recoveryError) {
      return NextResponse.redirect(
        new URL('/login?error=invalid_password_recovery', request.url),
      );
    }
  } else if (code) {
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
    if (exchangeError) {
      return NextResponse.redirect(new URL('/login?error=invalid_callback', request.url));
    }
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
