import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { separarFinanceiro, somarConsultas } from "@/lib/dashboardFinance";

const titulos = {
  recebidos: "Recebido no período", atendidos: "Atendidos sem baixa",
  naoAtendidos: "Não atendidos sem baixa", pendentes: "Total sem baixa",
  online: "Recebido — online", interno: "Recebido — interno",
  faltas: "Faltas para conferir", agendados: "Agendamentos sem baixa",
};
const situacoes: Record<string, string> = {
  agendada: "Agendada", confirmada: "Confirmada", concluida: "Concluída", atendida_medico: "Atendida",
  cancelada: "Cancelada", aguardando_pagamento: "Aguardando pagamento", aguardando_confirmacao: "Aguardando confirmação",
  atendendo: "Em atendimento", nao_compareceu: "Não compareceu", faltou: "Faltou",
};
const moeda = (valor: number) => valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function DashboardFinanceDetails({ financeiro }: { financeiro: ReturnType<typeof separarFinanceiro> }) {
  const navigate = useNavigate();
  const [tipo, setTipo] = useState<keyof typeof titulos | null>(null);
  const [busca, setBusca] = useState("");
  const linhas = tipo ? financeiro[tipo] : [];
  const recebido = tipo === "recebidos" || tipo === "online" || tipo === "interno";
  const visiveis = linhas.filter((c) => (c.nome_paciente_consulta || c.paciente?.nome || "").toLocaleLowerCase("pt-BR").includes(busca.trim().toLocaleLowerCase("pt-BR")))
    .sort((a, b) => Date.parse(recebido ? b.data_pagamento || b.data_hora : b.data_hora) - Date.parse(recebido ? a.data_pagamento || a.data_hora : a.data_hora));
  return <div className="rounded-xl border p-4 space-y-3">
    <div><h2 className="font-semibold">Conferir os lançamentos</h2><p className="text-sm text-muted-foreground">Abra um grupo para ver os pacientes, as datas e os valores que compõem cada total.</p></div>
    <div className="flex flex-wrap gap-2">{(Object.keys(titulos) as (keyof typeof titulos)[]).map((chave) => <Button key={chave} variant="outline" size="sm" onClick={() => { setBusca(""); setTipo(chave); }}>{titulos[chave]} ({financeiro[chave].length})</Button>)}</div>
    <Dialog open={!!tipo} onOpenChange={(aberto) => { if (!aberto) setTipo(null); }}>
      <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{tipo ? titulos[tipo] : "Lançamentos"}</DialogTitle><DialogDescription>{recebido ? "Selecionados pela data do pagamento. Registros antigos sem essa data usam a data do atendimento." : "Selecionados pela data do atendimento. Sem baixa significa pagamento pendente no sistema: confira o recebimento antes de cobrar."}</DialogDescription></DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-3"><Input className="sm:max-w-xs" aria-label="Buscar paciente nos lançamentos" placeholder="Buscar paciente..." value={busca} onChange={(e) => setBusca(e.target.value)} /><p className="text-sm">{visiveis.length} de {linhas.length} lançamento(s) · <strong>{moeda(somarConsultas(visiveis))}</strong></p></div>
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Paciente / médico</TableHead><TableHead>Atendimento</TableHead>{recebido && <TableHead>Pagamento</TableHead>}<TableHead>Situação</TableHead><TableHead className="text-right">Valor</TableHead></TableRow></TableHeader>
          <TableBody>{visiveis.map((c) => <TableRow key={c.id}>
            <TableCell><p className="font-medium">{c.nome_paciente_consulta || c.paciente?.nome || "Paciente não informado"}</p><p className="text-xs text-muted-foreground">{c.medico?.nome || "Médico não informado"}</p></TableCell>
            <TableCell className="whitespace-nowrap">{format(parseISO(c.data_hora), "dd/MM/yyyy HH:mm")}</TableCell>
            {recebido && <TableCell className="whitespace-nowrap">{format(parseISO(c.data_pagamento || c.data_hora), "dd/MM/yyyy HH:mm")}{!c.data_pagamento && <p className="text-xs text-muted-foreground">Data do atendimento (legado)</p>}</TableCell>}
            <TableCell><p>{situacoes[c.status_consulta || ""] || c.status_consulta || "Não informado"}</p><p className="text-xs text-muted-foreground">{c.status_pagamento === "pago" ? "Pago" : "Pendente"}</p></TableCell>
            <TableCell className="whitespace-nowrap text-right">{moeda(Number(c.valor_consulta) || 0)}</TableCell>
          </TableRow>)}{!visiveis.length && <TableRow><TableCell colSpan={recebido ? 5 : 4} className="text-center text-muted-foreground">Nenhum lançamento encontrado.</TableCell></TableRow>}</TableBody>
        </Table></div>
        <Button variant="outline" onClick={() => { setTipo(null); navigate("/clinica/consultas"); }}>Ir para Consultas para conferir ou corrigir a baixa</Button>
      </DialogContent>
    </Dialog>
  </div>;
}
