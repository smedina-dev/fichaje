import { Empleado } from './Empleado';
import { EmisionPunto } from './PuntoChequeo';
import { Fichaje, Modalidad, Movimiento, TramoTrabajo } from './types';

export interface ResultadoFichaje {
  movimiento: Movimiento;
  fichaje: Fichaje;
  jornadaIncompleta: boolean;
  llegadaTarde?: number;
}

export class ServicioFichaje {
  constructor(private readonly empleado: Empleado) {}

  movimientoEsperado(fichajesDelDia: readonly Fichaje[]): Movimiento {
    const ordenados = [...fichajesDelDia].sort(
      (a, b) =>
        Date.parse(a.fechaHoraServidorUtc) -
        Date.parse(b.fechaHoraServidorUtc),
    );
    const ultimo = ordenados.at(-1);
    if (!ultimo) return 'INGRESO';
    return ultimo.movimiento === 'INGRESO' ? 'EGRESO' : 'INGRESO';
  }

  calcularTramos(fichajesDelDia: readonly Fichaje[]): TramoTrabajo[] {
    const ordenados = [...fichajesDelDia].sort(
      (a, b) =>
        Date.parse(a.fechaHoraServidorUtc) -
        Date.parse(b.fechaHoraServidorUtc),
    );
    const tramos: TramoTrabajo[] = [];
    let ingresoActual: Fichaje | undefined;

    for (const fichaje of ordenados) {
      if (fichaje.movimiento === 'INGRESO') {
        if (ingresoActual) {
          tramos.push({
            ingreso: ingresoActual,
            duracionMs: 0,
            incompleto: true,
          });
        }
        ingresoActual = fichaje;
      } else if (ingresoActual) {
        const duracionMs =
          Date.parse(fichaje.fechaHoraServidorUtc) -
          Date.parse(ingresoActual.fechaHoraServidorUtc);
        tramos.push({
          ingreso: ingresoActual,
          egreso: fichaje,
          duracionMs: Math.max(0, duracionMs),
          incompleto: false,
        });
        ingresoActual = undefined;
      }
    }

    if (ingresoActual) {
      tramos.push({
        ingreso: ingresoActual,
        duracionMs: 0,
        incompleto: true,
      });
    }
    return tramos;
  }

  horasTrabajadas(fichajesDelDia: readonly Fichaje[]): number {
    return (
      this.calcularTramos(fichajesDelDia).reduce(
        (total, tramo) => total + tramo.duracionMs,
        0,
      ) / 3600000
    );
  }

  llegadaTarde(fechaHoraServidorUtc: string): number | undefined {
    const horario = this.empleado.jornada.horarioIngreso;
    if (!horario) return undefined;
    const hora = Date.parse(fechaHoraServidorUtc);
    const base = new Date(hora);
    const partes = horario.split(':').map(Number);
    if (partes.length < 2) return undefined;
    const local = new Date(hora - 3 * 3600000);
    const minutosActuales =
      local.getUTCHours() * 60 + local.getUTCMinutes();
    const minutosReferencia = (partes[0] ?? 0) * 60 + (partes[1] ?? 0);
    const limite = minutosReferencia +
      this.empleado.jornada.toleranciaLlegadaMinutos;
    const diferencia = minutosActuales - limite;
    void base;
    return diferencia > 0 ? diferencia : undefined;
  }

  validarAnclajePresencial(
    locacionId: string,
    puntoId: string,
  ): void {
    if (!this.empleado.habilitadoEnPunto(locacionId, puntoId)) {
      throw new Error('El empleado no está habilitado en esta locación/punto.');
    }
  }

  validarEmisionActual(
    emission: EmisionPunto,
    ahoraServidorUtc: Date,
  ): void {
    if (Date.parse(emission.expiresAt) <= ahoraServidorUtc.getTime()) {
      throw new Error('La emisión del punto expiró.');
    }
  }

  crearRegistro(params: {
    movimiento: Movimiento;
    modalidad: Modalidad;
    fechaHoraServidorUtc: string;
    locacionId?: string;
    puntoId?: string;
  }): Fichaje {
    if (
      params.modalidad === 'REMOTO' &&
      !this.empleado.puedeFicharRemoto()
    ) {
      throw new Error('La política remota no permite fichar desde casa.');
    }
    const esExtraRemota =
      params.modalidad === 'REMOTO' &&
      params.movimiento === 'EGRESO' &&
      this.empleado.esDiaHomeOffice(
        params.fechaHoraServidorUtc.slice(0, 10),
      );

    return {
      id: crypto.randomUUID(),
      empleadoId: this.empleado.id,
      movimiento: params.movimiento,
      modalidad: params.modalidad,
      locacionId: params.locacionId,
      puntoId: params.puntoId,
      fechaHoraServidorUtc: params.fechaHoraServidorUtc,
      esExtraRemota,
      estadoExtra: esExtraRemota ? 'PENDIENTE' : undefined,
      idempotencyKey: crypto.randomUUID(),
    };
  }
}
