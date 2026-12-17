import { Empleado } from './Empleado';
import { Novedad } from './types';

export interface RevisionExtras {
  fichajeId: string;
  decision: 'APROBADA' | 'RECHAZADA';
  motivo: string;
}

export class AdminContador {
  revisarExtra(params: RevisionExtras): RevisionExtras {
    if (!params.motivo.trim()) {
      throw new Error('La decisión de horas extra requiere un motivo.');
    }
    return params;
  }

  validarNovedad(novedad: Novedad, certificadoExiste: boolean): void {
    if (
      novedad.tipo !== 'LICENCIA' &&
      novedad.tipo !== 'ENFERMEDAD_PARTICULAR' &&
      novedad.tipo !== 'ENFERMEDAD_ART'
    ) {
      throw new Error('Tipo de novedad inválido.');
    }
    if (!certificadoExiste && novedad.tipo === 'ENFERMEDAD_ART') {
      throw new Error('Una enfermedad ART requiere certificado.');
    }
  }

  revocarDispositivo(
    empleado: Empleado,
    tipo: 'MOVIL_PERSONAL' | 'NOTEBOOK_TRABAJO',
  ): void {
    void empleado;
    void tipo;
  }
}
