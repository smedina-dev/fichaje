import { Empleado } from './Empleado';
import { Fichaje, Novedad } from './types';
import { ServicioFichaje } from './ServicioFichaje';

export interface ResultadoCierreMensual {
  periodo: string;
  horasTrabajadasReales: number;
  horasCubiertasPorNovedad: number;
  horasEstandarMensuales: number;
  horasExtrasRemotasAprobadas: number;
  horasExtrasRemotasPendientes: number;
  horasComputables: number;
  diferencia: number;
  estadoSaldo: 'A_FAVOR' | 'FALTANTE' | 'JUSTO';
}

export class ServicioCierreMensual {
  constructor(
    private readonly empleado: Empleado,
    private readonly fichaje: ServicioFichaje,
  ) {}

  cerrar(params: {
    periodo: string;
    fichajes: readonly Fichaje[];
    novedades: readonly Novedad[];
  }): ResultadoCierreMensual {
    const [anio, mes] = params.periodo.split('-').map(Number);
    if (!anio || !mes) throw new Error('Periodo inválido. Formato esperado YYYY-MM.');

    const fichajesMes = params.fichajes.filter((item) => {
      const fecha = new Date(item.fechaHoraServidorUtc);
      return fecha.getUTCFullYear() === anio &&
        fecha.getUTCMonth() + 1 === mes;
    });

    const porDia = new Map<string, Fichaje[]>();
    for (const fichaje of fichajesMes) {
      const fecha = fichaje.fechaHoraServidorUtc.slice(0, 10);
      porDia.set(fecha, [...(porDia.get(fecha) ?? []), fichaje]);
    }
    let horasTrabajadas = 0;
    for (const [, movimientos] of porDia) {
      horasTrabajadas += this.fichaje.horasTrabajadas(movimientos);
    }

    let horasCubiertas = 0;
    for (const novedad of params.novedades) {
      if (!novedad.aprobada) continue;
      if (novedad.fechaDesde.slice(0, 7) > params.periodo &&
          (!novedad.fechaHasta || novedad.fechaHasta.slice(0, 7) > params.periodo)) continue;
      const desde = new Date(novedad.fechaDesde);
      const hasta = novedad.fechaHasta
        ? new Date(novedad.fechaHasta)
        : new Date(Date.UTC(anio, mes, 0));
      const inicioMes = new Date(Date.UTC(anio, mes - 1, 1));
      const finMes = new Date(Date.UTC(anio, mes, 0));
      const inicio = desde > inicioMes ? desde : inicioMes;
      const fin = hasta < finMes ? hasta : finMes;
      for (let cursor = new Date(inicio); cursor <= fin; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
        const fecha = cursor.toISOString().slice(0, 10);
        const dia = new Date(`${fecha}T12:00:00Z`).getUTCDay();
        if (this.empleado.jornada.diasLaborables.includes(dia)) {
          horasCubiertas += novedad.horasCubiertasPorDia ??
            (this.empleado.jornada.horasSemanales ?? 40) / 5;
        }
      }
    }

    const remotasAprobadasPorDia = new Map<string, Fichaje[]>();
    let pendientes = 0;
    for (const item of fichajesMes) {
      if (!item.esExtraRemota) continue;
      if (item.estadoExtra === 'PENDIENTE') pendientes += 1;
      if (item.estadoExtra !== 'APROBADA') continue;
      const fecha = item.fechaHoraServidorUtc.slice(0, 10);
      remotasAprobadasPorDia.set(fecha, [
        ...(remotasAprobadasPorDia.get(fecha) ?? []),
        item,
      ]);
    }
    let horasExtrasRemotasAprobadas = 0;
    for (const [, movimientos] of remotasAprobadasPorDia) {
      horasExtrasRemotasAprobadas += this.fichaje.horasTrabajadas(movimientos);
    }

    const estandar =
      this.empleado.jornada.horasMensuales ??
      ((this.empleado.jornada.horasSemanales ?? 40) * 52 / 12);
    const computables =
      horasTrabajadas + horasCubiertas + horasExtrasRemotasAprobadas;
    const diferencia = computables - estandar;

    return {
      periodo: params.periodo,
      horasTrabajadasReales: Number(horasTrabajadas.toFixed(2)),
      horasCubiertasPorNovedad: Number(horasCubiertas.toFixed(2)),
      horasEstandarMensuales: Number(estandar.toFixed(2)),
      horasExtrasRemotasAprobadas: Number(horasExtrasRemotasAprobadas.toFixed(2)),
      horasExtrasRemotasPendientes: pendientes,
      horasComputables: Number(computables.toFixed(2)),
      diferencia: Number(diferencia.toFixed(2)),
      estadoSaldo: diferencia > 0 ? 'A_FAVOR' : diferencia < 0 ? 'FALTANTE' : 'JUSTO',
    };
  }
}
