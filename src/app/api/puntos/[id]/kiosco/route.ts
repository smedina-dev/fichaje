import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { hashTokenKiosco, nombreCookieKiosco } from '@/lib/kiosco';
import { crearClienteSupabaseServidor } from '@/lib/supabase/server';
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

  const supabase = await crearClienteSupabaseServidor();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) {
    console.error('No se pudo validar la sesión para registrar el kiosco:', authError.message);
    return NextResponse.json({ error: 'No se pudo validar la sesión.' }, { status: 401 });
  }
  if (!user) {
    return NextResponse.json(
      { code: 'AUTH_REQUIRED', error: 'Inicia sesión con el empleado responsable del kiosco.' },
      { status: 401 },
    );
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
    .select('id, locacion_id, activo, kiosco_empleado_id')
    .eq('id', id)
    .maybeSingle();
  if (puntoError) {
    console.error('No se pudo consultar el punto para registrar el kiosco:', puntoError.message);
    return NextResponse.json({ error: 'No se pudo verificar el punto.' }, { status: 500 });
  }
  if (!punto || !punto.activo) {
    return NextResponse.json({ error: 'Punto inexistente o desactivado.' }, { status: 404 });
  }
  if (punto.kiosco_empleado_id !== user.id) {
    return NextResponse.json(
      { error: 'Solo el empleado responsable configurado puede registrar el equipo de este punto.' },
      { status: 403 },
    );
  }

  const [{ data: perfil, error: perfilError }, { data: empleado, error: empleadoError }] =
    await Promise.all([
      serviceClient
        .from('profiles')
        .select('rol, estado')
        .eq('id', user.id)
        .maybeSingle(),
      serviceClient
        .from('empleados')
        .select('regla_puntos')
        .eq('id', user.id)
        .maybeSingle(),
    ]);
  if (perfilError || empleadoError) {
    console.error('No se pudo verificar el empleado responsable del kiosco:', {
      perfil: perfilError?.message,
      empleado: empleadoError?.message,
    });
    return NextResponse.json({ error: 'No se pudo verificar al empleado responsable.' }, { status: 500 });
  }
  const regla = esObjeto(empleado?.regla_puntos) ? empleado.regla_puntos : null;
  const puntosPermitidos = regla?.puntos;
  const locacionesPermitidas = regla?.locaciones;
  if (
    perfil?.rol !== 'EMPLEADO' ||
    perfil.estado !== 'ACTIVO' ||
    !Array.isArray(puntosPermitidos) ||
    puntosPermitidos.length !== 1 ||
    puntosPermitidos[0] !== id ||
    !Array.isArray(locacionesPermitidas) ||
    !locacionesPermitidas.includes(punto.locacion_id)
  ) {
    return NextResponse.json(
      { error: 'El empleado debe estar activo y tener asignado únicamente este punto.' },
      { status: 403 },
    );
  }

  const { data: locacion, error: locacionError } = await serviceClient
    .from('locaciones')
    .select('activa')
    .eq('id', punto.locacion_id)
    .maybeSingle();
  if (locacionError) {
    console.error('No se pudo verificar la locación del kiosco:', locacionError.message);
    return NextResponse.json({ error: 'No se pudo verificar la locación.' }, { status: 500 });
  }
  if (!locacion?.activa) {
    return NextResponse.json({ error: 'La locación está desactivada.' }, { status: 409 });
  }

  const { data: existente, error: existenteError } = await serviceClient
    .from('kioscos_punto')
    .select('punto_id')
    .eq('punto_id', id)
    .maybeSingle();
  if (existenteError) {
    console.error('No se pudo consultar el registro del kiosco:', existenteError.message);
    return NextResponse.json({ error: 'No se pudo verificar el registro del kiosco.' }, { status: 500 });
  }
  if (existente) {
    return NextResponse.json(
      { error: 'Este punto ya tiene un equipo vinculado. El administrador debe desvincularlo antes de registrar otro.' },
      { status: 409 },
    );
  }

  const token = randomBytes(32).toString('base64url');
  const { error: insertError } = await serviceClient.from('kioscos_punto').insert({
    punto_id: id,
    token_hash: hashTokenKiosco(token),
    registrado_por: user.id,
  });
  if (insertError) {
    if (insertError.code === '23505') {
      return NextResponse.json(
        { error: 'Este punto ya tiene un equipo vinculado. El administrador debe desvincularlo antes de registrar otro.' },
        { status: 409 },
      );
    }
    console.error('No se pudo registrar el equipo del kiosco:', insertError.message);
    return NextResponse.json({ error: 'No se pudo registrar el equipo del kiosco.' }, { status: 500 });
  }

  const response = NextResponse.json({ registrado: true });
  response.cookies.set(nombreCookieKiosco(id), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: `/api/puntos/${id}`,
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}
