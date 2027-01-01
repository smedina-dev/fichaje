import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { formatearCodigoVinculacion } from '@/lib/kiosco-vinculacion';
import { hashTokenKiosco } from '@/lib/kiosco';
import { crearClienteSupabaseServidor } from '@/lib/supabase/server';
import { crearClienteSupabaseServicio } from '@/lib/supabase/service';

const codigoVinculacionAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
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

  const supabase = await crearClienteSupabaseServidor();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) {
    console.error('No se pudo validar la sesión para generar el código del kiosco:', authError.message);
    return NextResponse.json({ error: 'No se pudo validar la sesión.' }, { status: 401 });
  }
  if (!user) {
    return NextResponse.json({ error: 'Debes iniciar sesión como administrador.' }, { status: 401 });
  }

  const { data: perfil, error: perfilError } = await supabase
    .from('profiles')
    .select('rol, estado')
    .eq('id', user.id)
    .maybeSingle();
  if (perfilError) {
    console.error('No se pudo verificar el rol al generar el código del kiosco:', perfilError.message);
    return NextResponse.json({ error: 'No se pudo verificar el rol.' }, { status: 500 });
  }
  if (perfil?.rol !== 'ADMIN' || perfil.estado !== 'ACTIVO') {
    return NextResponse.json({ error: 'Se requiere una cuenta administradora activa.' }, { status: 403 });
  }

  const serviceClient = crearClienteSupabaseServicio();
  if (!serviceClient) {
    return NextResponse.json(
      { error: 'El servidor no tiene configurado el acceso seguro a Supabase.' },
      { status: 503 },
    );
  }

  const { data: punto, error: puntoError } = await serviceClient
    .from('puntos_chequeo')
    .select('id, locacion_id, activo')
    .eq('id', id)
    .maybeSingle();
  if (puntoError) {
    console.error('No se pudo consultar el punto para generar el código del kiosco:', puntoError.message);
    return NextResponse.json({ error: 'No se pudo verificar el punto.' }, { status: 500 });
  }
  if (!punto || !punto.activo) {
    return NextResponse.json({ error: 'El punto no existe o está inactivo.' }, { status: 404 });
  }

  const { data: locacion, error: locacionError } = await serviceClient
    .from('locaciones')
    .select('activa')
    .eq('id', punto.locacion_id)
    .maybeSingle();
  if (locacionError) {
    console.error('No se pudo verificar la locación del punto:', locacionError.message);
    return NextResponse.json({ error: 'No se pudo verificar la locación.' }, { status: 500 });
  }
  if (!locacion?.activa) {
    return NextResponse.json({ error: 'La locación está inactiva.' }, { status: 409 });
  }

  const { data: kiosco, error: kioscoError } = await serviceClient
    .from('kioscos_punto')
    .select('punto_id')
    .eq('punto_id', id)
    .maybeSingle();
  if (kioscoError) {
    console.error('No se pudo consultar el kiosco existente:', kioscoError.message);
    return NextResponse.json({ error: 'No se pudo verificar el equipo actual.' }, { status: 500 });
  }
  if (kiosco) {
    return NextResponse.json(
      { error: 'Este punto ya tiene un equipo vinculado. Revócalo antes de generar otro código.' },
      { status: 409 },
    );
  }

  const codigo = Array.from(
    randomBytes(12),
    (byte) => codigoVinculacionAlphabet[byte & 31],
  ).join('');
  const expiraAt = new Date(Date.now() + 10 * 60 * 1000);
  const { error: codigoError } = await serviceClient
    .from('kiosco_codigos_vinculacion')
    .upsert(
      {
        punto_id: id,
        codigo_hash: hashTokenKiosco(codigo),
        creado_por: user.id,
        expira_at: expiraAt.toISOString(),
        consumido_at: null,
        created_at: new Date().toISOString(),
      },
      { onConflict: 'punto_id' },
    );
  if (codigoError) {
    console.error('No se pudo guardar el código de vinculación del kiosco:', codigoError.message);
    return NextResponse.json({ error: 'No se pudo generar el código de vinculación.' }, { status: 500 });
  }

  return NextResponse.json(
    {
      codigo: formatearCodigoVinculacion(codigo),
      expiraAt: expiraAt.toISOString(),
    },
    { status: 201, headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!uuidV4.test(id)) {
    return NextResponse.json({ error: 'Identificador de punto inválido.' }, { status: 400 });
  }

  const supabase = await crearClienteSupabaseServidor();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) {
    console.error('No se pudo validar la sesión para desvincular el kiosco:', authError.message);
    return NextResponse.json({ error: 'No se pudo validar la sesión.' }, { status: 401 });
  }
  if (!user) {
    return NextResponse.json({ error: 'Debes iniciar sesión como administrador.' }, { status: 401 });
  }

  const { data: perfil, error: perfilError } = await supabase
    .from('profiles')
    .select('rol, estado')
    .eq('id', user.id)
    .maybeSingle();
  if (perfilError) {
    console.error('No se pudo verificar el rol al desvincular el kiosco:', perfilError.message);
    return NextResponse.json({ error: 'No se pudo verificar el rol.' }, { status: 500 });
  }
  if (perfil?.rol !== 'ADMIN' || perfil.estado !== 'ACTIVO') {
    return NextResponse.json(
      { error: 'Se requiere una cuenta administradora activa.' },
      { status: 403 },
    );
  }

  const serviceClient = crearClienteSupabaseServicio();
  if (!serviceClient) {
    return NextResponse.json(
      { error: 'El servidor no tiene configurado el acceso seguro a Supabase.' },
      { status: 503 },
    );
  }
  const { error: codigoError } = await serviceClient
    .from('kiosco_codigos_vinculacion')
    .delete()
    .eq('punto_id', id);
  if (codigoError) {
    console.error('No se pudo cancelar el código de vinculación del kiosco:', codigoError.message);
    return NextResponse.json({ error: 'No se pudo cancelar el código de vinculación.' }, { status: 500 });
  }
  const { error: emisionesError } = await serviceClient
    .from('emisiones_punto')
    .update({ consumed_at: new Date().toISOString() })
    .eq('punto_id', id)
    .is('consumed_at', null);
  if (emisionesError) {
    console.error('No se pudieron invalidar los QR activos del punto:', emisionesError.message);
    return NextResponse.json({ error: 'No se pudieron invalidar los QR activos.' }, { status: 500 });
  }
  const { error: deleteError } = await serviceClient
    .from('kioscos_punto')
    .delete()
    .eq('punto_id', id);
  if (deleteError) {
    console.error('No se pudo desvincular el equipo del kiosco:', deleteError.message);
    return NextResponse.json({ error: 'No se pudo desvincular el equipo.' }, { status: 500 });
  }
  return NextResponse.json({ desvinculado: true });
}
