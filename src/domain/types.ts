export type EstadoEmpleado = 'ACTIVO' | 'INACTIVO' | 'LICENCIA';
export type PoliticaRemota =
  | 'SOLO_PRESENCIAL'
  | 'HIBRIDO'
  | 'REMOTO_PERMANENTE';
export type Movimiento = 'INGRESO' | 'EGRESO';
export type Modalidad = 'PRESENCIAL' | 'REMOTO';
export type TipoDispositivo = 'MOVIL_PERSONAL' | 'NOTEBOOK_TRABAJO';

export interface JornadaEstandar {
  id: string;
  nombre: string;
  regimen: 'DIARIA' | 'SEMANAL' | 'MENSUAL';
  horarioIngreso?: string;
  horarioSalida?: string;
  toleranciaLlegadaMinutos: number;
  diasLaborables: number[];
  horasSemanales?: number;
  horasMensuales?: number;
  configuracion: Record<string, unknown>;
}

export interface ResumenVacaciones {
  diasVigentes: number;
  diasGozados: number;
  diasPorVencer: number;
  diasDisponibles: number;
}

export interface DatosEmpleado {
  id: string;
  nombre: string;
  apellido: string;
  dni: string;
  domicilioReal: string;
  fechaIngreso: string;
  estado: EstadoEmpleado;
  jornadaEstandar: JornadaEstandar;
  politicaRemota: PoliticaRemota;
  permiteExtrasRemotas: boolean;
  diasHomeOffice: string[];
  reglaPuntos: ReglaPuntos;
  vacaciones: ResumenVacaciones;
  dispositivos: DispositivoAutorizado[];
}

export interface DispositivoAutorizado {
  id: string;
  tipo: TipoDispositivo;
  activa: boolean;
}

export interface ReglaPuntos {
  locaciones: string[];
  puntos: string[];
  modo: 'RESTRINGIDO' | 'SIN_RESTRICCION';
}

export interface Fichaje {
  id: string;
  empleadoId: string;
  movimiento: Movimiento;
  modalidad: Modalidad;
  locacionId?: string;
  puntoId?: string;
  fechaHoraServidorUtc: string;
  esExtraRemota: boolean;
  estadoExtra?: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
  idempotencyKey: string;
}

export interface TramoTrabajo {
  ingreso: Fichaje;
  egreso?: Fichaje;
  duracionMs: number;
  incompleto: boolean;
}

export interface Novedad {
  id: string;
  empleadoId: string;
  tipo: 'ENFERMEDAD_PARTICULAR' | 'ENFERMEDAD_ART' | 'LICENCIA';
  fechaDesde: string;
  fechaHasta?: string;
  horasCubiertasPorDia?: number;
  aprobada: boolean;
  certificadoPath?: string;
}

