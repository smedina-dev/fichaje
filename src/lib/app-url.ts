export function resolverOrigenAplicacion(origenSolicitud: string): string | null {
  const origenConfigurado = process.env.APP_BASE_URL;
  const requiereHttps = process.env.NODE_ENV === 'production';
  if (!origenConfigurado) return requiereHttps ? null : origenSolicitud;

  try {
    const url = new URL(origenConfigurado);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.pathname !== '/' && url.pathname !== '') ||
      (requiereHttps && url.protocol !== 'https:')
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}
