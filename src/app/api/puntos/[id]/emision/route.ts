import { createHash, createHmac, randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { resolverOrigenAplicacion } from '@/lib/app-url';
import { crearClienteSupabaseServidor } from '@/lib/supabase/server';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const supabase = await crearClienteSupabaseServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  const origenAplicacion = resolverOrigenAplicacion(request.nextUrl.origin);
  if (!origenAplicacion) {
    return NextResponse.json(
      { error: 'Configura APP_BASE_URL con el dominio público estable de producción.' },
      { status: 503 },
    );
  }

  const { data: punto, error } = await supabase
    .from('puntos_chequeo')
    .select('id, activo, qr_vigencia_segundos')
    .eq('id', id)
    .maybeSingle();
  if (error || !punto) {
    return NextResponse.json({ error: 'Punto no encontrado' }, { status: 404 });
  }
  if (!punto.activo) {
    return NextResponse.json({ error: 'Punto desactivado' }, { status: 409 });
  }

  const secreto = process.env.PUNTO_HMAC_SECRET;
  if (!secreto || secreto.length < 32) {
    return NextResponse.json({ error: 'Configuración HMAC inválida' }, { status: 500 });
  }

  const nonce = randomBytes(18).toString('base64url');
  const codigo = String(
    BigInt(`0x${randomBytes(4).toString('hex')}`) % 100000000n,
  ).padStart(8, '0');
  const expires = new Date(Date.now() + punto.qr_vigencia_segundos * 1000);
  const base = `${punto.id}.${nonce}.${expires.getTime()}.${codigo}`;
  const signature = createHmac('sha256', secreto).update(base).digest('hex');

  const hash = (value: string) =>
    createHash('sha256').update(value).digest('hex');

  const { data: emission, error: insertError } = await supabase
    .from('emisiones_punto')
    .insert({
      punto_id: punto.id,
      nonce_hash: hash(nonce),
      codigo_hash: hash(codigo),
      signature_hash: hash(signature),
      expires_at: expires.toISOString(),
      created_by: user.id,
    })
    .select('id')
    .single();

  if (insertError || !emission) {
    return NextResponse.json(
      { error: 'No fue posible emitir el punto' },
      { status: 500 },
    );
  }

  const payload = JSON.stringify({
    v: 1,
    emissionId: emission.id,
    punto: punto.id,
    nonce,
    exp: expires.toISOString(),
    codigo,
    sig: signature,
  });
  const qrUrl = new URL('/fichar', origenAplicacion);
  qrUrl.searchParams.set('qr', payload);

  return NextResponse.json({
    emissionId: emission.id,
    qrUrl: qrUrl.toString(),
    codigo,
    expiresAt: expires.toISOString(),
  });
}
