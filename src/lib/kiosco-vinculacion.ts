const codigoVinculacionPattern = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/;

export function normalizarCodigoVinculacion(value: unknown) {
  if (typeof value !== 'string' || value.length > 32) return null;
  const codigo = value.toUpperCase().replace(/[\s-]/g, '');
  return codigoVinculacionPattern.test(codigo) ? codigo : null;
}

export function formatearCodigoVinculacion(codigo: string) {
  return `${codigo.slice(0, 4)}-${codigo.slice(4, 8)}-${codigo.slice(8, 12)}`;
}
