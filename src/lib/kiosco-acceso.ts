function esObjeto(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function leerAsignacionUnicaKiosco(value: unknown) {
  if (!esObjeto(value)) return null;

  const puntos = value.puntos;
  const locaciones = value.locaciones;
  if (
    !Array.isArray(puntos) ||
    puntos.length !== 1 ||
    typeof puntos[0] !== 'string' ||
    !Array.isArray(locaciones) ||
    !locaciones.every((locacion): locacion is string => typeof locacion === 'string')
  ) {
    return null;
  }

  return { puntoId: puntos[0], locaciones };
}
