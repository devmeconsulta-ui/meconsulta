export const clinicalLegacyTables = ["prontuarios_paciente", "receituarios_paciente", "atestados_paciente", "laudos_paciente", "exames_paciente", "encaminhamentos_paciente", "relatorios_paciente"];

/** Old exports contain both structured forms and free clinical text. */
export function legacyClinicalContent(raw: Record<string, unknown>, visibleFields: string[]): Record<string, unknown> {
  const field = ["prontuario","receituario","atestado","laudo","exame","encaminhamento","relatorio"].find(key => raw[key] != null);
  if (field) {
    const value = raw[field];
    if (typeof value === "string" || Array.isArray(value)) return { conteudo: value };
    if (value && typeof value === "object") return value as Record<string, unknown>;
  }
  return Object.fromEntries(Object.entries(raw).filter(([key]) => visibleFields.includes(key)));
}
