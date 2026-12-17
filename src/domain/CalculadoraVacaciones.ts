import { Empleado } from './Empleado';
import { Novedad } from './types';

export class CalculadoraVacaciones {
  calcularDiasPorAntiguedad(fechaIngresoIso: string, hoyIso: string): number {
    const ingreso = new Date(`${fechaIngresoIso}T12:00:00Z`);
    const hoy = new Date(`${hoyIso}T12:00:00Z`);
    const dias = Math.floor((hoy.getTime() - ingreso.getTime()) / 86400000);
    const anios = dias / 365.25;
    if (anios < 0.5) return 0;
    if (anios < 5) return 14;
    if (anios < 10) return 21;
    if (anios < 20) return 28;
    return 35;
  }

  cubrirDiaPorNovedad(novedad: Novedad, fechaIso: string): boolean {
    if (!novedad.aprobada) return false;
    return (
      fechaIso >= novedad.fechaDesde &&
      (!novedad.fechaHasta || fechaIso <= novedad.fechaHasta)
    );
  }

  descontarDiasTomados(
    empleado: Empleado,
    diasSolicitados: number,
  ): number {
    const disponibles = empleado.resumenVacaciones().diasDisponibles;
    if (diasSolicitados < 0) throw new Error('Los días solicitados no pueden ser negativos.');
    if (diasSolicitados > disponibles) {
      throw new Error('No existen suficientes días de vacaciones disponibles.');
    }
    return disponibles - diasSolicitados;
  }
}
