import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { 
  Calendar, 
  Search, 
  User, 
  Clock,
  Eye,
  Loader2,
  FileText,
  Globe,
  Building2,
  CheckCircle2,
  UserX,
  ThumbsUp,
  HelpCircle,
  MapPin,
  Pencil,
  Timer,
  Filter,
  CalendarRange,
  RotateCcw
} from "lucide-react";
import { format, parseISO, differenceInMinutes, startOfDay, endOfDay, subDays, startOfMonth, endOfMonth, subMonths, isWithinInterval } from "date-fns";
import { ptBR } from "date-fns/locale";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import ConsultaDetalhesModal from "@/components/medico/ConsultaDetalhesModal";
import { EditarConsultaModal } from "@/components/shared/EditarConsultaModal";
import { groupMedicalVisits, matchesPatient, serviceLabel } from "@/lib/medicalVisits";
import { carregarPaginas } from "@/lib/dashboardFinance";
import { AtenderAvulsoModal } from "@/components/medico/AtenderAvulsoModal";
import { MedicalPatientSearch } from "@/components/medico/MedicalPatientSearch";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

// Componente para mostrar tempo (restante ou de espera)
function TempoEspera({ dataHora }: { dataHora: string }) {
  const [info, setInfo] = useState({ minutos: 0, atrasado: false });

  useEffect(() => {
    const calcular = () => {
      const agora = new Date();
      const horaConsulta = parseISO(dataHora);
      const diff = differenceInMinutes(agora, horaConsulta);
      
      if (diff >= 0) {
        // Já passou do horário - mostra tempo de espera/atraso
        setInfo({ minutos: diff, atrasado: true });
      } else {
        // Ainda não chegou - mostra tempo restante (máx 60 min)
        const restante = Math.abs(diff);
        if (restante <= 60) {
          setInfo({ minutos: restante, atrasado: false });
        } else {
          setInfo({ minutos: 0, atrasado: false }); // Não mostra se falta mais de 1h
        }
      }
    };

    calcular();
    const interval = setInterval(calcular, 30000); // Atualiza a cada 30 segundos

    return () => clearInterval(interval);
  }, [dataHora]);

  // Não mostra se falta mais de 1h
  if (!info.atrasado && info.minutos === 0) return null;

  if (info.atrasado) {
    return (
      <Badge className="bg-red-500/10 text-red-600 gap-1 animate-pulse">
        <Timer className="w-3 h-3" />
        {info.minutos} min atrasado
      </Badge>
    );
  }

  return (
    <Badge className="bg-green-500/10 text-green-600 gap-1">
      <Timer className="w-3 h-3" />
      Falta {info.minutos} min
    </Badge>
  );
}

// Componente para mostrar duração do atendimento
function TempoAtendimento({ dataHora }: { dataHora: string }) {
  const [duracao, setDuracao] = useState({ horas: 0, minutos: 0 });

  useEffect(() => {
    const calcular = () => {
      const agora = new Date();
      const horaConsulta = parseISO(dataHora);
      const diffMinutos = differenceInMinutes(agora, horaConsulta);
      
      if (diffMinutos >= 0) {
        const horas = Math.floor(diffMinutos / 60);
        const minutos = diffMinutos % 60;
        setDuracao({ horas, minutos });
      } else {
        setDuracao({ horas: 0, minutos: 0 });
      }
    };

    calcular();
    const interval = setInterval(calcular, 30000); // Atualiza a cada 30 segundos

    return () => clearInterval(interval);
  }, [dataHora]);

  const formatDuracao = () => {
    if (duracao.horas > 0) {
      return `${duracao.horas}h ${duracao.minutos}min`;
    }
    return `${duracao.minutos}min`;
  };

  return (
    <Badge className="bg-purple-500/10 text-purple-600 gap-1 animate-pulse">
      <Timer className="w-3 h-3" />
      {formatDuracao()}
    </Badge>
  );
}

interface Consulta {
  id: string;
  data_hora: string;
  status_consulta: string;
  status_pagamento: string;
  motivo_consulta: string | null;
  nome_paciente_consulta: string | null;
  origem: string | null;
  finalizado_medico: boolean | null;
  finalizado_paciente: boolean | null;
  elegivel_repasse: boolean | null;
  medico_id: string | null;
  paciente_id: string | null;
  local_id: string | null;
  tipo_atendimento: string | null;
  convenio_id: string | null;
  tipo_servico: string | null;
  exame_tipo_id?: string | null;
  exame?: { nome: string } | null;
  clinica_id?: string | null;
  agenda_slot_id?: string | null;
  valor_consulta: number | null;
  paciente: {
    id: string;
    nome: string;
    cpf: string | null;
    data_nascimento: string | null;
    cidade: string | null;
    estado: string | null;
    bairro: string | null;
  } | null;
  dependente: {
    id: string;
    nome: string;
    parentesco: string;
  } | null;
  local: {
    id: string;
    nome_local: string;
    endereco: string | null;
    cidade: string | null;
    estado: string | null;
    tipo_atendimento: string;
  } | null;
  convenio: {
    id: string;
    nome: string;
  } | null;
}

const statusLabels: Record<string, string> = {
  agendada: "Agendada",
  aguardando_pagamento: "Aguardando Pagamento",
  confirmada: "Confirmada",
  aguardando: "Aguardando",
  atendendo: "Atendendo",
  concluida: "Concluída",
  nao_compareceu: "Não Compareceu",
  cancelada: "Cancelada",
};

const statusColors: Record<string, string> = {
  agendada: "bg-slate-500/10 text-slate-600",
  aguardando_pagamento: "bg-yellow-500/10 text-yellow-600",
  confirmada: "bg-blue-500/10 text-blue-600",
  aguardando: "bg-orange-500/10 text-orange-600",
  atendendo: "bg-purple-500/10 text-purple-600",
  concluida: "bg-emerald-500/10 text-emerald-600",
  nao_compareceu: "bg-red-500/10 text-red-600",
  cancelada: "bg-red-500/10 text-red-600",
};

type PeriodFilter = "hoje" | "7dias" | "30dias" | "mes_atual" | "mes_anterior" | "custom" | "todos";

export default function MedicoConsultas() {
  const { currentUser } = useAuth();
  const [consultas, setConsultas] = useState<Consulta[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("todos");
  const [origemFilter, setOrigemFilter] = useState("todos");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("hoje");
  const [customStartDate, setCustomStartDate] = useState<Date | undefined>(undefined);
  const [customEndDate, setCustomEndDate] = useState<Date | undefined>(undefined);
  const [selectedConsulta, setSelectedConsulta] = useState<Consulta | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [consultaToEdit, setConsultaToEdit] = useState<Consulta | null>(null);

  const [searchParams, setSearchParams] = useSearchParams();
  const [avulsoClinic] = useState(() => searchParams.get("atender")==="avulso" ? searchParams.get("clinica")||"" : "");
  const [avulsoOpen, setAvulsoOpen] = useState(false);
  useEffect(() => {
    if (searchParams.get("atender") !== "avulso") return;
    setAvulsoOpen(true);
    const remaining = new URLSearchParams(searchParams);
    remaining.delete("atender");
    remaining.delete("clinica");
    setSearchParams(remaining, { replace: true });
  }, [searchParams, setSearchParams]);
  const [initialTab, setInitialTab] = useState("paciente");
  const [consultationError, setConsultationError] = useState("");
  const [serviceFilter, setServiceFilter] = useState("todos");

  // Calculate date range based on period filter
  const dateRange = useMemo(() => {
    const now = new Date();
    switch (periodFilter) {
      case "hoje":
        return { start: startOfDay(now), end: endOfDay(now) };
      case "7dias":
        return { start: startOfDay(subDays(now, 7)), end: endOfDay(now) };
      case "30dias":
        return { start: startOfDay(subDays(now, 30)), end: endOfDay(now) };
      case "mes_atual":
        return { start: startOfMonth(now), end: endOfMonth(now) };
      case "mes_anterior":
        const lastMonth = subMonths(now, 1);
        return { start: startOfMonth(lastMonth), end: endOfMonth(lastMonth) };
      case "custom":
        if (customStartDate && customEndDate) {
          return { start: startOfDay(customStartDate), end: endOfDay(customEndDate) };
        }
        return null;
      default:
        return null;
    }
  }, [periodFilter, customStartDate, customEndDate]);

  useEffect(() => {
    if (currentUser?.medicoId) {
      fetchConsultas(true); // Initial load shows loading
      
      // Atualiza a cada 1 minuto para manter os dados atualizados (sem mostrar loading)
      const interval = setInterval(() => fetchConsultas(false), 60000);
      
      return () => clearInterval(interval);
    }
  }, [currentUser?.medicoId]);

  async function fetchConsultas(showLoading = true) {
    if (!currentUser?.medicoId) return;
    
    // Só mostra loading no carregamento inicial
    if (showLoading) {
      setLoading(true);
    }
    
    let data: Consulta[] = [], error: unknown = null;
    try { data = await carregarPaginas<any>((de, ate) => supabase
      .from("consultas")
      .select(`
        id,
        data_hora,
        status_consulta,
        status_pagamento,
        motivo_consulta,
        nome_paciente_consulta,
        origem,
        finalizado_medico,
        finalizado_paciente,
        elegivel_repasse,
        medico_id,
        paciente_id,
        local_id,
        tipo_atendimento,
        convenio_id,
        tipo_servico,
        exame_tipo_id,
        exame:exames_tipos(nome),
        clinica_id,
        agenda_slot_id,
        valor_consulta,
        observacoes_paciente,
        paciente:pacientes!consultas_paciente_id_fkey(id, nome, cpf, data_nascimento, cidade, estado, bairro),
        dependente:paciente_dependentes(id, nome, parentesco),
        local:locais_atendimento(id, nome_local, endereco, cidade, estado, tipo_atendimento),
        convenio:convenios(id, nome)
      `)
      .eq("medico_id", currentUser.medicoId)
      .order("data_hora", { ascending: false }).order("id").range(de, ate));
    } catch (err) { error = err; }

    if (error) {
      console.error("Error fetching consultas:", error);
      setConsultationError("Não foi possível carregar todos os atendimentos. Tente novamente.");
    } else {
      setConsultationError("");
      setConsultas(data || []);
    }
    
    if (showLoading) {
      setLoading(false);
    }
  }

  // Prioridade de status (menor = mais importante)
  const statusPriority: Record<string, number> = {
    atendendo: 1,
    aguardando: 2,
    confirmada: 3,
    agendada: 4,
    aguardando_pagamento: 5,
    concluida: 6,
    nao_compareceu: 7,
    cancelada: 8,
  };

  const filteredConsultas = useMemo(() => {
    const filtered = consultas.filter((consulta) => {
      const matchesSearch = matchesPatient({ nome: consulta.dependente?.nome || consulta.nome_paciente_consulta || consulta.paciente?.nome }, searchTerm) || (!!consulta.exame?.nome && matchesPatient({nome:consulta.exame.nome},searchTerm));
      const matchesService = serviceFilter === "todos" || (consulta.exame_tipo_id ? "exame" : consulta.tipo_servico || "consulta") === serviceFilter;

      const matchesStatus = statusFilter === "todos" || consulta.status_consulta === statusFilter;
      const matchesOrigem = origemFilter === "todos" || consulta.origem === origemFilter;
      
      // Date filter
      let matchesDate = true;
      if (dateRange) {
        const consultaDate = parseISO(consulta.data_hora);
        matchesDate = isWithinInterval(consultaDate, { start: dateRange.start, end: dateRange.end });
      }
      
      return matchesSearch && matchesService && matchesStatus && matchesOrigem && matchesDate;
    });

    // Ordenar por prioridade de status e depois por data
    return filtered.sort((a, b) => {
      const priorityA = statusPriority[a.status_consulta] ?? 99;
      const priorityB = statusPriority[b.status_consulta] ?? 99;
      
      // Se status diferente, ordena por prioridade
      if (priorityA !== priorityB) {
        return priorityA - priorityB;
      }
      
      // Se mesmo status, ordena por data (mais próxima primeiro para agendadas, mais recente primeiro para concluídas)
      const dateA = new Date(a.data_hora).getTime();
      const dateB = new Date(b.data_hora).getTime();
      
      // Para status de consultas futuras/ativas, ordena por data ascendente (próximas primeiro)
      if (priorityA <= 5) {
        return dateA - dateB;
      }
      
      // Para status finalizados (concluída, não compareceu, cancelada), ordena por data descendente (mais recentes primeiro)
      return dateB - dateA;
    });
  }, [consultas, searchTerm, statusFilter, origemFilter, dateRange, serviceFilter]);

  const groupedConsultas = useMemo(() => groupMedicalVisits(filteredConsultas), [filteredConsultas]);

  // Stats based on filtered data
  const stats = useMemo(() => ({
    confirmadas: groupedConsultas.filter(g => g.items[0].status_consulta === "confirmada").length,
    aguardando: groupedConsultas.filter(g => ["aguardando_pagamento","aguardando"].includes(g.items[0].status_consulta)).length,
    concluidas: groupedConsultas.filter(g => g.items[0].status_consulta === "concluida").length,
    total: groupedConsultas.length
  }), [groupedConsultas]);

  const handleViewDetails = (consulta: Consulta) => {
    setInitialTab("paciente");
    setSelectedConsulta(consulta);
    setModalOpen(true);
  };

  const handleEditConsulta = (consulta: Consulta) => {
    setConsultaToEdit(consulta);
    setEditModalOpen(true);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl lg:text-3xl font-bold">Minhas Consultas</h1>
        <p className="text-muted-foreground mt-1">
          Gerencie suas consultas e acesse os dados dos pacientes
        </p>
      </div>

      <Button onClick={() => setAvulsoOpen(true)}>Atender avulso</Button>
      <p className="text-sm text-muted-foreground">Busque pacientes para consultar o prontuário, mesmo sem atendimento agendado. Para iniciar uma consulta nova, use Atender avulso.</p>
      {/* Filters */}
      <Card className="card-shadow">
        <CardContent className="p-4 space-y-4">
          {/* First row: search and period */}
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
              <Input
                placeholder="Buscar paciente por nome, CPF ou telefone; ou exame nos atendimentos..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={serviceFilter} onValueChange={setServiceFilter}><SelectTrigger className="w-full sm:w-[180px]"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="todos">Todos os serviços</SelectItem><SelectItem value="consulta">Consulta</SelectItem><SelectItem value="exame">Exame</SelectItem><SelectItem value="retorno">Retorno</SelectItem><SelectItem value="procedimento">Procedimento</SelectItem></SelectContent></Select>
            <Select value={periodFilter} onValueChange={(v) => setPeriodFilter(v as PeriodFilter)}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <CalendarRange className="w-4 h-4 mr-2" />
                <SelectValue placeholder="Período" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todo período</SelectItem>
                <SelectItem value="hoje">Hoje</SelectItem>
                <SelectItem value="7dias">Últimos 7 dias</SelectItem>
                <SelectItem value="30dias">Últimos 30 dias</SelectItem>
                <SelectItem value="mes_atual">Mês atual</SelectItem>
                <SelectItem value="mes_anterior">Mês anterior</SelectItem>
                <SelectItem value="custom">Personalizado</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Custom date range */}
          {periodFilter === "custom" && (
            <div className="flex flex-wrap gap-4">
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-[160px] justify-start text-left font-normal", !customStartDate && "text-muted-foreground")}>
                    <Calendar className="mr-2 h-4 w-4" />
                    {customStartDate ? format(customStartDate, "dd/MM/yyyy") : "Data início"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <CalendarComponent mode="single" selected={customStartDate} onSelect={setCustomStartDate} initialFocus locale={ptBR} />
                </PopoverContent>
              </Popover>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-[160px] justify-start text-left font-normal", !customEndDate && "text-muted-foreground")}>
                    <Calendar className="mr-2 h-4 w-4" />
                    {customEndDate ? format(customEndDate, "dd/MM/yyyy") : "Data fim"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <CalendarComponent mode="single" selected={customEndDate} onSelect={setCustomEndDate} initialFocus locale={ptBR} />
                </PopoverContent>
              </Popover>
            </div>
          )}

          {/* Second row: status and origin filters */}
          <div className="flex flex-wrap gap-4">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-[200px]">
                <SelectValue placeholder="Filtrar por status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os status</SelectItem>
                <SelectItem value="agendada">Agendada</SelectItem>
                <SelectItem value="aguardando_pagamento">Aguardando Pagamento</SelectItem>
                <SelectItem value="confirmada">Confirmada</SelectItem>
                <SelectItem value="aguardando">Aguardando</SelectItem>
                <SelectItem value="atendendo">Atendendo</SelectItem>
                <SelectItem value="concluida">Concluída</SelectItem>
                <SelectItem value="nao_compareceu">Não Compareceu</SelectItem>
                <SelectItem value="cancelada">Cancelada</SelectItem>
              </SelectContent>
            </Select>

            <Select value={origemFilter} onValueChange={setOrigemFilter}>
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Filtrar por origem" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas as origens</SelectItem>
                <SelectItem value="online">Online</SelectItem>
                <SelectItem value="interna">Interna</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <MedicalPatientSearch key={currentUser?.medicoId} search={searchTerm} />
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="card-shadow">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-blue-500/10 rounded-xl flex items-center justify-center">
                <Calendar className="w-5 h-5 text-blue-500" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.confirmadas}</p>
                <p className="text-xs text-muted-foreground">Confirmadas</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="card-shadow">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-yellow-500/10 rounded-xl flex items-center justify-center">
                <Clock className="w-5 h-5 text-yellow-500" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.aguardando}</p>
                <p className="text-xs text-muted-foreground">Aguardando</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="card-shadow">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-green-500/10 rounded-xl flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5 text-green-500" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.concluidas}</p>
                <p className="text-xs text-muted-foreground">Concluídas</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="card-shadow">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center">
                <User className="w-5 h-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats.total}</p>
                <p className="text-xs text-muted-foreground">Total</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Consultas List */}
      {consultationError && <div role="alert" className="text-destructive"><p>{consultationError}</p><Button variant="outline" onClick={()=>fetchConsultas(true)}>Tentar novamente</Button></div>}
      <Card className="card-shadow">
        <CardHeader>
          <CardTitle>Atendimentos ({groupedConsultas.length}) · {filteredConsultas.length} consulta(s) e exame(s)</CardTitle>
        </CardHeader>
        <CardContent>
          {filteredConsultas.length === 0 ? (
            <div className="text-center py-12">
              <Calendar className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground">Nenhum atendimento corresponde aos filtros. Ao buscar um paciente, confira também o cadastro da clínica acima.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedConsultas.map((group) => <details key={group.key} open={group.items.length === 1} className="rounded-xl border p-2">
                <summary className={group.items.length === 1 ? "hidden" : "cursor-pointer p-3"}><span className="font-semibold">{group.items[0].nome_paciente_consulta || group.items[0].paciente?.nome || "Paciente"}</span><Badge variant="outline" className="ml-3">{group.items.length} exames no mesmo atendimento</Badge><span className="block mt-1 text-sm text-muted-foreground">{format(parseISO(group.items[0].data_hora), "dd/MM/yyyy HH:mm")} · {group.items.map(item => item.exame?.nome || "Exame").join(" · ")}</span><span className="text-xs text-primary">Abrir exames e prontuário</span></summary>
                {group.items.map((consulta) => (
                <div
                  key={consulta.id}
                  className="p-4 bg-muted/50 rounded-xl border border-border/50 hover:border-primary/30 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                        <User className="w-6 h-6 text-primary" />
                      </div>
                      <div>
                        <h3 className="font-semibold">
                          {consulta.nome_paciente_consulta || consulta.paciente?.nome || "Paciente"}
                        </h3>
                        {consulta.dependente && (
                          <p className="text-sm text-muted-foreground">
                            Dependente de {consulta.paciente?.nome} ({consulta.dependente.parentesco})
                          </p>
                        )}
                        <div className="flex items-center gap-2 mt-1 text-sm text-muted-foreground">
                          <Calendar className="w-4 h-4" />
                          {format(parseISO(consulta.data_hora), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                        </div>
                        {/* Local de atendimento */}
                        {consulta.local && (
                          <div className="flex items-center gap-2 mt-1 text-sm text-muted-foreground">
                            <MapPin className="w-4 h-4" />
                            <span>
                              {consulta.local.nome_local}
                              {consulta.local.cidade && ` - ${consulta.local.cidade}`}
                              {consulta.local.estado && `/${consulta.local.estado}`}
                            </span>
                          </div>
                        )}
                        {consulta.motivo_consulta && (
                          <p className="text-sm text-muted-foreground mt-1">
                            <span className="font-medium">Motivo:</span> {consulta.motivo_consulta}
                          </p>
                        )}
                      </div>
                    </div>
                    
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Origin badge */}
                      {consulta.origem === "online" ? (
                        <Badge className="bg-blue-500/10 text-blue-600 gap-1">
                          <Globe className="w-3 h-3" />
                          Online
                        </Badge>
                      ) : consulta.origem === "interna" ? (
                        <Badge className="bg-emerald-500/10 text-emerald-600 gap-1">
                          <Building2 className="w-3 h-3" />
                          Interna
                        </Badge>
                      ) : (
                        <Badge className="bg-muted text-muted-foreground">
                          -
                        </Badge>
                      )}
                      {consulta.tipo_atendimento === "convenio" && consulta.convenio?.nome && (
                        <Badge variant="outline" className="bg-purple-500/10 text-purple-600 border-purple-200">
                          {consulta.convenio.nome}
                        </Badge>
                      )}
                      {consulta.tipo_servico === "retorno" && consulta.valor_consulta === 0 && (
                        <Badge className="bg-green-600 text-white gap-1">
                          <RotateCcw className="w-3 h-3" />
                          Retorno 30d (R$ 0)
                        </Badge>
                      )}
                      <Badge variant="outline">{serviceLabel(consulta)}</Badge>
                      <Badge className={statusColors[consulta.status_consulta] || "bg-muted"}>
                        {statusLabels[consulta.status_consulta] || consulta.status_consulta}
                      </Badge>
                      
                      {/* Tempo de espera para status "aguardando" */}
                      {consulta.status_consulta === "aguardando" && (
                        <TempoEspera dataHora={consulta.data_hora} />
                      )}
                      
                      {/* Tempo de duração para status "atendendo" */}
                      {consulta.status_consulta === "atendendo" && (
                        <TempoAtendimento dataHora={consulta.data_hora} />
                      )}
                      
                      {/* Show finalized status */}
                      {consulta.finalizado_medico && (
                        <Badge className="bg-green-500/10 text-green-600 gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Finalizada
                        </Badge>
                      )}

                      {/* Patient confirmation status */}
                      {consulta.finalizado_medico && consulta.origem === "online" && (
                        consulta.finalizado_paciente ? (
                          <Badge className="bg-emerald-500/10 text-emerald-600 gap-1" title="Paciente confirmou o atendimento">
                            <ThumbsUp className="w-3 h-3" />
                            Paciente confirmou
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-500/10 text-amber-600 gap-1" title="Aguardando confirmação do paciente">
                            <HelpCircle className="w-3 h-3" />
                            Aguardando paciente
                          </Badge>
                        )
                      )}
                      <Button 
                        variant="outline" 
                        size="sm" 
                        className="gap-2"
                        onClick={() => handleEditConsulta(consulta)}
                      >
                        <Pencil className="w-4 h-4" />
                        Editar
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm" 
                        className="gap-2"
                        onClick={() => handleViewDetails(consulta)}
                      >
                        <Eye className="w-4 h-4" />
                        Ver detalhes
                      </Button>
                    </div>
                  </div>
                </div>
              ))}</details>)}
            </div>
          )}
        </CardContent>
      </Card>

      <AtenderAvulsoModal initialClinicId={avulsoClinic} open={avulsoOpen} onOpenChange={setAvulsoOpen} onCreated={async (id) => { await fetchConsultas(false); const {data,error} = await supabase.from("consultas").select("*, paciente:pacientes!consultas_paciente_id_fkey(*), dependente:paciente_dependentes(*), local:locais_atendimento(*)").eq("id",id).eq("medico_id",currentUser!.medicoId!).single(); if(data){setInitialTab("prontuarios");setSelectedConsulta(data as any);setModalOpen(true);}else toast.error("Atendimento iniciado, mas o prontuário não abriu. Localize-o na lista e tente novamente."); }} />
      {/* Details Modal */}
      {selectedConsulta && (
        <ConsultaDetalhesModal
          open={modalOpen}
          onOpenChange={setModalOpen}
          consulta={selectedConsulta}
          initialTab={initialTab}
          onUpdate={fetchConsultas}
        />
      )}

      {/* Edit Modal */}
      {consultaToEdit && (
        <EditarConsultaModal
          open={editModalOpen}
          onOpenChange={setEditModalOpen}
          consulta={consultaToEdit}
          onSuccess={fetchConsultas}
        />
      )}
    </div>
  );
}
