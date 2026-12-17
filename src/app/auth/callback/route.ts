import { NextResponse, type NextRequest } from 'next/server';
import { crearClienteSupabaseServidor } from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  const destination = request.nextUrl.searchParams.get('next');
  const safeDestination =
    destination === '/auth/registrar-passkey' || destination === '/admin'
      ? destination
      : '/fichar';

  if (!code) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  const supabase = await crearClienteSupabaseServidor();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.redirect(new URL(safeDestination, request.url));
}
