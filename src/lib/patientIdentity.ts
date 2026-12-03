export interface PatientIdentity {
  nome: string;
  cpf?: string | null;
  telefone?: string | null;
  data_nascimento?: string | null;
}
export const normalizePatientName = (name: string) => name.normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();
export const documentDigits = (value?: string | null) => (value || "").replace(/\D/g, "");
export function normalizePatientPhone(value?: string | null) {
  const digits = documentDigits(value);
  return digits.length > 11 && digits.startsWith("55") ? digits.slice(2) : digits;
}
/** A name alone, or a family phone alone, never establishes patient identity. */
export function samePatientIdentity(a: PatientIdentity, b: PatientIdentity) {
  if (!normalizePatientName(a.nome) || normalizePatientName(a.nome) !== normalizePatientName(b.nome)) return false;
  const cpfA = documentDigits(a.cpf), cpfB = documentDigits(b.cpf);
  if (cpfA && cpfB && cpfA !== cpfB) return false;
  if (a.data_nascimento && b.data_nascimento && a.data_nascimento.slice(0, 10) !== b.data_nascimento.slice(0, 10)) return false;
  const sameCpf = cpfA.length === 11 && !/^(\d)\1+$/.test(cpfA) && cpfA === cpfB;
  const phoneA = normalizePatientPhone(a.telefone), phoneB = normalizePatientPhone(b.telefone);
  return sameCpf || (phoneA.length >= 10 && phoneA === phoneB);
}
