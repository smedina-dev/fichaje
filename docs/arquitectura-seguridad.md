# Arquitectura técnica y flujo seguro

## Capa MVC

- **Modelos/acceso**: repositorios Supabase y tipos PostgreSQL.
- **Dominio**: entidades y servicios tipados sin dependencias de Next.
- **Controladores**: Route Handlers y Server Actions realizan autenticación, validan parámetros y persisten.
- **Vistas**: componentes sin cálculos complejos ni consultas directas.

## Emisión y consumo

```text
[Punto] -> POST autenticado
       -> validar punto activo
       -> generar nonce/código
       -> firmar payload HMAC-SHA256
       -> insertar hashes + expiración
       -> mostrar QR/código

[Empleado] -> escanea QR o escribe código
          -> iniciar challenge WebAuthn
          -> navegador firma challenge
          -> servidor verifica origen/rpId/contador/firma
          -> RPC consume_emision_punto
          -> obtener timestamp del servidor
          -> insertar fichaje una vez
```

El QR no contiene identificadores personales ni datos sensibles. El QR y el código no permiten fichar sin Passkey del empleado.

## Anclaje presencial

El punto se obtiene desde el nonce/código consumido, no desde una selección libre del empleado. `empleado.regla_puntos` restringe locaciones y puntos por configuración. Los puntos físicos quedan asociados a una de las dos locaciones.

## Remoto

Un fichaje remoto requiere que la política remota lo permita y que el dispositivo corresponda a una credencial autorizada. En dispositivo notebook la credencial debe ser `NOTEBOOK_TRABAJO`.

## Horas extras remotas

El servidor crea el movimiento con `es_extra_remota = true` y estado inicial `PENDIENTE`. Solo el cierre mensual puede aprobarlo/rechazarlo. La vista personal no calcula ni expone pendientes como horas aprobadas.

## Errores y replay

- Expiración corta, validación y consumo transaccional.
- Idempotency key única por empleado y operación.
- Challenges consumidos una sola vez.
- Contador WebAuthn impide reutilizar credenciales clonadas.
- Un mismo movimiento no puede volver a generarse por retries.
