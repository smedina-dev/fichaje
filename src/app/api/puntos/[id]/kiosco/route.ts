import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { hashTokenKiosco, nombreCookieKiosco } from '@/lib/kiosco';
import { normalizarCodigoVinculacion } from '@/lib/kiosco-vinculacion';
import { crearClienteSupabaseServicio } from '@/lib/supabase/service';

function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const uuidV4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuidV4.test(id)) {
    return NextResponse.json({ error: 'Identificador de punto inválido.' }, { status: 400 });
  }

  const origin = request.headers.get('origin');
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: 'Origen de solicitud inválido.' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'La solicitud de vinculación no es válida.' }, { status: 400 });
  }
  const code = esObjeto(body) ? normalizarCodigoVinculacion(body.codigo) : null;
  if (!code) {
    return NextResponse.json({ error: 'Ingresa un código de vinculación válido.' }, { status: 400 });
  }

  const serviceClient = crearClienteSupabaseServicio();
  if (!serviceClient) {
    return NextResponse.json(
      { error: 'El servidor no tiene configurado el acceso seguro a Supabase.' },
      { status: 503 },
    );
  }

  const token = randomBytes(32).toString('base64url');
  const { data: resultado, error: vincularError } = await serviceClient.rpc(
    'vincular_kiosco_con_codigo',
    {
      p_punto_id: id,
      p_codigo_hash: hashTokenKiosco(code),
      p_token_hash: hashTokenKiosco(token),
    },
  );
  if (vincularError) {
    console.error('No se pudo vincular el kiosco con el código:', vincularError.message);
    return NextResponse.json({ error: 'No se pudo completar la vinculación del kiosco.' }, { status: 500 });
  }
  if (resultado === 'CODIGO_INVALIDO') {
    return NextResponse.json(
      { error: 'El código es incorrecto, venció o ya fue utilizado.' },
      { status: 403 },
    );
  }
  if (resultado === 'PUNTO_INACTIVO') {
    return NextResponse.json(
      { error: 'El punto o su locación están inactivos.' },
      { status: 409 },
    );
  }
  if (resultado === 'KIOSCO_YA_VINCULADO') {
    return NextResponse.json(
      { error: 'Este punto ya tiene un equipo vinculado. El administrador debe revocarlo primero.' },
      { status: 409 },
    );
  }
  if (resultado !== 'OK') {
    console.error('La vinculación del kiosco devolvió un resultado inesperado.');
    return NextResponse.json({ error: 'No se pudo completar la vinculación del kiosco.' }, { status: 500 });
  }

  const response = NextResponse.json(
    { vinculado: true },
    { headers: { 'Cache-Control': 'no-store' } },
  );
  response.cookies.set(nombreCookieKiosco(id), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: `/api/puntos/${id}`,
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
