# Recorridos de usuario: Fichaje

> Recorridos hipotéticos basados en el producto y los requisitos conversados. Validar pensamientos, emociones y tiempos mediante pruebas con empleados y administradores.

## Empleado: registrar un movimiento

**Persona:** empleado que llega o se retira, posiblemente desde una locación diferente a la de su movimiento anterior.
**Contexto:** teléfono en el lugar de trabajo; puede haber prisa, brillo intenso o conectividad inestable.
**Éxito:** fichaje confirmado con identidad, movimiento, hora y punto correctos.

| Etapa | Acción | Pensamiento / emoción hipotética | Fricción posible | Oportunidad de diseño |
|---|---|---|---|---|
| Llegada | Busca el QR del punto en la computadora fija | “¿Este es el punto correcto?” | QR pequeño o nombre de punto poco visible | Mostrar el nombre del punto con jerarquía clara y QR grande |
| Acceso | Escanea y abre el enlace en el móvil | “¿Tengo que iniciar sesión otra vez?” | Sesión vencida o Passkey aún no registrada | Explicar brevemente el paso de Passkey y ofrecer el enlace de registro |
| Confirmación | Autoriza con Passkey | “¿Qué movimiento va a guardar?” | Confusión sobre ingreso/egreso | Mostrar el movimiento esperado y el punto antes de confirmar |
| Resultado | Lee la confirmación y el historial de hoy | “¿Ya quedó registrado?” | Confirmación débil o sin ubicación | Mensaje textual explícito; mostrar hora, movimiento y locación |
| Recuperación | Reintenta ante QR vencido o error | “¿Tengo que actualizar la pantalla?” | Código vencido, red intermitente o mensaje técnico | Renovación visible del QR; explicar el siguiente paso y permitir reintentar sin duplicar |

## Administrador: preparar un empleado y una locación

**Persona:** administrador que gestiona el alta y prepara el equipo antes de iniciar la operación.
**Éxito:** empleado activo con los puntos correctos y computadora vinculada a la locación deseada.

| Etapa | Acción | Fricción posible | Oportunidad de diseño |
|---|---|---|---|
| Alta | Completa datos y acceso del empleado | Formularios densos o errores tardíos | Agrupar datos relacionados y validar junto al campo |
| Asignación | Selecciona uno o varios puntos en el perfil | No recordar dónde se configura el permiso | Mantener la asignación en la ficha del empleado y describir que admite varios puntos |
| Preparación | Crea el punto y vincula la computadora de la locación | Confundir locación, punto y dispositivo | Mostrar el estado del punto y del equipo en lenguaje claro |
| Comprobación | Abre la pantalla de kiosco y verifica el QR | No saber si está vinculado al lugar correcto | Repetir nombre del punto, estado y vigencia en la pantalla |
| Operación | Atiende una incidencia | No saber si debe volver a configurar | Mostrar recuperación contextual sin requerir un encargado permanente |

## Preguntas para validar

- ¿Los empleados ya tienen una Passkey en el teléfono que usan en el trabajo?
- ¿El nombre comercial del punto coincide con el nombre que reconocen en el día a día?
- ¿Qué ocurre con más frecuencia: QR vencido, sesión cerrada, red intermitente o Passkey no disponible?
- ¿Qué acciones administrativas se realizan desde móvil en lugar de escritorio?
