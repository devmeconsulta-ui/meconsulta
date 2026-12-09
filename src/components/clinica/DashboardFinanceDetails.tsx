import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { separarFinanceiro, somarConsultas } from "@/lib/dashboardFinance";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { EditarConsultaModal } from "@/components/shared/EditarConsultaModal";
import { toast } from "@/hooks/use-toast";
import { Loader2, CreditCard } from "lucide-react";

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

export function DashboardFinanceDetails({ financeiro, clinicaId }: { financeiro: ReturnType<typeof separarFinanceiro>; clinicaId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [consultaEditando, setConsultaEditando] = useState<any>(null);
  const [carregandoId, setCarregandoId] = useState<string | null>(null);
  const [tipo, setTipo] = useState<keyof typeof titulos | null>(null);
  const [busca, setBusca] = useState("");
  const abrirConsulta = async (id: string) => {
    if (carregandoId || !clinicaId) return;
    setCarregandoId(id);
    try {
      const { data, error } = await supabase.from("consultas")
        .select("*, paciente:pacientes!consultas_paciente_id_fkey(id, nome, telefone, cpf), medico:medicos!consultas_medico_id_fkey(id, nome, especialidade)")
        .eq("id", id).eq("clinica_id", clinicaId).single();
      if (error) throw error;
      setConsultaEditando(data);
    } catch {
      toast({ title: "Não foi possível abrir a consulta", description: "Tente novamente para conferir e registrar o pagamento.", variant: "destructive" });
    } finally {
      setCarregandoId(null);
    }
  };
  const atualizarBaixa = () => {
    setConsultaEditando(null);
    for (const chave of ["clinica-dashboard-stats", "clinica-consultas", "clinica-financeiro", "clinica-today-consultas", "clinica-upcoming-consultas"]) {
      void queryClient.invalidateQueries({ queryKey: [chave] });
    }
  };
  const linhas = tipo ? financeiro[tipo] : [];
  const recebido = tipo === "recebidos" || tipo === "online" || tipo === "interno";
  const visiveis = linhas.filter((c) => (c.nome_paciente_consulta || c.paciente?.nome || "").toLocaleLowerCase("pt-BR").includes(busca.trim().toLocaleLowerCase("pt-BR")))
    .sort((a, b) => Date.parse(recebido ? b.data_pagamento || b.data_hora : b.data_hora) - Date.parse(recebido ? a.data_pagamento || a.data_hora : a.data_hora));
  return <div className="rounded-xl border p-4 space-y-3">
    <div><h2 className="font-semibold">Conferir os lançamentos</h2><p className="text-sm text-muted-foreground">Abra um grupo para ver os pacientes, as datas e os valores que compõem cada total.</p></div>
    <div className="flex flex-wrap gap-2">{(Object.keys(titulos) as (keyof typeof titulos)[]).map((chave) => <Button key={chave} variant="outline" size="sm" onClick={() => { setBusca(""); setTipo(chave); }}>{titulos[chave]} ({financeiro[chave].length})</Button>)}</div>
    <Dialog open={!!tipo && !consultaEditando} onOpenChange={(aberto) => { if (!aberto) setTipo(null); }}>
      <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{tipo ? titulos[tipo] : "Lançamentos"}</DialogTitle><DialogDescription>{recebido ? "Selecionados pela data do pagamento. Registros antigos sem essa data usam a data do atendimento." : "Selecionados pela data do atendimento. Sem baixa significa pagamento pendente no sistema: confira o recebimento antes de cobrar."}</DialogDescription></DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-3"><Input className="sm:max-w-xs" aria-label="Buscar paciente nos lançamentos" placeholder="Buscar paciente..." value={busca} onChange={(e) => setBusca(e.target.value)} /><p className="text-sm">{visiveis.length} de {linhas.length} lançamento(s) · <strong>{moeda(somarConsultas(visiveis))}</strong></p></div>
        <div className="overflow-x-auto"><Table>
          <TableHeader><TableRow><TableHead>Paciente / médico</TableHead><TableHead>Atendimento</TableHead>{recebido && <TableHead>Pagamento</TableHead>}<TableHead>Situação</TableHead><TableHead className="text-right">Valor</TableHead><TableHead>Ação</TableHead></TableRow></TableHeader>
          <TableBody>{visiveis.map((c) => <TableRow key={c.id}>
            <TableCell><p className="font-medium">{c.nome_paciente_consulta || c.paciente?.nome || "Paciente não informado"}</p><p className="text-xs text-muted-foreground">{c.medico?.nome || "Médico não informado"}</p></TableCell>
            <TableCell className="whitespace-nowrap">{format(parseISO(c.data_hora), "dd/MM/yyyy HH:mm")}</TableCell>
            {recebido && <TableCell className="whitespace-nowrap">{format(parseISO(c.data_pagamento || c.data_hora), "dd/MM/yyyy HH:mm")}{!c.data_pagamento && <p className="text-xs text-muted-foreground">Data do atendimento (legado)</p>}</TableCell>}
            <TableCell><p>{situacoes[c.status_consulta || ""] || c.status_consulta || "Não informado"}</p><p className="text-xs text-muted-foreground">{c.status_pagamento === "pago" ? "Pago" : "Pendente"}</p></TableCell>
            <TableCell className="whitespace-nowrap text-right">{moeda(Number(c.valor_consulta) || 0)}</TableCell>
            <TableCell><Button variant="outline" size="sm" disabled={!!carregandoId} onClick={() => void abrirConsulta(c.id)} aria-label={`Abrir consulta de ${c.nome_paciente_consulta || c.paciente?.nome || "paciente"}`} className="gap-2 whitespace-nowrap">{carregandoId === c.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}{recebido ? "Abrir consulta" : "Abrir e dar baixa"}</Button></TableCell>
          </TableRow>)}{!visiveis.length && <TableRow><TableCell colSpan={recebido ? 6 : 5} className="text-center text-muted-foreground">Nenhum lançamento encontrado.</TableCell></TableRow>}</TableBody>
        </Table></div>
        <Button variant="outline" onClick={() => { setTipo(null); navigate("/clinica/consultas"); }}>Ir para Consultas para conferir ou corrigir a baixa</Button>
      </DialogContent>
    </Dialog>
    {consultaEditando && <EditarConsultaModal open={!!consultaEditando} onOpenChange={(aberto) => { if (!aberto) setConsultaEditando(null); }} consulta={consultaEditando} onSuccess={atualizarBaixa} />}
  </div>;
}
