export interface DashboardConsulta {
  id: string;
  data_hora: string;
  data_pagamento: string | null;
  valor_consulta: number | string | null;
  status_pagamento: string | null;
  status_consulta: string | null;
  finalizado_medico?: boolean | null;
  origem: string | null;
  paciente_id?: string | null;
  nome_paciente_consulta?: string | null;
  paciente?: { nome: string } | null;
  medico?: { nome: string } | null;
}

export function noPeriodo(data: string, inicio: Date, fim: Date) {
  const tempo = Date.parse(data);
  return tempo >= inicio.getTime() && tempo <= fim.getTime();
}

// Somar centavos evita diferenças de arredondamento entre o total e os detalhes.
export function somarConsultas(consultas: DashboardConsulta[]) {
  return consultas.reduce((total, c) => total + Math.round((Number(c.valor_consulta) || 0) * 100), 0) / 100;
}

export function separarFinanceiro(consultas: DashboardConsulta[], inicio: Date, fim: Date) {
  const unicas = [...new Map(consultas.map((c) => [c.id, c])).values()];
  // Recebimentos seguem o dia da entrada do dinheiro, mesmo se o atendimento for de outro período.
  const recebidos = unicas.filter((c) => c.status_pagamento === "pago" && noPeriodo(c.data_pagamento || c.data_hora, inicio, fim));
  const pendentes = unicas.filter((c) => c.status_pagamento === "pendente" && c.status_consulta !== "cancelada" && noPeriodo(c.data_hora, inicio, fim));
  const atendida = (c: DashboardConsulta) => c.finalizado_medico || c.status_consulta === "concluida" || c.status_consulta === "atendida_medico";
  const atendidos = pendentes.filter(atendida);
  const naoAtendidos = pendentes.filter((c) => !atendida(c));
  const faltas = naoAtendidos.filter((c) => c.status_consulta === "nao_compareceu" || c.status_consulta === "faltou");
  const agendados = naoAtendidos.filter((c) => c.status_consulta !== "nao_compareceu" && c.status_consulta !== "faltou");
  return {
    recebidos, pendentes, atendidos, naoAtendidos, faltas, agendados,
    online: recebidos.filter((c) => c.origem === "online"),
    interno: recebidos.filter((c) => c.origem !== "online"),
    semDataPagamento: recebidos.filter((c) => !c.data_pagamento).length,
  };
}

export async function carregarPaginas<T>(buscar: (inicio: number, fim: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const todas: T[] = [];
  const tamanho = 500;
  for (let inicio = 0; ; inicio += tamanho) {
    const { data, error } = await buscar(inicio, inicio + tamanho - 1);
    if (error) throw error;
    todas.push(...(data || []));
    if (!data || data.length < tamanho) return todas;
  }
}
