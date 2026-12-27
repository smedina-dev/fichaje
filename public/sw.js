self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cachedResponse = await caches.match(event.request);
      if (cachedResponse) return cachedResponse;

      if (event.request.mode === 'navigate') {
        return new Response(
          '<!doctype html><html lang="es"><meta charset="utf-8"><title>Sin conexión</title><body><h1>Sin conexión</h1><p>No se pudo conectar con la aplicación. Comprueba tu conexión e inténtalo de nuevo.</p></body></html>',
          {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          },
        );
      }

      return Response.error();
    }),
  );
});
