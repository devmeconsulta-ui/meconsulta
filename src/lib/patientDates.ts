export function patientDateParts(value?: string | null): [number, number, number] | null {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/);
  if (!match) return null;
  const parts: [number, number, number] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.getFullYear() === parts[0] && date.getMonth() === parts[1] - 1 && date.getDate() === parts[2] ? parts : null;
}

export function formatPatientDate(value?: string | null): string {
  const parts = patientDateParts(value);
  return parts ? `${String(parts[2]).padStart(2,"0")}/${String(parts[1]).padStart(2,"0")}/${parts[0]}` : "Não informado";
}

export function patientAge(value?: string | null, today = new Date()): number | null {
  const parts = patientDateParts(value);
  if (!parts) return null;
  const age = today.getFullYear() - parts[0] - (today.getMonth()+1 < parts[1] || (today.getMonth()+1 === parts[1] && today.getDate() < parts[2]) ? 1 : 0);
  return age >= 0 ? age : null;
}
