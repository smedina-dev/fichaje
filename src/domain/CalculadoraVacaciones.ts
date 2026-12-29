import { Empleado } from './Empleado';
import { Novedad } from './types';

export function anioActualArgentina(): number {
  return Number(
    new Intl.DateTimeFormat('en', {
      timeZone: 'America/Argentina/Buenos_Aires',
      year: 'numeric',
    }).format(new Date()),
  );
}

function leerFecha(fechaIso: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) {
    throw new Error('La fecha de ingreso no es válida.');
  }
  const [anio, mes, dia] = fechaIso.split('-').map(Number);
  const fecha = new Date(0);
  fecha.setUTCFullYear(anio, mes - 1, dia);
  if (
    fecha.getUTCFullYear() !== anio ||
    fecha.getUTCMonth() !== mes - 1 ||
    fecha.getUTCDate() !== dia
  ) {
    throw new Error('La fecha de ingreso no es válida.');
  }
  return fecha;
}

function sumarMeses(fecha: Date, meses: number): number {
  const mesTotal = fecha.getUTCFullYear() * 12 + fecha.getUTCMonth() + meses;
  const anioObjetivo = Math.floor(mesTotal / 12);
  const mesObjetivo = mesTotal % 12;
  const ultimoDia = new Date(0);
  ultimoDia.setUTCFullYear(anioObjetivo, mesObjetivo + 1, 0);
  const resultado = new Date(0);
  resultado.setUTCFullYear(
    anioObjetivo,
    mesObjetivo,
    Math.min(fecha.getUTCDate(), ultimoDia.getUTCDate()),
  );
  return resultado.getTime();
}

export class CalculadoraVacaciones {
  tieneMenosDeSeisMeses(fechaIngresoIso: string, anioPeriodo: number): boolean {
    if (!Number.isInteger(anioPeriodo) || anioPeriodo < 1900 || anioPeriodo > 9999) {
      throw new Error('El año del período de vacaciones no es válido.');
    }
    const ingreso = leerFecha(fechaIngresoIso);
    const finPeriodo = Date.UTC(anioPeriodo, 11, 31);
    if (ingreso.getTime() > finPeriodo) {
      throw new Error('La fecha de ingreso es posterior al período de vacaciones.');
    }
    return sumarMeses(ingreso, 6) > finPeriodo;
  }

  calcularDiasPorAntiguedad(
    fechaIngresoIso: string,
    anioPeriodo: number,
    diasEfectivamenteTrabajados = 0,
  ): number {
    if (
      !Number.isInteger(diasEfectivamenteTrabajados) ||
      diasEfectivamenteTrabajados < 0
    ) {
      throw new Error('Los días efectivamente trabajados deben ser un entero no negativo.');
    }

    const proporcional = this.tieneMenosDeSeisMeses(fechaIngresoIso, anioPeriodo);
    if (proporcional) return Math.floor(diasEfectivamenteTrabajados / 20);

    const ingreso = leerFecha(fechaIngresoIso);
    const finPeriodo = Date.UTC(anioPeriodo, 11, 31);
    if (sumarMeses(ingreso, 240) < finPeriodo) return 35;
    if (sumarMeses(ingreso, 120) < finPeriodo) return 28;
    if (sumarMeses(ingreso, 60) < finPeriodo) return 21;
    return 14;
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
