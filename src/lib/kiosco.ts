import { createHash, timingSafeEqual } from 'node:crypto';

export function nombreCookieKiosco(puntoId: string) {
  return `fichaje_kiosco_${puntoId}`;
}

export function hashTokenKiosco(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function validarTokenKiosco(token: string, hash: string) {
  const recibido = Buffer.from(hashTokenKiosco(token), 'hex');
  const esperado = Buffer.from(hash, 'hex');
  return (
    recibido.length === esperado.length &&
    recibido.length > 0 &&
    timingSafeEqual(recibido, esperado)
  );
}
