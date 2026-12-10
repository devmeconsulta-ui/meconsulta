import { supabase } from "@/integrations/supabase/client";
import { photoSessionHeaders } from "@/lib/prontuarioFotos";

export interface LegacyPerson {
  lote_id: string; origem_id: string; grupo_id: string; paciente_id: string | null;
  nome: string; cpf: string | null; telefone: string | null; nascimento: string | null;
  identidade_status: "vinculado" | "novo" | "revisar"; atendimentos: number; documentos: number;
  motivo_ativacao_pendente?: string | null;
}
export interface LegacyEvent {
  lote_id: string; tabela: string; origem_id: string; criado_em_origem: string | null;
  autor?: string | null; agendamento_origem_id?: string | null; status?: string | null;
  dados?: Record<string, unknown>;
}
export async function legacyRequest<T>(body: Record<string, unknown>): Promise<T> {
  const headers = photoSessionHeaders();
  if (!headers["x-photo-session"]) throw new Error("Entre novamente para acessar o histórico importado.");
  const { data, error } = await supabase.functions.invoke("historico-legado", { body, headers });
  if (error) {
    let message = "Não foi possível consultar o histórico importado.";
    if (error.context instanceof Response) { try { message = (await error.context.json()).error || message; } catch { /* Resposta sem JSON. */ } }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}
export const legacyTitles: Record<string, string> = {
  prontuarios_paciente:"Prontuário",receituarios_paciente:"Receita",atestados_paciente:"Atestado",
  laudos_paciente:"Laudo",exames_paciente:"Solicitação de exame",encaminhamentos_paciente:"Encaminhamento",
  relatorios_paciente:"Relatório",agendamentos:"Atendimento",agendamentos_procedimentos:"Procedimento",
  contas_receber:"Recebimento histórico",contas_pagar:"Pagamento histórico",pessoas_carteiras_planos_convenio:"Carteirinha de convênio",
};
// Legacy timestamps have no confirmed offset. Show their recorded wall time;
// parsing them as UTC would move appointments to a different hour or day.
export function legacyDate(value?: string | null) {
  if (!value) return "Data não informada";
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}:\d{2}))?/);
  return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? " " + m[4] : ""}` : value;
}
