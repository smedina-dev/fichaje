# Fichaje V1

Aplicación PWA para registrar fichajes presenciales en dos locaciones y fichajes remotos autorizados.

## Entregables implementados

- Esquema PostgreSQL, RLS y bucket privado en `supabase/schema.sql`.
- Dominio POO en `src/domain/`.
- Código base de Next.js App Router y rutas principales.
- Flujo inicial de emisión QR/código corto bajo demanda.

## Seguridad

### QR/código corto

1. El punto genera una emisión al pulsar el botón.
2. Se crea un `nonce` aleatorio y un código de 8 dígitos.
3. El payload contiene punto, nonce, expiración y HMAC-SHA256.
4. Solo se guardan en PostgreSQL hashes de nonce, código y firma.
5. La lectura consume la emisión con una RPC de PostgreSQL dentro de una ventana y una sola vez.
6. El QR y el código son equivalentes; ambos quedan ligados al punto configurado.
7. La vigencia se lee desde `puntos_chequeo.qr_vigencia_segundos`.

### Passkey/WebAuthn

- El inicio y registro usan Passkeys de Supabase Auth; el SDK requerido es `@supabase/supabase-js` 2.105 o superior.
- Cada empleado debe existir y tener el email confirmado en Supabase Auth antes de registrar su Passkey.
- El primer acceso usa un enlace de email; después el usuario puede ingresar con su Passkey.
- La clave privada y la biometría permanecen en el dispositivo del empleado.
- Las tablas `passkey_credenciales` y `web_authn_challenges` pertenecen al diseño inicial y no participan en el flujo actual de Supabase Auth.

### Administración de empleados

- El panel requiere un perfil con rol `ADMIN`.
- El alta invita al empleado por email y crea su perfil, configuración remota y jornada semanal.
- Los horarios se configuran por día; la tolerancia y pausa son ajustables por empleado.
- `SUPABASE_SERVICE_ROLE_KEY` solo se utiliza en la ruta servidor de invitaciones y nunca debe exponerse al navegador.

### Reloj e identidad

- El servidor configura `fecha_hora_servidor` con `timestamptz`.
- Argentina se presenta con `America/Argentina/Buenos_Aires`.
- RLS permite al empleado leer su perfil; solo el administrador puede crear o modificar perfiles.
- Los certificados quedan en `certificados-medicos`, privado y sin URL pública permanente.
- Las correcciones obligatorias se almacenan con actor, motivo y valores anterior/nuevo.

## Estructura

```text
src/
  app/
    punto/[id]/             Pantalla pública del punto
    fichar/                 Ingreso por QR/código y vista personal
    admin/                  Administración
    api/puntos/[id]/emision/ Emisión bajo demanda
  components/
  domain/
    Empleado.ts
    PuntoChequeo.ts
    ServicioFichaje.ts
    CalculadoraVacaciones.ts
    ServicioCierreMensual.ts
    AdminContador.ts
  lib/supabase/
public/
supabase/schema.sql
```

## Variables de entorno

Copiar `.env.example` a `.env.local` y completar valores reales.

No publiques `SUPABASE_SERVICE_ROLE_KEY` ni `PUNTO_HMAC_SECRET`.
Las opciones del Relying Party de Passkey se configuran en Supabase Auth, no en variables de entorno.

## Supabase

1. En **Authentication → URL Configuration**, configura el Site URL y permite los callbacks `http://localhost:3000/auth/callback` y el callback HTTPS de producción.
2. En **Authentication → Passkeys**, habilita Passkey. Para desarrollo local usa RP ID `localhost` y origen `http://localhost:3000`. En producción usa el dominio HTTPS real como RP ID y origen. Mantén estable el RP ID después de registrar credenciales.
3. En un proyecto nuevo, ejecutar `supabase/schema.sql` en SQL Editor. Si el esquema ya está creado, ejecutar solo `supabase/migrations/20261216230000_secure_profiles_rls.sql`; no volver a ejecutar el esquema completo.
4. Crear el primer usuario desde **Authentication → Users** y agregar su perfil desde SQL Editor usando el UUID de Auth, nombre, apellido y rol `ADMIN`.
5. Configurar `SUPABASE_SERVICE_ROLE_KEY` como variable privada del servidor para permitir que el panel invite empleados.
6. El administrador crea empleados desde `/admin`; cada invitación lleva al alta de Passkey en el teléfono del empleado.
7. El usuario también puede solicitar el enlace desde `/login`; luego de registrar su Passkey, ingresa con ella.

## Desarrollo

```powershell
npm install
npm run typecheck
npm run dev
```

## Despliegue económico

- Aplicación: Vercel Hobby.
- Base de datos y Storage: proyecto Supabase gratuito o plan de bajo costo.
- Configurar dominio HTTPS para WebAuthn.
- Aplicar las mismas variables de entorno en Vercel.
- Ejecutar la migración una sola vez y no exponer la service role al navegador.
