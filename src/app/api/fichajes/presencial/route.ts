import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { crearClienteSupabaseServidor } from '@/lib/supabase/server';

function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const uuidV4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hexSha256 = /^[0-9a-f]{64}$/i;
const nonceFormato = /^[A-Za-z0-9_-]{20,32}$/;
const edadMaximaPasskeySegundos = 120;
const metodosPasskey = new Set(['passkey', 'webauthn', 'mfa/webauthn']);

function tienePasskeyReciente(claims: unknown) {
  if (!esObjeto(claims) || !Array.isArray(claims.amr)) {
    return false;
  }

  const authTime = typeof claims.auth_time === 'number' ? claims.auth_time : null;
  const ahora = Math.floor(Date.now() / 1000);

  return claims.amr.some((entry) => {
    const metodo =
      typeof entry === 'string'
        ? entry
        : esObjeto(entry) && typeof entry.method === 'string'
          ? entry.method
          : '';
    const marcaTiempo = esObjeto(entry) && typeof entry.timestamp === 'number'
      ? entry.timestamp
      : authTime;
    if (marcaTiempo === null) return false;
    const edadMetodo = ahora - marcaTiempo;

    return (
      metodosPasskey.has(metodo) &&
      edadMetodo >= -30 &&
      edadMetodo <= edadMaximaPasskeySegundos
    );
  });
}

function validarPayloadQr(value: string) {
  let payload: unknown;
  try {
    payload = JSON.parse(value);
  } catch {
    return { error: 'El QR no contiene un código de fichaje válido.' };
  }
  if (
    !esObjeto(payload) ||
    payload.v !== 1 ||
    typeof payload.emissionId !== 'string' ||
    !uuidV4.test(payload.emissionId) ||
    typeof payload.punto !== 'string' ||
    !uuidV4.test(payload.punto) ||
    typeof payload.nonce !== 'string' ||
    !nonceFormato.test(payload.nonce) ||
    typeof payload.exp !== 'string' ||
    typeof payload.codigo !== 'string' ||
    !/^[0-9]{8}$/.test(payload.codigo) ||
    typeof payload.sig !== 'string' ||
    !hexSha256.test(payload.sig)
  ) {
    return { error: 'El QR no contiene un código de fichaje válido.' };
  }

  const expiresAt = Date.parse(payload.exp);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    return { error: 'El QR venció. Solicita una nueva emisión en el punto.' };
  }

  const secret = process.env.PUNTO_HMAC_SECRET;
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    return { error: 'La verificación de códigos no está configurada en el servidor.' };
  }
  const expected = createHmac('sha256', secret)
    .update(`${payload.punto}.${payload.nonce}.${expiresAt}.${payload.codigo}`)
    .digest();
  const received = Buffer.from(payload.sig, 'hex');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return { error: 'La firma del QR no es válida.' };
  }
  return { codigo: payload.codigo };
}

export async function POST(request: NextRequest) {
  const supabase = await crearClienteSupabaseServidor();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) {
    console.error('No se pudo validar la sesión para fichar.', authError.message);
    return NextResponse.json({ error: 'No se pudo validar la sesión.' }, { status: 401 });
  }
  if (!user) {
    return NextResponse.json({ error: 'Inicia sesión antes de fichar.' }, { status: 401 });
  }

  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  if (claimsError) {
    console.error('No se pudieron validar las credenciales para fichar.', claimsError.message);
    return NextResponse.json(
      { error: 'No se pudo validar la autenticación Passkey.' },
      { status: 401 },
    );
  }
  if (!claimsData || !tienePasskeyReciente(claimsData.claims)) {
    return NextResponse.json(
      { error: 'Confirma tu identidad con Passkey para registrar cada fichaje.' },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'La solicitud no contiene JSON válido.' }, { status: 400 });
  }
  if (!esObjeto(body)) {
    return NextResponse.json({ error: 'Datos de fichaje inválidos.' }, { status: 400 });
  }

  let codigo = typeof body.codigo === 'string' ? body.codigo.trim() : '';
  const qrPayload = typeof body.qr_payload === 'string' ? body.qr_payload : '';
  const idempotencyKey =
    typeof body.idempotency_key === 'string' ? body.idempotency_key : '';
  if (!uuidV4.test(idempotencyKey)) {
    return NextResponse.json(
      { error: 'La solicitud de fichaje no es válida.' },
      { status: 400 },
    );
  }
  if (qrPayload) {
    const qr = validarPayloadQr(qrPayload);
    if ('error' in qr) {
      return NextResponse.json({ error: qr.error }, { status: 400 });
    }
    codigo = qr.codigo;
  }
  if (!/^[0-9]{8}$/.test(codigo)) {
    return NextResponse.json(
      { error: 'Indica un código vigente de 8 dígitos o escanea el QR del punto.' },
      { status: 400 },
    );
  }

  const { data, error: rpcError } = await supabase.rpc('registrar_fichaje_por_codigo', {
    p_codigo: codigo,
    p_idempotency_key: idempotencyKey,
  });
  if (rpcError) {
    if (rpcError.code === '42501') {
      return NextResponse.json(
        { error: 'No tienes un punto de fichaje asignado para este QR.' },
        { status: 403 },
      );
    }
    console.error('Falló la transacción de fichaje presencial.', {
      code: rpcError.code,
      message: rpcError.message,
    });
    return NextResponse.json(
      { error: 'No se pudo registrar el fichaje. Intenta nuevamente.' },
      { status: 500 },
    );
  }
  if (!esObjeto(data) || typeof data.ok !== 'boolean') {
    console.error('La RPC de fichaje devolvió una respuesta inesperada.');
    return NextResponse.json(
      { error: 'La respuesta del servidor no fue válida.' },
      { status: 500 },
    );
  }
  if (!data.ok) {
    const status =
      typeof data.status === 'number' && data.status >= 400 && data.status < 600
        ? data.status
        : 400;
    const error = typeof data.error === 'string' ? data.error : 'No se pudo registrar el fichaje.';
    return NextResponse.json({ error }, { status });
  }

  return NextResponse.json({
    id: data.id,
    movimiento: data.movimiento,
    fecha_hora_servidor: data.fecha_hora_servidor,
    locacion_id: data.locacion_id,
    punto_id: data.punto_id,
    repetido: data.repetido === true,
  });
}
