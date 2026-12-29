import { createHash, createHmac, randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { resolverOrigenAplicacion } from '@/lib/app-url';
import { nombreCookieKiosco, validarTokenKiosco } from '@/lib/kiosco';
import { crearClienteSupabaseServicio } from '@/lib/supabase/service';

function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function verificarEquipoKiosco(
  request: NextRequest,
  serviceClient: NonNullable<ReturnType<typeof crearClienteSupabaseServicio>>,
  puntoId: string,
  locacionId: string,
  empleadoResponsableId: string | null,
) {
  if (!empleadoResponsableId) {
    return {
      response: NextResponse.json(
        { code: 'KIOSCO_SIN_RESPONSABLE', error: 'El punto todavía no tiene un empleado responsable del kiosco.' },
        { status: 409 },
      ),
    };
  }

  const { data: kiosco, error } = await serviceClient
    .from('kioscos_punto')
    .select('token_hash, registrado_por')
    .eq('punto_id', puntoId)
    .maybeSingle();
  if (error) {
    console.error('No se pudo consultar el equipo vinculado al kiosco:', error.message);
    return {
      response: NextResponse.json(
        { error: 'No se pudo verificar el equipo del kiosco.' },
        { status: 500 },
      ),
    };
  }
  if (!kiosco) {
    return {
      response: NextResponse.json(
        { code: 'KIOSCO_NO_REGISTRADO', error: 'Este equipo todavía no está vinculado al punto.' },
        { status: 401 },
      ),
    };
  }
  if (
    kiosco.registrado_por !== empleadoResponsableId ||
    !request.cookies.get(nombreCookieKiosco(puntoId))?.value ||
    !validarTokenKiosco(
      request.cookies.get(nombreCookieKiosco(puntoId))?.value ?? '',
      kiosco.token_hash,
    )
  ) {
    return {
      response: NextResponse.json(
        { code: 'KIOSCO_EQUIPO_NO_AUTORIZADO', error: 'Este navegador no es el equipo vinculado al punto.' },
        { status: 403 },
      ),
    };
  }
  const [{ data: perfil, error: perfilError }, { data: empleado, error: empleadoError }] =
    await Promise.all([
      serviceClient
        .from('profiles')
        .select('rol, estado')
        .eq('id', empleadoResponsableId)
        .maybeSingle(),
      serviceClient
        .from('empleados')
        .select('regla_puntos')
        .eq('id', empleadoResponsableId)
        .maybeSingle(),
    ]);
  if (perfilError || empleadoError) {
    console.error('No se pudo verificar el acceso vigente del responsable del kiosco:', {
      perfil: perfilError?.message,
      empleado: empleadoError?.message,
    });
    return {
      response: NextResponse.json(
        { error: 'No se pudo verificar el acceso vigente del kiosco.' },
        { status: 500 },
      ),
    };
  }
  const regla = esObjeto(empleado?.regla_puntos) ? empleado.regla_puntos : null;
  const puntosPermitidos = regla?.puntos;
  const locacionesPermitidas = regla?.locaciones;
  if (
    perfil?.rol !== 'EMPLEADO' ||
    perfil.estado !== 'ACTIVO' ||
    !Array.isArray(puntosPermitidos) ||
    puntosPermitidos.length !== 1 ||
    puntosPermitidos[0] !== puntoId ||
    !Array.isArray(locacionesPermitidas) ||
    !locacionesPermitidas.includes(locacionId)
  ) {
    return {
      response: NextResponse.json(
        { code: 'KIOSCO_EQUIPO_NO_AUTORIZADO', error: 'El responsable ya no tiene asignado este punto.' },
        { status: 403 },
      ),
    };
  }
  return { ok: true as const };
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const emissionId = request.nextUrl.searchParams.get('emissionId');
  if (!uuidV4.test(id) || !emissionId || !uuidV4.test(emissionId)) {
    return NextResponse.json({ error: 'Identificadores de emisión inválidos.' }, { status: 400 });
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
    .select('kiosco_empleado_id, locacion_id, activo')
    .eq('id', id)
    .maybeSingle();
  if (puntoError) {
    console.error('No se pudo consultar el punto para verificar el kiosco:', puntoError.message);
    return NextResponse.json({ error: 'No se pudo verificar el punto.' }, { status: 500 });
  }
  if (!punto || !punto.activo) {
    return NextResponse.json({ error: 'Punto inexistente o desactivado.' }, { status: 404 });
  }
  const { data: locacion, error: locacionError } = await serviceClient
    .from('locaciones')
    .select('activa')
    .eq('id', punto.locacion_id)
    .maybeSingle();
  if (locacionError) {
    console.error('No se pudo consultar la locación del kiosco:', locacionError.message);
    return NextResponse.json({ error: 'No se pudo verificar la locación.' }, { status: 500 });
  }
  if (!locacion?.activa) {
    return NextResponse.json({ error: 'La locación está desactivada.' }, { status: 409 });
  }
  const equipo = await verificarEquipoKiosco(
    request,
    serviceClient,
    id,
    punto.locacion_id,
    punto.kiosco_empleado_id,
  );
  if ('response' in equipo) return equipo.response;

  const { data: emission, error } = await serviceClient
    .from('emisiones_punto')
    .select('consumed_at, expires_at')
    .eq('id', emissionId)
    .eq('punto_id', id)
    .maybeSingle();
  if (error) {
    console.error('No se pudo consultar el estado de la emisión QR:', error.message);
    return NextResponse.json({ error: 'No se pudo consultar el estado del QR.' }, { status: 500 });
  }
  if (!emission) {
    return NextResponse.json({ error: 'Emisión no encontrada.' }, { status: 404 });
  }

  return NextResponse.json(
    {
      consumed: emission.consumed_at !== null,
      expiresAt: emission.expires_at,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const origenAplicacion = resolverOrigenAplicacion(request.nextUrl.origin);
  if (!origenAplicacion) {
    return NextResponse.json(
      { error: 'Configura APP_BASE_URL con el dominio público estable de producción.' },
      { status: 503 },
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
    .select('id, locacion_id, activo, qr_vigencia_segundos, nombre, kiosco_empleado_id')
    .eq('id', id)
    .maybeSingle();
  if (puntoError) {
    console.error('No se pudo consultar el punto para emitir el QR:', puntoError.message);
    return NextResponse.json({ error: 'No se pudo consultar el punto.' }, { status: 500 });
  }
  if (!punto) {
    return NextResponse.json({ error: 'Punto no encontrado' }, { status: 404 });
  }
  if (!punto.activo) {
    return NextResponse.json({ error: 'Punto desactivado' }, { status: 409 });
  }
  const { data: locacion, error: locacionError } = await serviceClient
    .from('locaciones')
    .select('activa')
    .eq('id', punto.locacion_id)
    .maybeSingle();
  if (locacionError) {
    console.error('No se pudo consultar la locación para emitir el QR:', locacionError.message);
    return NextResponse.json({ error: 'No se pudo verificar la locación.' }, { status: 500 });
  }
  if (!locacion?.activa) {
    return NextResponse.json({ error: 'La locación está desactivada.' }, { status: 409 });
  }
  const equipo = await verificarEquipoKiosco(
    request,
    serviceClient,
    id,
    punto.locacion_id,
    punto.kiosco_empleado_id,
  );
  if ('response' in equipo) return equipo.response;

  const secreto = process.env.PUNTO_HMAC_SECRET;
  if (!secreto || Buffer.byteLength(secreto, 'utf8') < 32) {
    return NextResponse.json(
      { error: 'La firma del QR no está configurada correctamente.' },
      { status: 503 },
    );
  }

  const nonce = randomBytes(18).toString('base64url');
  const codigo = String(
    BigInt(`0x${randomBytes(4).toString('hex')}`) % 100000000n,
  ).padStart(8, '0');
  const expires = new Date(Date.now() + punto.qr_vigencia_segundos * 1000);
  const base = `${punto.id}.${nonce}.${expires.getTime()}.${codigo}`;
  const signature = createHmac('sha256', secreto).update(base).digest('hex');

  const { data: emissionResult, error: emissionError } = await serviceClient.rpc(
    'emitir_emision_punto_publica',
    {
      p_punto_id: punto.id,
      p_nonce_hash: createHash('sha256').update(nonce).digest('hex'),
      p_codigo_hash: createHash('sha256').update(codigo).digest('hex'),
      p_signature_hash: createHash('sha256').update(signature).digest('hex'),
      p_expires_at: expires.toISOString(),
    },
  );
  if (emissionError) {
    console.error('No se pudo registrar la emisión pública del QR:', emissionError.message);
    return NextResponse.json(
      { error: 'No fue posible emitir el punto' },
      { status: 500 },
    );
  }
  if (!esObjeto(emissionResult) || typeof emissionResult.ok !== 'boolean') {
    console.error('La RPC de emisión pública devolvió una respuesta inesperada.');
    return NextResponse.json(
      { error: 'La respuesta del servidor no fue válida.' },
      { status: 500 },
    );
  }
  if (!emissionResult.ok) {
    const status =
      typeof emissionResult.status === 'number' &&
      emissionResult.status >= 400 &&
      emissionResult.status < 600
        ? emissionResult.status
        : 400;
    return NextResponse.json(
      {
        error:
          typeof emissionResult.error === 'string'
            ? emissionResult.error
            : 'No fue posible emitir el punto.',
        retryAfterSeconds:
          typeof emissionResult.retry_after_seconds === 'number'
            ? emissionResult.retry_after_seconds
            : undefined,
      },
      { status },
    );
  }
  if (typeof emissionResult.emission_id !== 'string') {
    console.error('La RPC de emisión pública no devolvió el identificador.');
    return NextResponse.json(
      { error: 'La respuesta del servidor no fue válida.' },
      { status: 500 },
    );
  }

  const payload = JSON.stringify({
    v: 1,
    emissionId: emissionResult.emission_id,
    punto: punto.id,
    nonce,
    exp: expires.toISOString(),
    codigo,
    sig: signature,
  });
  const qrUrl = new URL('/fichar', origenAplicacion);
  qrUrl.searchParams.set('qr', payload);

  return NextResponse.json({
    emissionId: emissionResult.emission_id,
    qrUrl: qrUrl.toString(),
    codigo,
    expiresAt: expires.toISOString(),
    pointName: punto.nombre,
  });
}
