# Especificación de flujo: Fichaje

## Objetivo

Permitir que empleados registren movimientos en los puntos que tienen asignados y que administradores preparen empleados y kioscos con una configuración comprensible. Esta especificación documenta el diseño objetivo; no reemplaza las reglas de autorización del servidor.

## Flujo del empleado

1. **Entrada:** escanea el QR del kiosco o abre `/fichar`.
2. **Identidad:** confirma con una Passkey. Si todavía no la registró, puede pedir un enlace por email y completar el registro.
3. **Revisión:** cuando corresponda, entiende qué movimiento se registrará y en qué punto.
4. **Confirmación:** envía el fichaje una vez.
5. **Resultado:** recibe una confirmación textual y puede revisar los registros del día.
6. **Recuperación:** si falla la red o vence el QR, ve el problema y el siguiente paso. Un reintento no debe crear un registro duplicado.

## Flujo del administrador

1. Inicia sesión con su cuenta administradora.
2. Crea o edita el empleado y asigna los puntos permitidos en su perfil.
3. Crea el punto de chequeo asociado a una locación.
4. Vincula la computadora fija usando el proceso temporal de autorización.
5. Verifica desde esa computadora que se muestran el nombre del punto y el QR vigente.

## Especificación de la pantalla de kiosco

- Mantener una pantalla de un solo propósito, sin navegación administrativa.
- Dar prioridad visual al nombre del punto, la instrucción de escaneo y el QR.
- Mostrar tiempo de vigencia y código alternativo con contraste suficiente.
- Comunicar si la computadora aún no está vinculada o si hay un error de emisión.
- Al vencer el QR, emitir uno nuevo automáticamente y mantener visible la renovación.
- Ofrecer tema claro u oscuro sin sacrificar contraste ni legibilidad.

## Principios de diseño

- **Una acción principal por contexto:** Passkey para el fichaje habitual; acciones por email claramente secundarias.
- **Jerarquía consistente:** título, contexto del punto, tarea, resultado y recuperación.
- **Estados visibles:** explicar carga, éxito, error y deshabilitado con texto; no depender solamente del color.
- **Lenguaje directo:** describir qué ocurrió y qué puede hacer la persona a continuación.
- **Diseño adaptable:** botones y campos cómodos en móvil; paneles y formularios legibles en escritorio; QR visible a distancia en kiosco.

## Accesibilidad base

Aunque no se informaron necesidades particulares, usar WCAG 2.2 AA como línea base:

- Contraste de texto normal de al menos 4.5:1 y de texto grande de al menos 3:1.
- Indicador de foco visible y navegación completa por teclado.
- Etiquetas asociadas a cada campo; no depender del placeholder como etiqueta.
- Objetivos táctiles de al menos 44 × 44 px cuando sea posible.
- Mensajes de estado anunciables por lector de pantalla y errores con instrucciones.
- No comunicar éxito, error o disponibilidad solo mediante color o posición.
- Permitir ampliación de texto y reflujo en pantallas estrechas sin perder controles.
- Los controles deshabilitados pueden usar texto gris, pero deben seguir siendo distinguibles y legibles.

## Validación sugerida

Probar con empleados que ya usan Passkey y con personas en su primer acceso; incluir un teléfono, una computadora de kiosco y una pantalla estrecha. Medir tiempo hasta confirmación, errores de selección de punto, recuperación ante QR vencido y solicitudes de ayuda. No interpretar los objetivos de [fichaje-jtbd.md](./fichaje-jtbd.md) como métricas observadas.
