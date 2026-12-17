import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export interface EmisionPunto {
  id: string;
  puntoId: string;
  nonce: string;
  codigoCorto: string;
  expiresAt: string;
  qrPayload: string;
}

export class PuntoChequeo {
  constructor(
    private readonly id: string,
    private readonly nombre: string,
    private readonly activo: boolean,
  ) {}

  generarEmision(
    ahoraUtc: Date,
    vigenciaSegundos: number,
    secretoHmac: string,
  ): EmisionPunto {
    if (!this.activo) throw new Error('El punto de chequeo está desactivado.');
    const nonce = randomBytes(18).toString('base64url');
    const expiresAt = new Date(
      ahoraUtc.getTime() + vigenciaSegundos * 1000,
    );
    const codigoCorto = String(
      BigInt(`0x${randomBytes(4).toString('hex')}`) % 100000000n,
    ).padStart(8, '0');
    const base = `${this.id}.${nonce}.${expiresAt.getTime()}`;
    const firma = createHmac('sha256', secretoHmac).update(base).digest('hex');
    const qrPayload = JSON.stringify({
      v: 1,
      punto: this.id,
      nonce,
      exp: expiresAt.toISOString(),
      sig: firma,
    });

    return {
      id: createHash('sha256').update(`${nonce}:${expiresAt.toISOString()}`).digest('hex'),
      puntoId: this.id,
      nonce,
      codigoCorto,
      expiresAt: expiresAt.toISOString(),
      qrPayload,
    };
  }

  validarCodigo(received: string, expected: string): boolean {
    const receivedBytes = Buffer.from(received);
    const expectedBytes = Buffer.from(expected);
    return (
      receivedBytes.length === expectedBytes.length &&
      timingSafeEqual(receivedBytes, expectedBytes)
    );
  }

  getNombre(): string {
    return this.nombre;
  }
}
