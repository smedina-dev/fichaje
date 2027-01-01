# Fichaje: Jobs to Be Done

## Alcance y evidencia

Este análisis parte del flujo actual del producto y de las necesidades expresadas por el usuario: empleados y administradores, uso en móvil, escritorio y kiosco, y asignación de varios puntos desde el perfil del empleado. No se realizaron entrevistas ni pruebas de usabilidad; las motivaciones y fricciones siguientes son hipótesis para validar.

## Trabajo principal: empleado

**Cuando** llego o termino una jornada, incluso si me muevo entre locaciones, **quiero** registrar el movimiento desde el punto autorizado y confirmar mi identidad de forma sencilla, **para** que el horario quede asociado a la persona, el lugar y el momento correctos sin depender de un encargado.

### Resultados que busca

- Completar el fichaje desde el teléfono con pocos pasos.
- Saber qué movimiento se registró y en qué punto.
- Recuperarse claramente si la sesión, Passkey, conexión o QR no están disponibles.
- Evitar que una ubicación distinta a la asignada produzca un registro incorrecto.

## Trabajo principal: administrador

**Cuando** doy de alta a una persona o preparo una locación, **quiero** configurar el acceso, los puntos permitidos y el kiosco con pasos claros, **para** que el equipo pueda fichar con seguridad sin crear tareas operativas innecesarias.

### Resultados que busca

- Crear y actualizar la ficha del empleado en un solo lugar, incluida su lista de puntos autorizados.
- Vincular una computadora fija al punto correcto y reconocer fácilmente si quedó lista.
- Ver errores de configuración antes de que afecten una jornada.

## Arquetipos de uso

- **Empleado en jornada:** normalmente usa un teléfono; puede estar apurado o tener poca atención disponible. Un transportista puede comenzar y finalizar en puntos distintos.
- **Administrador:** configura personas, horarios y locaciones desde una computadora, aunque también puede consultar el sistema en móvil.
- **Kiosco fijo:** computadora compartida y pantalla visible en una locación; debe mostrar el punto y el QR vigente sin exponer datos personales.

Los niveles de experiencia tecnológica y las necesidades de asistencia no están confirmados; conviene validar ambos con usuarios reales.

## Solución actual y fricciones a vigilar

- El empleado abre el acceso desde el enlace del QR o inicia sesión, confirma con Passkey y consulta el resultado.
- El QR tiene vigencia limitada. La pantalla debe comunicar el vencimiento y mantener visible un código alternativo legible.
- Administradores gestionan varios formularios y estados. La claridad de etiquetas, mensajes de guardado y ubicación de cada ajuste es crítica.
- La asignación de puntos pertenece al perfil del empleado; el kiosco se configura una vez por computadora y punto.

## Criterios de éxito propuestos

Son objetivos para una futura prueba, no resultados medidos:

- Un empleado que ya registró Passkey completa el fichaje en menos de 30 segundos en condiciones normales.
- El empleado puede distinguir el resultado registrado y el punto asociado sin pedir ayuda.
- El administrador puede confirmar visualmente que un empleado tiene el punto correcto y que el kiosco está vinculado.
- Los errores indican una acción de recuperación concreta, sin depender solo del color.
