import {
  DatosEmpleado,
  DispositivoAutorizado,
  JornadaEstandar,
  ResumenVacaciones,
  TipoDispositivo,
} from './types';

export class Empleado {
  constructor(private readonly datos: DatosEmpleado) {}

  get id(): string {
    return this.datos.id;
  }

  get nombreCompleto(): string {
    return `${this.datos.nombre} ${this.datos.apellido}`;
  }

  validarDispositivoActivo(tipo: TipoDispositivo): DispositivoAutorizado {
    const dispositivo = this.datos.dispositivos.find(
      (item) => item.tipo === tipo && item.activa,
    );
    if (!dispositivo) {
      throw new Error('El dispositivo no está autorizado o fue revocado.');
    }
    return dispositivo;
  }

  habilitadoEnPunto(locacionId: string, puntoId: string): boolean {
    if (this.datos.reglaPuntos.modo === 'SIN_RESTRICCION') return true;
    return (
      this.datos.reglaPuntos.locaciones.includes(locacionId) &&
      (this.datos.reglaPuntos.puntos.length === 0 ||
        this.datos.reglaPuntos.puntos.includes(puntoId))
    );
  }

  esDiaHomeOffice(fechaIso: string): boolean {
    if (this.datos.politicaRemota === 'REMOTO_PERMANENTE') return true;
    if (this.datos.politicaRemota !== 'HIBRIDO') return false;
    const diaSemana = new Date(`${fechaIso}T12:00:00Z`).getUTCDay();
    return this.datos.diasHomeOffice.includes(String(diaSemana));
  }

  puedeFicharRemoto(): boolean {
    return this.datos.politicaRemota !== 'SOLO_PRESENCIAL';
  }

  resumenVacaciones(): ResumenVacaciones {
    const disponibles =
      this.datos.vacaciones.diasVigentes -
      this.datos.vacaciones.diasGozados;
    return {
      ...this.datos.vacaciones,
      diasDisponibles: Math.max(0, disponibles),
    };
  }

  get jornada(): JornadaEstandar {
    return this.datos.jornadaEstandar;
  }
}
