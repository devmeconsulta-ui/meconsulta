export interface ClinicPatientEntry {
  paciente: {
    id: string; nome: string; usuario_id?: string | null; telefone?: string | null; cpf?: string | null;
    cidade?: string | null; estado?: string | null; bairro?: string | null;
    data_nascimento?: string | null; foto_url?: string | null; endereco?: string | null;
  };
  consultaCount: number;
  isInterno: boolean;
  hasOnline: boolean;
}
export function mergeOperationalPatients(current: ClinicPatientEntry[], imported: ClinicPatientEntry["paciente"][]) {
  const entries = new Map(current.map(p => [p.paciente.id,p]));
  for (const patient of imported) if (!entries.has(patient.id)) entries.set(patient.id,{
    paciente:patient,consultaCount:0,isInterno:!patient.usuario_id,hasOnline:!!patient.usuario_id,
  });
  return [...entries.values()].sort((a,b)=>String(a.paciente.nome||"").localeCompare(String(b.paciente.nome||""),"pt-BR"));
}
