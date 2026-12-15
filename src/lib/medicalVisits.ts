export function normalizedPatientText(value: string | null | undefined): string {
  return (value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}

export function matchesPatient(patient: { nome?: string | null; cpf?: string | null; telefone?: string | null }, search: string): boolean {
  const term = normalizedPatientText(search);
  if (!term) return true;
  const digits = term.replace(/\D/g, "");
  if (digits.length >= 3 && !/[a-z]/.test(term)) {
    return [patient.cpf, patient.telefone].some(value => (value || "").replace(/\D/g, "").includes(digits));
  }
  const name = normalizedPatientText(patient.nome);
  return term.split(/\s+/).every(part => name.includes(part));
}

export function serviceLabel(visit: { tipo_servico?: string | null; exame_tipo_id?: string | null; exame?: { nome: string } | null }): string {
  if (visit.tipo_servico === "exame" || visit.exame_tipo_id) return visit.exame?.nome ? `Exame: ${visit.exame.nome}` : "Exame";
  return visit.tipo_servico === "retorno" ? "Retorno" : visit.tipo_servico === "procedimento" ? "Procedimento" : "Consulta";
}

interface VisitKey {
  id: string; paciente_id?: string | null; dependente?: { id: string } | null;
  medico_id?: string | null; clinica_id?: string | null; local_id?: string | null;
  agenda_slot_id?: string | null; data_hora: string; tipo_servico?: string | null;
  exame_tipo_id?: string | null; status_consulta: string; origem?: string | null;
}

/** Presentation only: no appointment, payment, or clinical record is merged. */
export function groupMedicalVisits<T extends VisitKey>(visits: T[]): { key: string; items: T[] }[] {
  const groups = new Map<string, { key: string; items: T[] }>();
  for (const visit of visits) {
    const isExam = visit.tipo_servico === "exame" || !!visit.exame_tipo_id;
    const key = isExam && visit.paciente_id ? JSON.stringify([
      visit.paciente_id, visit.dependente?.id, visit.medico_id, visit.clinica_id,
      visit.local_id, visit.agenda_slot_id, visit.data_hora, visit.status_consulta, visit.origem,
    ]) : visit.id;
    const group = groups.get(key);
    if (group) group.items.push(visit);
    else groups.set(key, { key, items: [visit] });
  }
  return [...groups.values()];
}
