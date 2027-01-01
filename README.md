# Fichaje V1

Aplicación PWA para registrar fichajes presenciales en dos locaciones y fichajes remotos autorizados.

## Entregables implementados

- Esquema PostgreSQL, RLS y bucket privado en `supabase/schema.sql`.
- Dominio POO en `src/domain/`.
- Código base de Next.js App Router y rutas principales.
- Flujo inicial de emisión QR/código corto bajo demanda.

## Seguridad

### QR/código corto

1. Cada pantalla queda fija a un punto mediante `/punto/{id}` y muestra su nombre; no permite elegir otro punto públicamente.
2. Se crea un `nonce` aleatorio y un código de 8 dígitos.
3. El payload contiene punto, nonce, expiración, código y HMAC-SHA256.
4. Solo se guardan en PostgreSQL hashes de nonce, código y firma.
5. El QR contiene el mismo código de un solo uso, firmado con HMAC; la cámara y la entrada manual consumen la misma emisión.
6. Cada emisión queda ligada al punto y, por este, a su locación.
7. La vigencia se lee desde `puntos_chequeo.qr_vigencia_segundos`; los puntos nuevos quedan en 60 segundos por defecto y el administrador puede elegir **Usar 1 minuto** en puntos existentes.
8. La emisión se ejecuta solo en el servidor con `SUPABASE_SERVICE_ROLE_KEY`, limita a 10 segundos las renovaciones no consumidas, permite renovar inmediatamente tras un fichaje confirmado e invalida el QR anterior. La clave nunca llega al navegador.
9. Cada punto tiene un empleado responsable configurado por administración. Ese empleado inicia sesión una vez para vincular el navegador como kiosco; la vinculación no se puede repetir hasta que un administrador desvincule el equipo.
10. La emisión y consulta del QR requieren la cookie `HttpOnly` del navegador vinculado y que el empleado responsable siga asignado al punto. Copiar solamente `/punto/{id}` a otro equipo no permite abrir el QR.
11. El kiosco queda vinculado al navegador/perfil donde se registró, no a una identidad física infalsificable del hardware. Alguien con acceso al perfil del navegador podría copiar sus datos; además, un QR visible todavía puede fotografiarse, aunque sigue siendo de un solo uso y con vencimiento.
10. La pantalla comprueba el estado de su emisión y crea el siguiente QR cuando el fichaje se confirma. Si vence sin usarse, conserva el QR visible, avisa que expiró y espera la actualización manual; abrir el enlace sin completar el fichaje no invalida el QR.

### Fichaje presencial

- El primer fichaje de cada día en Argentina siempre es `INGRESO`. Los siguientes alternan según el último evento de ese mismo día; un ingreso sin egreso queda registrado como tal y no se cierra automáticamente al cambiar el día.
- Se permiten varios pares de entrada/salida en el mismo día.
- Cada evento guarda la locación y el punto asignados al empleado.
- La RPC bloquea el empleado y consume la emisión junto con la inserción del fichaje, con clave de idempotencia y límite de intentos. Un trigger valida que el punto y la locación coincidan con el único punto asignado al empleado.
- El QR es un enlace a `/fichar` con el payload firmado. El empleado lo escanea con la cámara normal del teléfono; la página conserva el QR mientras confirma el fichaje con Passkey.
- La entrada manual del código corto sigue disponible como alternativa.
- El escaneo con la cámara nativa requiere HTTPS para teléfonos; `localhost` solo funciona en el mismo dispositivo.

### Passkey/WebAuthn

- El inicio y registro usan Passkeys de Supabase Auth; el SDK requerido es `@supabase/supabase-js` 2.105 o superior.
- Cada empleado debe existir y tener el email confirmado en Supabase Auth antes de registrar su Passkey.
- El primer acceso usa el enlace de invitación por email para confirmar la cuenta y registrar una Passkey.
- Los administradores y los empleados activos designados como responsables de un kiosco pueden ingresar con email y contraseña. El responsable solo accede al kiosco de su único punto asignado; no obtiene permisos de administración. La primera contraseña se configura o restablece desde `/login` mediante un enlace único. Cada fichaje sigue requiriendo Passkey.
- Cada fichaje, tanto por QR como por código manual, requiere una autenticación Passkey reciente; una sesión iniciada solo con email no autoriza el fichaje.
- La clave privada y la biometría permanecen en el dispositivo del empleado.
- Las tablas `passkey_credenciales` y `web_authn_challenges` pertenecen al diseño inicial y no participan en el flujo actual de Supabase Auth.

### Administración de empleados

- El panel requiere un perfil con rol `ADMIN` y separa la gestión en Empleados (alta o modificación), Locaciones y accesos, y Resúmenes.
- El alta requiere un DNI/legajo único entre empleados, invita por email y crea su perfil, configuración remota y jornada semanal. La edición también exige ese identificador.
- Cada empleado tiene asignado exactamente un punto activo para fichar; la restricción se verifica también en PostgreSQL.
- Cada punto tiene un empleado responsable del alta del kiosco y un equipo vinculado. El administrador puede revocar esa vinculación al reemplazar el dispositivo.
- Los horarios se configuran por día; la tolerancia y pausa son ajustables por empleado.
- En el alta, las vacaciones del año calendario se calculan según la antigüedad al 31 de diciembre: 14, 21, 28 o 35 días. Para menos de seis meses se cargan los días efectivamente trabajados y se computa uno cada 20 días; los días ya tomados se ingresan manualmente. El resultado se guarda en `empleados.vacaciones` sin migración adicional.
- Los empleados existentes se editan desde su ficha desplegable: datos personales y de contacto, DNI/legajo, estado civil, grupo familiar, jornada, modalidad y saldo vacacional manual por período. Los datos de hijos quedan en una tabla con RLS; el guardado del perfil, jornada, vacaciones e hijos se realiza de forma transaccional.
- Los resúmenes muestran la dotación por estado, las horas planificadas por semana de empleados activos y los saldos disponibles de vacaciones. No equivalen a horas efectivamente fichadas.
- La interfaz administrativa usa una paleta oscura de negro, blanco y amarillo, con campos compactos para editar fichas existentes.
- `SUPABASE_SERVICE_ROLE_KEY` solo se utiliza en rutas del servidor para invitaciones y emisión pública del QR; nunca debe exponerse al navegador.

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
Configura `APP_BASE_URL` como origen público estable de la aplicación (por ejemplo, `https://fichaje-alpha.vercel.app`), nunca como URL de un deployment Preview protegido. Las invitaciones y los QR usan ese origen; en producción ambas operaciones fallan explícitamente si falta esta configuración.

## Supabase

1. En **Authentication > URL Configuration**, configura el Site URL como `https://fichaje-alpha.vercel.app` y permite `http://localhost:3000/auth/callback` y `https://fichaje-alpha.vercel.app/auth/callback` (reemplaza el dominio si cambia). En **Authentication > Email Templates > Reset Password**, usa un enlace que verifique el token hash: `<a href="{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&amp;type=recovery&amp;next=%2Fauth%2Fconfigurar-contrasena">Configurar contraseña</a>`. No uses `{{ .ConfirmationURL }}` en esta plantilla. Las demás plantillas pueden conservar `{{ .ConfirmationURL }}`; no escribas una URL de Vercel Preview manualmente.
2. En **Authentication → Passkeys**, habilita Passkey. Para desarrollo local usa RP ID `localhost` y origen `http://localhost:3000`. En producción usa el dominio HTTPS real como RP ID y origen. Mantén estable el RP ID después de registrar credenciales.
3. En un proyecto nuevo, ejecutar `supabase/schema.sql` en SQL Editor. Si el esquema ya está creado, aplicar solo las migraciones pendientes de `supabase/migrations/` en orden; no volver a ejecutar el esquema completo. La migración de DNI hace obligatorio y único el identificador de los empleados nuevos y editados. Antes de aplicarla, completa los DNI faltantes de empleados existentes y resuelve duplicados. La migración `20261230090000_restringir_kioscos_y_puntos_empleado.sql` agrega la vinculación de kioscos y aplica el control de punto único en PostgreSQL; al desplegarla, los empleados deben tener asignado exactamente un punto antes de volver a fichar.
4. Crear el primer usuario desde **Authentication → Users** y agregar su perfil desde SQL Editor usando el UUID de Auth, nombre, apellido y rol `ADMIN`.
5. En Vercel, configurar en el entorno **Production** `APP_BASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `PUNTO_HMAC_SECRET`; las variables Supabase públicas (`NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`) también deben corresponder al proyecto correcto. `APP_BASE_URL` debe ser el dominio público estable, no el host de Preview.
6. El administrador crea empleados, locaciones y puntos de chequeo desde `/admin`; al crear o editar accesos debe asignar exactamente un punto de fichaje activo a cada empleado. En **Locaciones y accesos → Puntos de chequeo y QR**, asigna a cada punto su empleado responsable y configura un minuto de vigencia si corresponde. En el equipo físico, abre `/punto/{id}`, inicia sesión con ese empleado responsable y selecciona **Registrar este equipo como kiosco**. Luego la pantalla emite el QR y se puede dejar abierta en ese equipo. Muestra la hora de Argentina y el tiempo restante del QR; ofrece actualización manual y renovación tras el fichaje confirmado. Para reemplazar el equipo, el administrador usa **Desvincular equipo del kiosco** y el nuevo navegador se registra de nuevo. El kiosco permite elegir fondo oscuro o blanco y guarda esa preferencia en el navegador. Cada empleado solo puede fichar en su punto asignado; el servidor sigue determinando INGRESO/EGRESO según su último fichaje.
7. El administrador puede iniciar sesión desde `/login` con su email y contraseña. El empleado activo designado como responsable del kiosco también puede ingresar con contraseña para vincular el equipo de su punto; no obtiene acceso al panel administrativo. Para establecer la contraseña por primera vez, solicita un enlace desde `/login`; luego no necesita el correo para cada ingreso. El responsable registra el kiosco desde la computadora dedicada y sigue fichando como empleado con Passkey. Los demás empleados pueden solicitar un enlace para ingresar o registrar su Passkey.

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
