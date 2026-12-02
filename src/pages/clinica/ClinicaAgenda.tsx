import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { FlaskConical } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Calendar } from "@/components/ui/calendar";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  CalendarIcon,
  Clock,
  ChevronLeft,
  ChevronRight,
  Globe,
  Building2,
  Plus,
  CalendarRange,
  MapPin,
  Filter,
  Calendar as CalendarDays,
  LayoutGrid,
  User,
  Ban,
  Unlock,
  RotateCcw,
  Users,
  UserPlus,
  UserCheck,
  Edit,
  Trash2,
  MoreVertical,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  format,
  addWeeks,
  subWeeks,
  addDays,
  subDays,
  addMonths,
  subMonths,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  parseISO,
  isSameDay,
  isSameMonth,
  isToday,
  isWeekend,
  setHours,
  setMinutes,
  startOfDay,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { AgendaInternaModal } from "@/components/medico/AgendaInternaModal";
import { EditarConsultaModal } from "@/components/shared/EditarConsultaModal";
import { ListaEsperaModal } from "@/components/clinica/ListaEsperaModal";
import { EncaixeModal } from "@/components/clinica/EncaixeModal";
import { OrdemChegadaModal } from "@/components/clinica/OrdemChegadaModal";
import { PacienteDetalhesModal } from "@/components/clinica/PacienteDetalhesModal";
import { cn } from "@/lib/utils";

interface ClinicaContext {
  clinicaData: any;
  currentUser?: { clinicaId?: string | null; isClinicaUser?: boolean; papel?: string };
}

interface Local {
  id: string;
  nome_local: string;
  tipo_atendimento: string;
  medico_id: string;
}

interface Slot {
  id: string;
  local_id: string;
  data_hora: string;
  disponivel: boolean;
  medico_id: string;
  locais_atendimento?: { nome_local: string; tipo_atendimento: string };
  medicos?: { nome: string };
  consultas?: Array<{
    id: string;
    nome_paciente_consulta: string | null;
    origem: string;
    status_consulta: string;
    paciente_id?: string | null;
    pacientes?: { nome: string };
    isRetorno?: boolean;
    exameNome?: string | null;
  }>;
}

interface UsuarioClinica {
  id: string;
  nome: string;
  papel: string;
}

type ViewMode = "dia" | "semana" | "mes";

const intervalOptions = [
  { value: "15", label: "15 minutos" },
  { value: "20", label: "20 minutos" },
  { value: "30", label: "30 minutos" },
  { value: "45", label: "45 minutos" },
  { value: "60", label: "1 hora" },
];

export default function ClinicaAgenda() {
  const { clinicaData, currentUser } = useOutletContext<ClinicaContext>();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [medicos, setMedicos] = useState<Array<{ id: string; nome: string }>>([]);
  const [medicosCompletos, setMedicosCompletos] = useState<Array<{ id: string; nome: string; valor_consulta: number; percentual_repasse: number; especialidade: string | null }>>([]);
  const [locais, setLocais] = useState<Local[]>([]);
  const [usuariosClinica, setUsuariosClinica] = useState<UsuarioClinica[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [viewMode, setViewMode] = useState<ViewMode>("semana");
  const clinicaId = clinicaData?.id || currentUser?.clinicaId || null;

  // Permissão para gerenciar agenda (gerar/excluir slots em massa)
  // Dono da clínica + cargos administrativos podem; recepção/secretária não
  const podeGerenciarAgenda = !currentUser?.isClinicaUser
    || currentUser?.papel === "gerente"
    || currentUser?.papel === "admin"
    || currentUser?.papel === "superadmin"
    || currentUser?.papel === "secretaria"
    || currentUser?.papel === "atendente";
  
  // Filters
  const [filterMedico, setFilterMedico] = useState("todos");
  const [filterLocal, setFilterLocal] = useState("todos");
  const [filterOrigem, setFilterOrigem] = useState("todos");

  // Modals
  const [gerarSlotsModalOpen, setGerarSlotsModalOpen] = useState(false);
  const [agendaModalOpen, setAgendaModalOpen] = useState(false);
  const [editarModalOpen, setEditarModalOpen] = useState(false);
  const [listaEsperaModalOpen, setListaEsperaModalOpen] = useState(false);
  const [encaixeModalOpen, setEncaixeModalOpen] = useState(false);
  const [ordemChegadaModalOpen, setOrdemChegadaModalOpen] = useState(false);
  const [slotParaEditar, setSlotParaEditar] = useState<Slot | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [selectedConsulta, setSelectedConsulta] = useState<any>(null);
  const [bulkDeleteDay, setBulkDeleteDay] = useState<Date | null>(null);
  const [pacienteDetalhes, setPacienteDetalhes] = useState<any>(null);
  const [pacienteDetalhesOpen, setPacienteDetalhesOpen] = useState(false);
  const [pacienteConsultaCount, setPacienteConsultaCount] = useState(0);

  // Gerar Slots form state
  const [gerarForm, setGerarForm] = useState({
    medicoId: "",
    localId: "",
    dateRange: undefined as { from: Date; to: Date } | undefined,
    horaInicial: "08:00",
    horaFinal: "18:00",
    intervalo: "30",
    excluirFimSemana: false,
    diasSemana: [1, 2, 3, 4, 5] as number[], // 0=Dom, 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sab
  });
  const [gerarLoading, setGerarLoading] = useState(false);

  const diasSemanaOptions = [
    { value: 0, label: "Dom" },
    { value: 1, label: "Seg" },
    { value: 2, label: "Ter" },
    { value: 3, label: "Qua" },
    { value: 4, label: "Qui" },
    { value: 5, label: "Sex" },
    { value: 6, label: "Sáb" },
  ];

  const timeOptions: string[] = [];
  for (let h = 6; h <= 22; h++) {
    timeOptions.push(`${h.toString().padStart(2, "0")}:00`);
    timeOptions.push(`${h.toString().padStart(2, "0")}:30`);
  }

  function getDateRange() {
    if (viewMode === "dia") {
      const start = new Date(currentDate);
      start.setHours(0, 0, 0, 0);
      const end = new Date(currentDate);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    } else if (viewMode === "semana") {
      return {
        start: startOfWeek(currentDate, { weekStartsOn: 1 }),
        end: endOfWeek(currentDate, { weekStartsOn: 1 }),
      };
    } else {
      return {
        start: startOfMonth(currentDate),
        end: endOfMonth(currentDate),
      };
    }
  }

  useEffect(() => {
    if (!clinicaId) {
      setSlots([]);
      setLoading(false);
      return;
    }

    fetchData();

    // Debounce para evitar múltiplas chamadas em sequência do realtime
    let realtimeTimeout: ReturnType<typeof setTimeout> | null = null;
    const debouncedRefresh = () => {
      if (realtimeTimeout) clearTimeout(realtimeTimeout);
      realtimeTimeout = setTimeout(() => {
        fetchData(true); // silent = true, sem loading spinner
      }, 500);
    };

    // ========== REALTIME SUBSCRIPTION ==========
    const consultasChannel = supabase
      .channel('agenda-consultas-realtime')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'consultas',
          filter: `clinica_id=eq.${clinicaId}`,
        },
        () => debouncedRefresh()
      )
      .subscribe();

    const slotsChannel = supabase
      .channel('agenda-slots-realtime')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'agenda_slots',
        },
        () => debouncedRefresh()
      )
      .subscribe();

    return () => {
      if (realtimeTimeout) clearTimeout(realtimeTimeout);
      supabase.removeChannel(consultasChannel);
      supabase.removeChannel(slotsChannel);
    };
  }, [clinicaId, currentDate, viewMode]);

  // Fetch locais when medicoId changes in form
  useEffect(() => {
    if (gerarForm.medicoId) {
      fetchLocaisForMedico(gerarForm.medicoId);
    }
  }, [gerarForm.medicoId]);

  async function fetchLocaisForMedico(medicoId: string) {
    if (!clinicaId) {
      setLocais([]);
      setGerarForm(prev => ({ ...prev, localId: "" }));
      return;
    }

    // Busca locais vinculados ao médico via tabela de junção locais_medicos
    const { data: vinculos } = await supabase
      .from("locais_medicos")
      .select("local_id, locais_atendimento(id, nome_local, tipo_atendimento)")
      .eq("medico_id", medicoId);

    const locaisVinculados = (vinculos || [])
      .map((v: any) => v.locais_atendimento)
      .filter(Boolean)
      .filter((l: any) => l.id); // ensure valid

    // Também busca locais da clínica diretamente atribuídos ao médico (legado)
    const { data: locaisDiretos } = await supabase
      .from("locais_atendimento")
      .select("id, nome_local, tipo_atendimento")
      .eq("medico_id", medicoId)
      .eq("clinica_id", clinicaId)
      .eq("ativo", true);

    // Merge sem duplicatas
    const allLocais = [...locaisVinculados];
    for (const ld of (locaisDiretos || [])) {
      if (!allLocais.find((l: any) => l.id === ld.id)) {
        allLocais.push(ld);
      }
    }

    setLocais(allLocais);
    setGerarForm(prev => ({ ...prev, localId: "" }));
  }

  async function fetchData(silent = false) {
    if (!clinicaId) {
      setSlots([]);
      setMedicos([]);
      setMedicosCompletos([]);
      setLocais([]);
      setUsuariosClinica([]);
      setLoading(false);
      return;
    }

    if (!silent) setLoading(true);

    try {
      // Busca médicos vinculados
      const { data: vinculosData, error: vinculosError } = await supabase
        .from("clinicas_medicos")
        .select("medico_id, medicos(id, nome, valor_consulta, percentual_repasse, especialidade)")
        .eq("clinica_id", clinicaId)
        .eq("ativo", true);

      if (vinculosError) throw vinculosError;

      const medicosVinculados = vinculosData?.map((v: any) => v.medicos).filter(Boolean) || [];
      setMedicos(medicosVinculados.map((m: any) => ({ id: m.id, nome: m.nome })));
      setMedicosCompletos(medicosVinculados);

      if (medicosVinculados.length === 0) {
        setSlots([]);
        return;
      }

      const { start, end } = getDateRange();

      // Busca apenas locais desta clínica
      const { data: locaisData, error: locaisError } = await supabase
        .from("locais_atendimento")
        .select("id, nome_local, tipo_atendimento, medico_id")
        .eq("clinica_id", clinicaId)
        .eq("ativo", true);

      if (locaisError) throw locaisError;

      setLocais(locaisData || []);

      // Busca usuarios_clinica desta clínica
      const { data: usuariosData, error: usuariosError } = await supabase
        .from("usuarios_clinica")
        .select("id, nome, papel")
        .eq("clinica_id", clinicaId)
        .eq("ativo", true);

      if (usuariosError) throw usuariosError;

      setUsuariosClinica(usuariosData || []);

      // Busca slots apenas dos locais desta clínica
      if (!locaisData || locaisData.length === 0) {
        setSlots([]);
        return;
      }

      const localIds = locaisData.map(l => l.id);

      const { data: slotsData, error: slotsError } = await supabase
        .from("agenda_slots")
        .select(`
          *,
          locais_atendimento(nome_local, tipo_atendimento),
          medicos(nome)
        `)
        .in("local_id", localIds)
        .is("exame_tipo_id", null)
        .gte("data_hora", start.toISOString())
        .lte("data_hora", end.toISOString())
        .order("data_hora", { ascending: true });

      if (slotsError) throw slotsError;

      // Busca consultas associadas aos slots
      if (slotsData && slotsData.length > 0) {
        const slotIds = slotsData.map((s) => s.id);
        const { data: consultasData, error: consultasError } = await supabase
          .from("consultas")
          .select(`
            id,
            nome_paciente_consulta,
            origem,
            status_consulta,
            agenda_slot_id,
            paciente_id,
            data_hora,
            tipo_servico,
            valor_consulta,
            exame_tipo_id,
            exames_tipos(nome),
            pacientes(nome)
          `)
          .in("agenda_slot_id", slotIds)
          .neq("status_consulta", "cancelada");

        if (consultasError) throw consultasError;

        const slotsWithConsultas = slotsData.map((slot) => ({
          ...slot,
          consultas: (consultasData as any[])?.filter((c) => c.agenda_slot_id === slot.id).map(c => ({
            ...c,
            exameNome: c.exame_tipo_id ? (c.exames_tipos?.nome || "Exame") : (c.tipo_servico === "exame" ? "Exame" : null),
            // Retorno só aparece quando marcado manualmente no agendamento
            isRetorno: c.tipo_servico === "retorno" && c.valor_consulta === 0
          })) || [],
        }));

        setSlots(slotsWithConsultas);
      } else {
        setSlots(slotsData || []);
      }
    } catch (error) {
      console.error("[ClinicaAgenda] fetchData error:", error);
      if (!silent) {
        toast.error("Erro ao carregar agenda");
      }
      setSlots([]);
    } finally {
      setLoading(false);
    }
  }

  function handlePrev() {
    if (viewMode === "dia") {
      setCurrentDate(subDays(currentDate, 1));
    } else if (viewMode === "semana") {
      setCurrentDate(subWeeks(currentDate, 1));
    } else {
      setCurrentDate(subMonths(currentDate, 1));
    }
  }

  function handleNext() {
    if (viewMode === "dia") {
      setCurrentDate(addDays(currentDate, 1));
    } else if (viewMode === "semana") {
      setCurrentDate(addWeeks(currentDate, 1));
    } else {
      setCurrentDate(addMonths(currentDate, 1));
    }
  }

  function handleToday() {
    setCurrentDate(new Date());
  }

  function getSlotStatus(slot: Slot) {
    const hasConsultas = slot.consultas && slot.consultas.length > 0;
    const consultasSlot = slot.consultas || [];
    const exameNome = [...new Set(consultasSlot.map(c => c.exameNome).filter(Boolean))].join(", ") || null;
    const hasConsulta = consultasSlot.some(c => !c.exameNome && !c.isRetorno);
    const pacientesSlot = new Map(consultasSlot.map(c => [c.paciente_id || c.nome_paciente_consulta || c.id,
      c.nome_paciente_consulta || c.pacientes?.nome || "Paciente"]));
    
    // Slot disponível COM consultas = ordem de chegada (aceita mais pacientes)
    if (slot.disponivel && hasConsultas) {
      const consulta = slot.consultas![0];
      return {
        status: "ordem_chegada",
        origem: consulta.origem || "interna",
        pacienteNome: [...pacientesSlot.values()].join(", "),
        isRetorno: false,
        exameNome,
        hasConsulta,
        totalPacientes: pacientesSlot.size,
      };
    }
    
    if (!slot.disponivel || hasConsultas) {
      const consulta = slot.consultas?.[0];
      if (consulta) {
        return {
          status: "reservado",
          origem: consulta.origem || "online",
          pacienteNome: consulta.nome_paciente_consulta || consulta.pacientes?.nome || "Paciente",
          isRetorno: consulta.isRetorno || false,
          exameNome,
          hasConsulta,
          totalPacientes: pacientesSlot.size,
        };
      }
      return { status: "indisponivel", origem: null, pacienteNome: null, isRetorno: false, exameNome: null as string | null, hasConsulta: false, totalPacientes: 0 };
    }
    return { status: "livre", origem: null, pacienteNome: null, isRetorno: false, exameNome: null as string | null, hasConsulta: false, totalPacientes: 0 };
  }

  function getFilteredSlots() {
    return slots.filter((slot) => {
      if (filterMedico !== "todos" && slot.medico_id !== filterMedico) return false;
      // Filtrar por nome do local (não por ID, já que temos múltiplos IDs com mesmo nome)
      if (filterLocal !== "todos") {
        const localNome = slot.locais_atendimento?.nome_local;
        if (localNome !== filterLocal) return false;
      }
      
      if (filterOrigem === "todos") return true;
      if (filterOrigem === "livres") {
        const info = getSlotStatus(slot);
        return info.status === "livre";
      }
      const info = getSlotStatus(slot);
      return info.origem === filterOrigem;
    });
  }

  function getSlotsForDay(day: Date) {
    return getFilteredSlots().filter((slot) => isSameDay(parseISO(slot.data_hora), day));
  }

  function getNavigationLabel() {
    if (viewMode === "dia") {
      return format(currentDate, "EEEE, dd 'de' MMMM 'de' yyyy", { locale: ptBR });
    } else if (viewMode === "semana") {
      const weekEnd = endOfWeek(currentDate, { weekStartsOn: 1 });
      const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
      return `${format(weekStart, "dd/MM", { locale: ptBR })} - ${format(weekEnd, "dd/MM/yyyy", { locale: ptBR })}`;
    } else {
      return format(currentDate, "MMMM 'de' yyyy", { locale: ptBR });
    }
  }

  function handleSlotClick(slot: Slot) {
    const slotInfo = getSlotStatus(slot);
    if (slotInfo.status === "livre" || slotInfo.status === "ordem_chegada") {
      // Slot livre ou ordem de chegada (aceita mais pacientes)
      setSelectedSlot(slot);
      setAgendaModalOpen(true);
    } else if (slotInfo.status === "reservado" && slot.consultas && slot.consultas.length > 0) {
      // Abrir modal de edição para consultas existentes
      abrirEdicaoSlot(slot);
    }
  }

  function abrirEdicaoSlot(slot: Slot) {
    if ((slot.consultas?.length || 0) > 1) setSlotParaEditar(slot);
    else if (slot.consultas?.[0]) handleEditConsulta(slot.consultas[0].id);
  }

  async function handleEditConsulta(consultaId: string) {
    const { data, error } = await supabase
      .from("consultas")
      .select(`
        *,
        pacientes(id, nome, cpf, telefone),
        medicos!consultas_medico_id_fkey(id, nome, especialidade),
        locais_atendimento(id, nome_local, tipo_atendimento),
        convenios(id, nome)
      `)
      .eq("id", consultaId)
      .maybeSingle();

    if (error) {
      toast.error("Erro ao carregar consulta");
      console.error(error);
      return;
    }

    if (!data) {
      toast.error("Consulta não encontrada");
      return;
    }

    setSelectedConsulta(data);
    setEditarModalOpen(true);
  }

  async function handleOpenPacienteDetalhes(pacienteId: string) {
    const { data: paciente } = await supabase
      .from("pacientes")
      .select("*")
      .eq("id", pacienteId)
      .maybeSingle();

    if (!paciente) {
      toast.error("Paciente não encontrado");
      return;
    }

    const { count } = await supabase
      .from("consultas")
      .select("*", { count: "exact", head: true })
      .eq("paciente_id", pacienteId);

    setPacienteDetalhes(paciente);
    setPacienteConsultaCount(count || 0);
    setPacienteDetalhesOpen(true);
  }

  async function handleToggleSlotBlock(slot: Slot, e: React.MouseEvent) {
    e.stopPropagation();
    
    // Se tem consulta, não pode bloquear
    if (slot.consultas && slot.consultas.length > 0) {
      toast.error("Não é possível bloquear um horário com consulta agendada");
      return;
    }

    const newDisponivel = !slot.disponivel;
    
    const { error } = await supabase
      .from("agenda_slots")
      .update({ disponivel: newDisponivel })
      .eq("id", slot.id);

    if (error) {
      toast.error("Erro ao atualizar horário");
      console.error(error);
      return;
    }

    toast.success(newDisponivel ? "Horário liberado!" : "Horário bloqueado!");
    fetchData();
  }

  async function handleBlockAllDay(day: Date, block: boolean) {
    const daySlots = getSlotsForDay(day);
    const freeSlots = daySlots.filter(s => {
      const info = getSlotStatus(s);
      return block ? info.status === "livre" : info.status === "indisponivel";
    });

    if (freeSlots.length === 0) {
      toast.info(block ? "Nenhum horário livre para bloquear" : "Nenhum horário bloqueado para liberar");
      return;
    }

    const ids = freeSlots.map(s => s.id);
    const { error } = await supabase
      .from("agenda_slots")
      .update({ disponivel: !block })
      .in("id", ids);

    if (error) {
      toast.error("Erro ao atualizar horários");
      return;
    }

    toast.success(block ? `${ids.length} horários bloqueados!` : `${ids.length} horários liberados!`);
    fetchData();
  }

  async function handleDeleteAllDaySlots(day: Date) {
    const daySlots = getSlotsForDay(day);
    // Só pode excluir slots sem consulta
    const deletableSlots = daySlots.filter(s => !s.consultas || s.consultas.length === 0);

    if (deletableSlots.length === 0) {
      toast.info("Nenhum horário sem consulta para excluir");
      return;
    }

    const ids = deletableSlots.map(s => s.id);
    const { error } = await supabase
      .from("agenda_slots")
      .delete()
      .in("id", ids);

    if (error) {
      toast.error("Erro ao excluir horários");
      return;
    }

    toast.success(`${ids.length} horários excluídos!`);
    setBulkDeleteDay(null);
    fetchData();
  }

  async function handleGerarSlots() {
    if (!gerarForm.medicoId) {
      toast.error("Selecione um médico");
      return;
    }
    if (!gerarForm.localId) {
      toast.error("Selecione um local de atendimento");
      return;
    }
    if (!gerarForm.dateRange?.from || !gerarForm.dateRange?.to) {
      toast.error("Selecione o período (data inicial e final)");
      return;
    }
    if (gerarForm.diasSemana.length === 0) {
      toast.error("Selecione pelo menos um dia da semana");
      return;
    }

    setGerarLoading(true);

    try {
      const days = eachDayOfInterval({ start: gerarForm.dateRange.from, end: gerarForm.dateRange.to });
      const slotsToCreate: any[] = [];
      const intervalMinutes = parseInt(gerarForm.intervalo);
      const [horaInicialH, horaInicialM] = gerarForm.horaInicial.split(":").map(Number);
      const [horaFinalH, horaFinalM] = gerarForm.horaFinal.split(":").map(Number);

      for (const day of days) {
        const dayOfWeek = day.getDay(); // 0=Dom, 1=Seg, ... 6=Sab
        
        // Filtra por dias da semana selecionados
        if (!gerarForm.diasSemana.includes(dayOfWeek)) continue;
        
        // Também respeita a opção de excluir finais de semana
        if (gerarForm.excluirFimSemana && (dayOfWeek === 0 || dayOfWeek === 6)) continue;

        let currentTime = setMinutes(setHours(day, horaInicialH), horaInicialM);
        const endTime = setMinutes(setHours(day, horaFinalH), horaFinalM);

        while (currentTime < endTime) {
          slotsToCreate.push({
            medico_id: gerarForm.medicoId,
            local_id: gerarForm.localId,
            data_hora: currentTime.toISOString(),
            disponivel: true,
          });
          currentTime = new Date(currentTime.getTime() + intervalMinutes * 60 * 1000);
        }
      }

      if (slotsToCreate.length === 0) {
        toast.error("Nenhum horário para gerar com os parâmetros selecionados");
        setGerarLoading(false);
        return;
      }

      // Check existing slots
      const { data: existingSlots } = await supabase
        .from("agenda_slots")
        .select("data_hora")
        .eq("medico_id", gerarForm.medicoId)
        .eq("local_id", gerarForm.localId)
        .gte("data_hora", gerarForm.dateRange.from.toISOString())
        .lte("data_hora", gerarForm.dateRange.to.toISOString());

      const existingTimes = new Set(existingSlots?.map((s) => s.data_hora) || []);
      const newSlots = slotsToCreate.filter((slot) => !existingTimes.has(slot.data_hora));

      if (newSlots.length === 0) {
        toast.info("Todos os horários já existem para este período");
        setGerarLoading(false);
        return;
      }

      // Insert in batches
      const batchSize = 100;
      for (let i = 0; i < newSlots.length; i += batchSize) {
        const batch = newSlots.slice(i, i + batchSize);
        const { error } = await supabase.from("agenda_slots").insert(batch);
        if (error) throw error;
      }

      toast.success(`${newSlots.length} horários criados com sucesso!`);
      setGerarSlotsModalOpen(false);
      setGerarForm({
        medicoId: "",
        localId: "",
        dateRange: undefined,
        horaInicial: "08:00",
        horaFinal: "18:00",
        intervalo: "30",
        excluirFimSemana: false,
        diasSemana: [1, 2, 3, 4, 5],
      });
      fetchData();
    } catch (error) {
      console.error(error);
      toast.error("Erro ao gerar horários");
    } finally {
      setGerarLoading(false);
    }
  }

  function renderSlot(slot: Slot, compact = false) {
    const slotInfo = getSlotStatus(slot);
    const isLivre = slotInfo.status === "livre";
    const isOnline = slotInfo.origem === "online";
    const isInterna = slotInfo.origem === "interna" || slotInfo.origem === "ia_whatsapp";
    const isBloqueado = slotInfo.status === "indisponivel";
    const hasConsulta = slot.consultas && slot.consultas.length > 0;

    const isOrdemChegada = slotInfo.status === "ordem_chegada";

    return (
      <div
        key={slot.id}
        className={`relative w-full p-2 rounded-lg text-left transition-all text-xs select-none ${
          isLivre
            ? "bg-primary/10 hover:bg-primary/20 border border-primary/20 hover:border-primary/40"
            : isOrdemChegada
            ? "bg-amber-600/90 text-white border-l-4 border-l-amber-400"
            : isOnline
            ? "bg-blue-600/90 text-white border-l-4 border-l-blue-400"
            : isInterna
            ? "bg-emerald-600/90 text-white border-l-4 border-l-emerald-400"
            : isBloqueado
            ? "bg-red-100 dark:bg-red-900/30 border border-red-300 dark:border-red-700"
            : "bg-muted/50"
        }`}
      >
        <button
          type="button"
          onClick={() => handleSlotClick(slot)}
          disabled={isBloqueado}
          className={`w-full text-left ${isBloqueado ? "cursor-default" : "cursor-pointer"}`}
        >
          <div className="flex items-center gap-2">
            {isBloqueado && <Ban className="w-3 h-3 text-red-500" />}
            <Clock className={`w-3 h-3 shrink-0 ${isLivre ? "" : isBloqueado ? "text-red-500" : "text-white/80"}`} />
            <span className={`font-semibold ${isBloqueado ? "text-red-600 dark:text-red-400" : ""}`}>
              {format(parseISO(slot.data_hora), "HH:mm")}
            </span>
            {/* Badge de ordem de chegada */}
            {isOrdemChegada && (
              <Badge className="bg-white/20 text-white text-[9px] px-1 py-0 ml-auto">
                <Users className="w-2.5 h-2.5 mr-0.5" />
                {slotInfo.totalPacientes}
              </Badge>
            )}
            {/* Ícone de editar para slots com consulta (não ordem de chegada) */}
            {hasConsulta && !compact && !isOrdemChegada && (
              <Edit className="w-3 h-3 text-white/70 ml-auto" />
            )}
          </div>
          {!compact && slot.medicos && (
            <p className={`text-xs mt-1 ${isLivre ? "text-muted-foreground" : isBloqueado ? "text-red-500" : "text-white/70"}`}>
              Dr(a). {slot.medicos.nome}
            </p>
          )}
          {!compact && (
            isOrdemChegada ? (
              <div className="mt-1 space-y-0.5">
                {slot.consultas!.map((c, i) => (
                  <span
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    className="flex items-center gap-1 cursor-pointer hover:bg-white/10 rounded px-1 py-0.5 relative z-10"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      handleEditConsulta(c.id);
                    }}
                  >
                    <Users className="w-2.5 h-2.5 text-white/70 shrink-0" />
                    <span className="truncate text-white/90 text-[10px] underline decoration-white/40">
                      {i + 1}. {c.nome_paciente_consulta || c.pacientes?.nome || "Paciente"}
                    </span>
                  </span>
                ))}
                <div className="flex items-center gap-1 mt-1 text-white/60">
                  <UserPlus className="w-2.5 h-2.5" />
                  <span className="text-[10px] font-medium">+ Adicionar paciente</span>
                </div>
              </div>
            ) : slotInfo.pacienteNome ? (
              <div className="mt-1 space-y-1">
                <div className="flex items-center gap-1">
                  {isOnline ? (
                    <Globe className="w-3 h-3 text-white/80" />
                  ) : (
                    <Building2 className="w-3 h-3 text-white/80" />
                  )}
                  <span className="truncate text-white/90">
                    {slotInfo.pacienteNome}
                  </span>
                </div>
                {slotInfo.hasConsulta && <Badge variant="secondary" className="text-[10px]">Consulta</Badge>}
                {slotInfo.exameNome && (
                  <div className="flex items-center gap-1 bg-background/30 rounded px-1">
                    <FlaskConical className="w-2.5 h-2.5" />
                    <span className="text-[10px] font-semibold uppercase tracking-wide truncate">
                      Exame
                    </span>
                  </div>
                )}
                {/* Badge de Retorno - elegível para valor zero (últimos 30 dias) */}
                {slotInfo.isRetorno && (
                  <div className="flex items-center gap-1 bg-green-500/20 rounded px-1">
                    <RotateCcw className="w-2.5 h-2.5 text-green-300" />
                    <span className="text-[10px] font-semibold text-green-300 uppercase tracking-wide">
                      Retorno 30d
                    </span>
                  </div>
                )}
              </div>
            ) : isBloqueado ? (
              <p className="mt-1 text-red-500 dark:text-red-400 font-medium">Bloqueado</p>
            ) : (
              <p className="mt-1 text-primary/70 font-medium">Disponível</p>
            )
          )}
        </button>

        {/* Botão de bloquear/desbloquear - só aparece se não tem consulta */}
        {!hasConsulta && !compact && (
          <button
            type="button"
            onClick={(e) => handleToggleSlotBlock(slot, e)}
            className={`absolute top-1 right-1 p-1 rounded transition-colors ${
              isBloqueado 
                ? "text-green-600 hover:bg-green-100 dark:hover:bg-green-900/30" 
                : "text-red-500 hover:bg-red-100 dark:hover:bg-red-900/30"
            }`}
            title={isBloqueado ? "Liberar horário" : "Bloquear horário"}
          >
            {isBloqueado ? <Unlock className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
          </button>
        )}
      </div>
    );
  }

  function renderWeekView() {
    const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
    const weekDays = eachDayOfInterval({
      start: weekStart,
      end: endOfWeek(weekStart, { weekStartsOn: 1 }),
    });

    return (
      <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
        {weekDays.map((day) => {
          const daySlots = getSlotsForDay(day);
          const dayIsToday = isToday(day);

          return (
            <Card
              key={day.toISOString()}
              className={`card-shadow ${dayIsToday ? "ring-2 ring-primary shadow-lg" : ""}`}
            >
              <CardContent className="p-3">
                <div className={`flex items-center justify-between mb-3 pb-2 border-b ${dayIsToday ? "border-primary" : "border-border"}`}>
                  <button
                    type="button"
                    onClick={() => handleDayClick(day)}
                    className="text-center flex-1 transition-colors rounded-t hover:bg-muted/50"
                  >
                    <p className={`text-xs uppercase font-medium ${dayIsToday ? "text-primary" : "text-muted-foreground"}`}>
                      {format(day, "EEE", { locale: ptBR })}
                    </p>
                    <p className={`text-lg font-bold ${dayIsToday ? "text-primary" : "text-foreground"}`}>
                      {format(day, "dd")}
                    </p>
                  </button>
                  {daySlots.length > 0 && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0">
                          <MoreVertical className="w-3.5 h-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleBlockAllDay(day, true)} className="text-amber-600">
                          <Ban className="w-4 h-4 mr-2" />
                          Bloquear todos livres
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => handleBlockAllDay(day, false)} className="text-green-600">
                          <Unlock className="w-4 h-4 mr-2" />
                          Liberar todos bloqueados
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setBulkDeleteDay(day)} className="text-destructive">
                          <Trash2 className="w-4 h-4 mr-2" />
                          Excluir horários sem consulta
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </div>

                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {daySlots.length === 0 ? (
                    <p className="text-xs text-center text-muted-foreground py-4">
                      Sem horários
                    </p>
                  ) : (
                    daySlots.map((slot) => renderSlot(slot))
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    );
  }

  function renderDayView() {
    const daySlots = getSlotsForDay(currentDate);
    const freeSlots = daySlots.filter(s => getSlotStatus(s).status === "livre").length;
    const bookedSlots = daySlots.filter(s => getSlotStatus(s).status === "reservado").length;
    const blockedSlots = daySlots.filter(s => getSlotStatus(s).status === "indisponivel").length;

    return (
      <Card className="card-shadow">
        <CardContent className="p-4 md:p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4 pb-3 border-b">
            <div className="flex items-center gap-3">
              <div className={`p-3 rounded-xl ${isToday(currentDate) ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                <span className="text-2xl font-bold">{format(currentDate, "dd")}</span>
              </div>
              <div>
                <p className="text-lg font-semibold capitalize">
                  {format(currentDate, "EEEE", { locale: ptBR })}
                </p>
                <p className="text-sm text-muted-foreground">
                  {format(currentDate, "MMMM 'de' yyyy", { locale: ptBR })}
                </p>
              </div>
            </div>
            
            {/* Stats do dia */}
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 text-sm">
                <Badge variant="outline" className="gap-1">
                  <div className="w-2 h-2 rounded-full bg-primary/50"></div>
                  {freeSlots} livres
                </Badge>
                <Badge variant="outline" className="gap-1 bg-blue-50 dark:bg-blue-950">
                  <div className="w-2 h-2 rounded-full bg-blue-600"></div>
                  {bookedSlots} agendados
                </Badge>
                {blockedSlots > 0 && (
                  <Badge variant="outline" className="gap-1 bg-red-50 dark:bg-red-950">
                    <div className="w-2 h-2 rounded-full bg-red-500"></div>
                    {blockedSlots} bloqueados
                  </Badge>
                )}
              </div>
              
              <div className="flex items-center gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="gap-1">
                      <MoreVertical className="w-4 h-4" />
                      Ações do Dia
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => handleBlockAllDay(currentDate, true)} className="text-amber-600">
                      <Ban className="w-4 h-4 mr-2" />
                      Bloquear todos livres
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => handleBlockAllDay(currentDate, false)} className="text-green-600">
                      <Unlock className="w-4 h-4 mr-2" />
                      Liberar todos bloqueados
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setBulkDeleteDay(currentDate)} className="text-destructive">
                      <Trash2 className="w-4 h-4 mr-2" />
                      Excluir horários sem consulta
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <Button
                  size="sm"
                  onClick={() => handleDayClick(currentDate)}
                  className="gap-2"
                  disabled={medicos.length === 0 || locais.length === 0}
                >
                  <Plus className="w-4 h-4" />
                  Agendar
                </Button>
              </div>
            </div>
          </div>

          {daySlots.length === 0 ? (
            <div className="text-center py-12">
              <CalendarIcon className="w-12 h-12 mx-auto mb-3 text-muted-foreground/30" />
              <p className="text-muted-foreground">Nenhum horário para este dia</p>
            </div>
          ) : (
            <div className="space-y-3">
              {daySlots.map((slot) => {
                const slotInfo = getSlotStatus(slot);
                const isLivre = slotInfo.status === "livre";
                const isOrdemChegada = slotInfo.status === "ordem_chegada";
                const isOnline = slotInfo.origem === "online";
                const isInterna = slotInfo.origem === "interna" || slotInfo.origem === "ia_whatsapp";
                const isBloqueado = slotInfo.status === "indisponivel";
                const hasConsulta = slot.consultas && slot.consultas.length > 0;
                const medicoNome = slot.medicos?.nome || medicos.find(m => m.id === slot.medico_id)?.nome;

                return (
                  <div
                    key={slot.id}
                    className={`flex items-center justify-between p-4 rounded-xl border-2 transition-all ${
                      isLivre
                        ? "bg-white dark:bg-card border-blue-200 dark:border-blue-800 hover:border-blue-400"
                        : isOrdemChegada
                        ? "bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700"
                        : isOnline
                        ? "bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-700"
                        : isInterna
                        ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700"
                        : isBloqueado
                        ? "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800"
                        : "bg-muted/50 border-border"
                    }`}
                  >
                    <div className="flex items-center gap-4 flex-wrap">
                      {/* Ícone de bloqueio à esquerda do horário */}
                      {isBloqueado && (
                        <Ban className="w-5 h-5 text-red-500" />
                      )}
                      
                      {/* Horário */}
                      <div className="flex items-center gap-2">
                        <Clock className={`w-5 h-5 ${isBloqueado ? "text-red-500" : "text-muted-foreground"}`} />
                        <span className={`text-lg font-bold ${isBloqueado ? "text-red-600 dark:text-red-400" : "text-foreground"}`}>
                          {format(parseISO(slot.data_hora), "HH:mm")}
                        </span>
                      </div>
                      
                      {/* Badge do Médico - Amarelo */}
                      {medicoNome && (
                        <Badge className="bg-amber-400 hover:bg-amber-500 text-amber-950 border-0 text-xs font-medium uppercase px-3 py-1">
                          <User className="w-3 h-3 mr-1" />
                          Dr(a). {medicoNome}
                        </Badge>
                      )}
                      
                      {/* Badge do Local - Cinza */}
                      {slot.locais_atendimento && (
                        <Badge variant="secondary" className="bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 border-0 text-xs px-3 py-1">
                          <MapPin className="w-3 h-3 mr-1" />
                          {slot.locais_atendimento.nome_local}
                        </Badge>
                      )}
                      
                      {/* Badge de Status */}
                      {isOrdemChegada ? (
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge className="bg-amber-600 text-white text-xs">
                            <Users className="w-3 h-3 mr-1" />
                            Ordem de Chegada ({slotInfo.totalPacientes})
                          </Badge>
                          <span className="font-medium text-foreground">{slotInfo.pacienteNome}</span>
                        </div>
                      ) : slotInfo.pacienteNome ? (
                        <div className="flex items-center gap-2 flex-wrap">
                          {isOnline ? (
                            <Badge className="bg-blue-600 text-white text-xs">
                              <Globe className="w-3 h-3 mr-1" />
                              Online
                            </Badge>
                          ) : (
                            <Badge className="bg-emerald-600 text-white text-xs">
                              <Building2 className="w-3 h-3 mr-1" />
                              Interno
                            </Badge>
                          )}
                          <span className="font-medium text-foreground">{slotInfo.pacienteNome}</span>
                          {slotInfo.hasConsulta && <Badge variant="secondary" className="text-xs">Consulta</Badge>}
                          {slotInfo.exameNome && (
                            <Badge variant="secondary" className="text-xs gap-1">
                              <FlaskConical className="w-3 h-3" />
                              Exame: {slotInfo.exameNome}
                            </Badge>
                          )}
                          {slotInfo.isRetorno && (
                            <Badge className="bg-green-600 hover:bg-green-700 text-white text-xs gap-1">
                              <RotateCcw className="w-3 h-3" />
                              Retorno 30d (R$ 0)
                            </Badge>
                          )}
                        </div>
                      ) : isBloqueado ? (
                        <Badge className="bg-red-500 hover:bg-red-600 text-white text-xs px-3 py-1">Bloqueado</Badge>
                      ) : (
                        <Badge className="bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 border-0 text-xs px-3 py-1">Disponível</Badge>
                      )}
                    </div>
                    
                    {/* Ações à direita */}
                    <div className="flex items-center gap-3">
                      {(isLivre || isOrdemChegada) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleSlotClick(slot)}
                          className="gap-1 text-blue-600 hover:text-blue-700 hover:bg-blue-50 font-medium"
                        >
                          <UserPlus className="w-4 h-4" />
                          {isOrdemChegada ? "+ Paciente" : "Marcar"}
                        </Button>
                      )}
                      {hasConsulta && slot.consultas && slot.consultas.length > 0 && !isOrdemChegada && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => abrirEdicaoSlot(slot)}
                          className="gap-1 text-amber-600 hover:text-amber-700 hover:bg-amber-50 font-medium"
                        >
                          <Edit className="w-4 h-4" />
                          Editar
                        </Button>
                      )}
                      {!hasConsulta && (
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={(e) => handleToggleSlotBlock(slot, e)}
                          className={isBloqueado ? "text-green-600 hover:text-green-700 hover:bg-green-50" : "text-red-500 hover:text-red-600 hover:bg-red-50"}
                          title={isBloqueado ? "Liberar horário" : "Bloquear horário"}
                        >
                          {isBloqueado ? <Unlock className="w-5 h-5" /> : <Ban className="w-5 h-5" />}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  function handleDayClick(day: Date) {
    if (medicos.length === 0 || locais.length === 0) {
      toast.error("Configure médicos e locais antes de agendar");
      return;
    }

    // CRITICAL: Se não tem filtro de médico, exigir seleção para evitar agendar no médico errado
    if (filterMedico === "todos") {
      toast.error("Selecione um médico no filtro antes de agendar");
      return;
    }
    
    // Create a temporary slot for this day
    const dateTime = new Date(day);
    dateTime.setHours(8, 0, 0, 0);
    
    const medicoId = filterMedico;
    const medicoLocais = locais.filter(l => l.medico_id === medicoId);
    const localId = medicoLocais[0]?.id || locais[0].id;
    const local = locais.find(l => l.id === localId);
    
    const tempSlot: Slot = {
      id: 'manual-' + Date.now(),
      local_id: localId,
      data_hora: dateTime.toISOString(),
      disponivel: true,
      medico_id: medicoId,
      locais_atendimento: local ? { nome_local: local.nome_local, tipo_atendimento: local.tipo_atendimento } : undefined,
      medicos: medicos.find(m => m.id === medicoId) ? { nome: medicos.find(m => m.id === medicoId)!.nome } : undefined,
      consultas: [],
    };
    setSelectedSlot(tempSlot);
    setAgendaModalOpen(true);
  }

  // Estado para visualização expandida do dia no mês
  const [expandedMonthDay, setExpandedMonthDay] = useState<Date | null>(null);

  function renderMonthView() {
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(currentDate);
    const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 });
    const calendarEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
    const calendarDays = eachDayOfInterval({ start: calendarStart, end: calendarEnd });

    // Se tem dia expandido, mostrar os slots desse dia
    if (expandedMonthDay) {
      const daySlots = getSlotsForDay(expandedMonthDay);
      const freeSlots = daySlots.filter(s => getSlotStatus(s).status === "livre").length;
      const bookedSlots = daySlots.filter(s => getSlotStatus(s).status === "reservado").length;
      const blockedSlots = daySlots.filter(s => getSlotStatus(s).status === "indisponivel").length;

      return (
        <Card className="card-shadow">
          <CardContent className="p-4 md:p-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4 pb-3 border-b">
              <div className="flex items-center gap-3">
                <Button variant="ghost" size="sm" onClick={() => setExpandedMonthDay(null)}>
                  <ChevronLeft className="w-4 h-4 mr-1" />
                  Voltar
                </Button>
                <div className={`p-3 rounded-xl ${isToday(expandedMonthDay) ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                  <span className="text-2xl font-bold">{format(expandedMonthDay, "dd")}</span>
                </div>
                <div>
                  <p className="text-lg font-semibold capitalize">
                    {format(expandedMonthDay, "EEEE", { locale: ptBR })}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {format(expandedMonthDay, "MMMM 'de' yyyy", { locale: ptBR })}
                  </p>
                </div>
              </div>
              
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 text-sm">
                  <Badge variant="outline" className="gap-1">
                    <div className="w-2 h-2 rounded-full bg-primary/50"></div>
                    {freeSlots} livres
                  </Badge>
                  <Badge variant="outline" className="gap-1 bg-blue-50 dark:bg-blue-950">
                    <div className="w-2 h-2 rounded-full bg-blue-600"></div>
                    {bookedSlots} agendados
                  </Badge>
                  {blockedSlots > 0 && (
                    <Badge variant="outline" className="gap-1 bg-red-50 dark:bg-red-950">
                      <div className="w-2 h-2 rounded-full bg-red-500"></div>
                      {blockedSlots} bloqueados
                    </Badge>
                  )}
                </div>
                
                <div className="flex items-center gap-2">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" className="gap-1">
                        <MoreVertical className="w-4 h-4" />
                        Ações
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => handleBlockAllDay(expandedMonthDay, true)} className="text-amber-600">
                        <Ban className="w-4 h-4 mr-2" />
                        Bloquear todos livres
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleBlockAllDay(expandedMonthDay, false)} className="text-green-600">
                        <Unlock className="w-4 h-4 mr-2" />
                        Liberar todos bloqueados
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setBulkDeleteDay(expandedMonthDay)} className="text-destructive">
                        <Trash2 className="w-4 h-4 mr-2" />
                        Excluir horários sem consulta
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <Button
                    size="sm"
                    onClick={() => handleDayClick(expandedMonthDay)}
                    className="gap-2"
                    disabled={medicos.length === 0 || locais.length === 0}
                  >
                    <Plus className="w-4 h-4" />
                    Agendar
                  </Button>
                </div>
              </div>
            </div>

            {daySlots.length === 0 ? (
              <div className="text-center py-12">
                <CalendarIcon className="w-12 h-12 mx-auto mb-3 text-muted-foreground/30" />
                <p className="text-muted-foreground">Nenhum horário para este dia</p>
              </div>
            ) : (
              <div className="space-y-3">
                {daySlots.map((slot) => {
                  const slotInfo = getSlotStatus(slot);
                  const isLivre = slotInfo.status === "livre";
                  const isOrdemChegada = slotInfo.status === "ordem_chegada";
                  const isOnline = slotInfo.origem === "online";
                  const isInterna = slotInfo.origem === "interna";
                  const isBloqueado = slotInfo.status === "indisponivel";
                  const hasConsulta = slot.consultas && slot.consultas.length > 0;
                  const medicoNome = slot.medicos?.nome || medicos.find(m => m.id === slot.medico_id)?.nome;

                  return (
                    <div
                      key={slot.id}
                      className={`flex items-center justify-between p-4 rounded-xl border-2 transition-all ${
                        isLivre
                          ? "bg-white dark:bg-card border-blue-200 dark:border-blue-800 hover:border-blue-400"
                          : isOrdemChegada
                          ? "bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700"
                          : isOnline
                          ? "bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-700"
                          : isInterna
                          ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700"
                          : isBloqueado
                          ? "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800"
                          : "bg-muted/50 border-border"
                      }`}
                    >
                      <div className="flex items-center gap-4 flex-wrap">
                        {/* Ícone de bloqueio à esquerda do horário */}
                        {isBloqueado && (
                          <Ban className="w-5 h-5 text-red-500" />
                        )}
                        
                        {/* Horário */}
                        <div className="flex items-center gap-2">
                          <Clock className={`w-5 h-5 ${isBloqueado ? "text-red-500" : "text-muted-foreground"}`} />
                          <span className={`text-lg font-bold ${isBloqueado ? "text-red-600 dark:text-red-400" : "text-foreground"}`}>
                            {format(parseISO(slot.data_hora), "HH:mm")}
                          </span>
                        </div>
                        
                        {/* Badge do Médico - Amarelo */}
                        {medicoNome && (
                          <Badge className="bg-amber-400 hover:bg-amber-500 text-amber-950 border-0 text-xs font-medium uppercase px-3 py-1">
                            <User className="w-3 h-3 mr-1" />
                            Dr(a). {medicoNome}
                          </Badge>
                        )}
                        
                        {/* Badge do Local - Cinza */}
                        {slot.locais_atendimento && (
                          <Badge variant="secondary" className="bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 border-0 text-xs px-3 py-1">
                            <MapPin className="w-3 h-3 mr-1" />
                            {slot.locais_atendimento.nome_local}
                          </Badge>
                        )}
                        
                        {/* Badge de Status */}
                        {isOrdemChegada ? (
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge className="bg-amber-600 text-white text-xs">
                              <Users className="w-3 h-3 mr-1" />
                              Ordem de Chegada ({slotInfo.totalPacientes})
                            </Badge>
                            <span className="font-medium text-foreground">{slotInfo.pacienteNome}</span>
                          </div>
                        ) : slotInfo.pacienteNome ? (
                          <div className="flex items-center gap-2 flex-wrap">
                            {isOnline ? (
                              <Badge className="bg-blue-600 text-white text-xs">
                                <Globe className="w-3 h-3 mr-1" />
                                Online
                              </Badge>
                            ) : (
                              <Badge className="bg-emerald-600 text-white text-xs">
                                <Building2 className="w-3 h-3 mr-1" />
                                Interno
                              </Badge>
                            )}
                            <span className="font-medium text-foreground">{slotInfo.pacienteNome}</span>
                            {slotInfo.hasConsulta && <Badge variant="secondary" className="text-xs">Consulta</Badge>}
                            {slotInfo.exameNome && (
                              <Badge variant="secondary" className="text-xs gap-1">
                                <FlaskConical className="w-3 h-3" />
                                Exame: {slotInfo.exameNome}
                              </Badge>
                            )}
                            {slotInfo.isRetorno && (
                              <Badge className="bg-green-600 hover:bg-green-700 text-white text-xs gap-1">
                                <RotateCcw className="w-3 h-3" />
                                Retorno 30d (R$ 0)
                              </Badge>
                            )}
                          </div>
                        ) : isBloqueado ? (
                          <Badge className="bg-red-500 hover:bg-red-600 text-white text-xs px-3 py-1">Bloqueado</Badge>
                        ) : (
                          <Badge className="bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300 border-0 text-xs px-3 py-1">Disponível</Badge>
                        )}
                      </div>
                      
                      {/* Ações à direita */}
                      <div className="flex items-center gap-3">
                        {(isLivre || isOrdemChegada) && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleSlotClick(slot)}
                            className="gap-1 text-blue-600 hover:text-blue-700 hover:bg-blue-50 font-medium"
                          >
                            <UserPlus className="w-4 h-4" />
                            {isOrdemChegada ? "+ Paciente" : "Marcar"}
                          </Button>
                        )}
                        {hasConsulta && slot.consultas && slot.consultas.length > 0 && !isOrdemChegada && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => abrirEdicaoSlot(slot)}
                            className="gap-1 text-amber-600 hover:text-amber-700 hover:bg-amber-50 font-medium"
                          >
                            <Edit className="w-4 h-4" />
                            Editar
                          </Button>
                        )}
                        {!hasConsulta && (
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={(e) => handleToggleSlotBlock(slot, e)}
                            className={isBloqueado ? "text-green-600 hover:text-green-700 hover:bg-green-50" : "text-red-500 hover:text-red-600 hover:bg-red-50"}
                            title={isBloqueado ? "Liberar horário" : "Bloquear horário"}
                          >
                            {isBloqueado ? <Unlock className="w-5 h-5" /> : <Ban className="w-5 h-5" />}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      );
    }

    return (
      <Card className="card-shadow">
        <CardContent className="p-4">
          <div className="grid grid-cols-7 gap-1 mb-2">
            {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((day) => (
              <div key={day} className="text-center text-xs font-medium text-muted-foreground py-2">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((day) => {
              const daySlots = getSlotsForDay(day);
              const dayIsToday = isToday(day);
              const isCurrentMonth = isSameMonth(day, currentDate);
              const freeSlots = daySlots.filter(s => getSlotStatus(s).status === "livre").length;
              const bookedSlots = daySlots.filter(s => getSlotStatus(s).status === "reservado").length;
              const blockedSlots = daySlots.filter(s => getSlotStatus(s).status === "indisponivel").length;

              return (
                <button
                  type="button"
                  key={day.toISOString()}
                  onClick={() => isCurrentMonth && setExpandedMonthDay(day)}
                  disabled={!isCurrentMonth}
                  className={`min-h-[80px] p-2 border rounded-lg text-left transition-all ${
                    dayIsToday ? "border-primary bg-primary/5" : "border-border"
                  } ${!isCurrentMonth ? "opacity-40" : "hover:bg-muted/50 cursor-pointer"}`}
                >
                  <p className={`text-sm font-medium ${dayIsToday ? "text-primary" : ""}`}>
                    {format(day, "dd")}
                  </p>
                  {daySlots.length > 0 && (
                    <div className="mt-1 space-y-1">
                      {freeSlots > 0 && (
                        <div className="flex items-center gap-1">
                          <div className="w-2 h-2 rounded-full bg-primary/50"></div>
                          <span className="text-[10px] text-muted-foreground">{freeSlots} livre{freeSlots > 1 ? 's' : ''}</span>
                        </div>
                      )}
                      {bookedSlots > 0 && (
                        <div className="flex items-center gap-1">
                          <div className="w-2 h-2 rounded-full bg-blue-600"></div>
                          <span className="text-[10px] text-muted-foreground">{bookedSlots} agend.</span>
                        </div>
                      )}
                      {blockedSlots > 0 && (
                        <div className="flex items-center gap-1">
                          <div className="w-2 h-2 rounded-full bg-red-500"></div>
                          <span className="text-[10px] text-muted-foreground">{blockedSlots} bloq.</span>
                        </div>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  const filteredLocaisForMedico = gerarForm.medicoId 
    ? locais
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Agenda</h2>
          <p className="text-muted-foreground">Gerencie a agenda dos médicos vinculados</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setOrdemChegadaModalOpen(true)} className="gap-2">
            <UserCheck className="h-4 w-4" />
            Ordem de Chegada
          </Button>
          <Button variant="outline" onClick={() => setEncaixeModalOpen(true)} className="gap-2">
            <UserPlus className="h-4 w-4" />
            Encaixe
          </Button>
          <Button variant="outline" onClick={() => setListaEsperaModalOpen(true)} className="gap-2">
            <Users className="h-4 w-4" />
            Lista de Espera
          </Button>
          {podeGerenciarAgenda && (
            <Button onClick={() => setGerarSlotsModalOpen(true)} className="gap-2">
              <Plus className="h-4 w-4" />
              Gerar Horários
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card className="card-shadow">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">Filtros:</span>
            </div>
            
            <Select value={filterMedico} onValueChange={setFilterMedico}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Médico" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os médicos</SelectItem>
                {medicos.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    Dr(a). {m.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterLocal} onValueChange={setFilterLocal}>
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Local" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os locais</SelectItem>
                {/* Mostrar apenas nomes únicos de locais */}
                {[...new Map(locais.map(l => [l.nome_local, l])).values()].map((l) => (
                  <SelectItem key={l.nome_local} value={l.nome_local}>
                    {l.nome_local}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={filterOrigem} onValueChange={setFilterOrigem}>
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="livres">Livres</SelectItem>
                <SelectItem value="online">Online</SelectItem>
                <SelectItem value="interna">Interna</SelectItem>
              </SelectContent>
            </Select>

            <Tabs value={viewMode} onValueChange={(v) => setViewMode(v as ViewMode)} className="ml-auto">
              <TabsList>
                <TabsTrigger value="dia" className="gap-1">
                  <CalendarDays className="h-4 w-4" />
                  <span className="hidden sm:inline">Dia</span>
                </TabsTrigger>
                <TabsTrigger value="semana" className="gap-1">
                  <CalendarRange className="h-4 w-4" />
                  <span className="hidden sm:inline">Semana</span>
                </TabsTrigger>
                <TabsTrigger value="mes" className="gap-1">
                  <LayoutGrid className="h-4 w-4" />
                  <span className="hidden sm:inline">Mês</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </CardContent>
      </Card>

      {/* Navigation */}
      <div className="flex items-center justify-between bg-card p-4 rounded-xl border">
        <Button variant="outline" size="sm" onClick={handlePrev}>
          <ChevronLeft className="w-4 h-4" />
        </Button>
        <div className="flex items-center gap-3">
          <span className="font-medium capitalize text-center">
            {getNavigationLabel()}
          </span>
          <Button variant="ghost" size="sm" onClick={handleToday}>
            Hoje
          </Button>
        </div>
        <Button variant="outline" size="sm" onClick={handleNext}>
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>

      {/* Calendar Views */}
      {medicos.length === 0 ? (
        <Card className="card-shadow">
          <CardContent className="py-12 text-center">
            <CalendarIcon className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-50" />
            <p className="text-muted-foreground">Nenhum médico vinculado à clínica</p>
          </CardContent>
        </Card>
      ) : (
        <>
          {viewMode === "dia" && renderDayView()}
          {viewMode === "semana" && renderWeekView()}
          {viewMode === "mes" && renderMonthView()}
        </>
      )}

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 bg-primary/30 rounded border border-primary/40"></div>
          <span>Disponível</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 bg-blue-600 rounded"></div>
          <span>Agendado Online</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 bg-emerald-600 rounded"></div>
          <span>Agendado Interno</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 bg-red-200 dark:bg-red-900/50 rounded border border-red-400"></div>
          <span>Bloqueado</span>
        </div>
      </div>

      {/* Modal Gerar Slots */}
      <Dialog open={gerarSlotsModalOpen} onOpenChange={setGerarSlotsModalOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarRange className="w-5 h-5" />
              Gerar Horários em Lote
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-4">
            <div>
              <Label>Médico *</Label>
              <Select value={gerarForm.medicoId} onValueChange={(v) => setGerarForm(prev => ({ ...prev, medicoId: v }))}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o médico" />
                </SelectTrigger>
                <SelectContent>
                  {medicos.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      Dr(a). {m.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>Local de Atendimento *</Label>
              <Select 
                value={gerarForm.localId} 
                onValueChange={(v) => setGerarForm(prev => ({ ...prev, localId: v }))}
                disabled={!gerarForm.medicoId}
              >
                <SelectTrigger>
                  <SelectValue placeholder={gerarForm.medicoId ? "Selecione o local" : "Selecione um médico primeiro"} />
                </SelectTrigger>
                <SelectContent>
                  {filteredLocaisForMedico.map((local) => (
                    <SelectItem key={local.id} value={local.id}>
                      {local.nome_local}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {gerarForm.medicoId && filteredLocaisForMedico.length === 0 && (
                <p className="text-xs text-destructive mt-1">Este médico não possui locais cadastrados</p>
              )}
            </div>

            <div>
              <Label>Período *</Label>
              <Calendar
                mode="range"
                selected={gerarForm.dateRange}
                onSelect={(range) => setGerarForm(prev => ({ ...prev, dateRange: range as { from: Date; to: Date } }))}
                disabled={(date) => date < startOfDay(new Date())}
                locale={ptBR}
                numberOfMonths={1}
                className={cn("rounded-md border pointer-events-auto")}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Horário Inicial</Label>
                <Select value={gerarForm.horaInicial} onValueChange={(v) => setGerarForm(prev => ({ ...prev, horaInicial: v }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {timeOptions.map((time) => (
                      <SelectItem key={time} value={time}>{time}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Horário Final</Label>
                <Select value={gerarForm.horaFinal} onValueChange={(v) => setGerarForm(prev => ({ ...prev, horaFinal: v }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {timeOptions.map((time) => (
                      <SelectItem key={time} value={time}>{time}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label>Intervalo entre Consultas</Label>
              <Select value={gerarForm.intervalo} onValueChange={(v) => setGerarForm(prev => ({ ...prev, intervalo: v }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {intervalOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="mb-2 block">Dias da Semana *</Label>
              <div className="flex flex-wrap gap-2">
                {diasSemanaOptions.map((dia) => (
                  <button
                    key={dia.value}
                    type="button"
                    onClick={() => {
                      setGerarForm(prev => {
                        const isSelected = prev.diasSemana.includes(dia.value);
                        const newDias = isSelected
                          ? prev.diasSemana.filter(d => d !== dia.value)
                          : [...prev.diasSemana, dia.value].sort((a, b) => a - b);
                        return { ...prev, diasSemana: newDias };
                      });
                    }}
                    className={cn(
                      "px-3 py-2 text-sm font-medium rounded-lg border transition-colors",
                      gerarForm.diasSemana.includes(dia.value)
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background text-muted-foreground border-border hover:bg-muted"
                    )}
                  >
                    {dia.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Selecione os dias da semana para gerar horários
              </p>
            </div>

            <div className="flex items-center space-x-2">
              <Checkbox
                id="excluirFimSemana"
                checked={gerarForm.excluirFimSemana}
                onCheckedChange={(checked) => {
                  setGerarForm(prev => {
                    const newDias = checked 
                      ? prev.diasSemana.filter(d => d !== 0 && d !== 6) // Remove Dom (0) e Sab (6)
                      : prev.diasSemana;
                    return { ...prev, excluirFimSemana: checked as boolean, diasSemana: newDias };
                  });
                }}
              />
              <label htmlFor="excluirFimSemana" className="text-sm font-medium cursor-pointer">
                Excluir finais de semana
              </label>
            </div>

            <Button
              onClick={handleGerarSlots}
              className="w-full"
              disabled={gerarLoading || !gerarForm.medicoId || !gerarForm.localId || !gerarForm.dateRange?.from || gerarForm.diasSemana.length === 0}
            >
              {gerarLoading ? "Gerando..." : "Gerar Horários"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal Agendamento Interno */}
      {selectedSlot && (() => {
        const medicoInfo = medicosCompletos.find(m => m.id === selectedSlot.medico_id);
        const slotLocais = locais.filter(l => l.medico_id === selectedSlot.medico_id).map(l => ({
          id: l.id,
          nome_local: l.nome_local
        }));
        return (
          <AgendaInternaModal
            open={agendaModalOpen}
            onOpenChange={setAgendaModalOpen}
            slotId={selectedSlot.id}
            slotDataHora={selectedSlot.data_hora}
            localId={selectedSlot.local_id}
            localNome={selectedSlot.locais_atendimento?.nome_local || ""}
            medicoId={selectedSlot.medico_id}
            valorConsulta={medicoInfo?.valor_consulta || 0}
            percentualRepasse={medicoInfo?.percentual_repasse || 70}
            usuariosClinica={usuariosClinica}
            locais={slotLocais}
            medicos={medicosCompletos.map(m => ({ id: m.id, nome: m.nome, especialidade: m.especialidade }))}
            clinicaId={clinicaData?.id}
            onSuccess={() => {
              fetchData();
              setAgendaModalOpen(false);
            }}
          />
        );
      })()}

      <Dialog open={!!slotParaEditar} onOpenChange={open => { if (!open) setSlotParaEditar(null); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Selecione o atendimento para editar</DialogTitle></DialogHeader>
          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {slotParaEditar?.consultas?.map(consulta => <Button key={consulta.id} variant="outline"
              className="w-full h-auto justify-start text-left whitespace-normal gap-2"
              onClick={() => { setSlotParaEditar(null); handleEditConsulta(consulta.id); }}>
              <Badge variant="secondary">{consulta.exameNome ? "Exame" : consulta.isRetorno ? "Retorno" : "Consulta"}</Badge>
              <span>{consulta.nome_paciente_consulta || consulta.pacientes?.nome || "Paciente"}
                {consulta.exameNome && <span className="block text-xs text-muted-foreground">{consulta.exameNome}</span>}
              </span>
            </Button>)}
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal de Edição de Consulta */}
      <EditarConsultaModal
        open={editarModalOpen}
        onOpenChange={setEditarModalOpen}
        consulta={selectedConsulta}
        onSuccess={() => {
          fetchData();
          setEditarModalOpen(false);
          setSelectedConsulta(null);
        }}
      />

      {/* Modal Lista de Espera */}
      <ListaEsperaModal
        open={listaEsperaModalOpen}
        onOpenChange={setListaEsperaModalOpen}
        clinicaId={clinicaData?.id || ""}
        medicos={medicos}
        onAgendarPaciente={(paciente) => {
          // Pre-fill and open agenda modal
          toast.info(`Agende o paciente ${paciente.paciente_nome} em um horário disponível`);
        }}
      />

      {/* Modal Encaixe */}
      <EncaixeModal
        open={encaixeModalOpen}
        onOpenChange={setEncaixeModalOpen}
        clinicaId={clinicaData?.id || ""}
        medicos={medicosCompletos}
        locais={locais}
        onSuccess={fetchData}
      />

      {/* Modal Ordem de Chegada */}
      <OrdemChegadaModal
        open={ordemChegadaModalOpen}
        onOpenChange={setOrdemChegadaModalOpen}
        clinicaId={clinicaData?.id || ""}
        medicos={medicosCompletos}
        locais={locais}
        onSuccess={fetchData}
      />

      {/* Modal Detalhes do Paciente */}
      <PacienteDetalhesModal
        open={pacienteDetalhesOpen}
        onOpenChange={setPacienteDetalhesOpen}
        paciente={pacienteDetalhes}
        consultaCount={pacienteConsultaCount}
        isInterno={false}
        onUpdate={fetchData}
      />

      {/* Alert Dialog para confirmar exclusão em massa */}
      <AlertDialog open={!!bulkDeleteDay} onOpenChange={(open) => !open && setBulkDeleteDay(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir horários do dia?</AlertDialogTitle>
            <AlertDialogDescription>
              Todos os horários sem consulta agendada do dia {bulkDeleteDay ? format(bulkDeleteDay, "dd/MM/yyyy", { locale: ptBR }) : ""} serão excluídos permanentemente. Horários com consultas não serão afetados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => bulkDeleteDay && handleDeleteAllDaySlots(bulkDeleteDay)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
