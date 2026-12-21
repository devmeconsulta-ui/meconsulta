import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { photoSessionHeaders } from "@/lib/prontuarioFotos";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { medicalRequestError } from "@/lib/accountSession";

type Patient = { id: string; nome: string; cpf: string | null; data_nascimento: string | null };
async function request(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("medico-atendimento", { body, headers: photoSessionHeaders() });
  if (error || data?.error) throw new Error(await medicalRequestError(error, data));
  return data;
}
export function AtenderAvulsoModal({ open, onOpenChange, onCreated, initialClinicId="" }: { open: boolean; onOpenChange: (open: boolean) => void; onCreated: (id: string) => void; initialClinicId?: string }) {
  const { currentUser } = useAuth();
  const expectedMedicoId = currentUser?.medicoId;
  const [canStart, setCanStart] = useState(false);
  const [clinics, setClinics] = useState<{id:string;nome:string}[]>([]);
  const [clinic, setClinic] = useState("");
  const [search, setSearch] = useState("");
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selected, setSelected] = useState<Patient | null>(null);
  const [page, setPage] = useState(0), [count, setCount] = useState(0);
  const [loading, setLoading] = useState(false), [saving, setSaving] = useState(false), [error, setError] = useState("");
  const [value, setValue] = useState("");
  const requestId = useRef("");
  useEffect(() => {
    if (!open) return;
    requestId.current = crypto.randomUUID(); setSelected(null); setSearch(""); setValue(""); setPage(0); setError("");setClinic("");setClinics([]);setPatients([]);setCount(0);setCanStart(false);
    let active = true;
    request({action:"clinics",expectedMedicoId}).then(data => { if(active){if(data.canStartVisit===false){setError("Você está na gestão da clínica. Volte à Área médica para iniciar o atendimento.");return;}if(initialClinicId&&!data.clinics.some((c:{id:string})=>c.id===initialClinicId)){setError("Seu perfil médico não está vinculado à clínica de origem. Confira o perfil conectado.");return;}setCanStart(true);setClinics(data.clinics);setClinic(initialClinicId||data.clinics[0]?.id || "");} }).catch(err => {if(active)setError(err.message);});
    return () => {active=false;};
  }, [open,expectedMedicoId,initialClinicId]);
  useEffect(() => {
    if (!open || !clinic || !canStart) return;
    let active = true; setLoading(true);setError("");setPatients([]);
    const timer = setTimeout(() => request({action:"search",clinicaId:clinic,search,page,expectedMedicoId}).then(data => {
      if(active){setPatients(data.patients);setCount(data.count);}
    }).catch(err=>{if(active)setError(err.message);}).finally(()=>{if(active)setLoading(false);}),350);
    return () => {active=false;clearTimeout(timer);};
  }, [open,clinic,search,page,canStart,expectedMedicoId]);
  async function create() {
    if(!canStart || !selected || value.trim()==="" || !Number.isFinite(Number(value.replace(",","."))) || Number(value.replace(",","."))<0) return;
    setSaving(true);setError("");
    try {
      const data=await request({action:"create",requestId:requestId.current,clinicaId:clinic,patientId:selected.id,value:Number(value.replace(",",".")),expectedMedicoId});
      toast.success("Atendimento avulso iniciado. Pagamento permanece pendente.");onOpenChange(false);onCreated(data.consultaId);
    } catch(err){setError((err as Error).message);} finally {setSaving(false);}
  }
  return <Dialog open={open} onOpenChange={value=>{if(!saving)onOpenChange(value);}}><DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Atender avulso</DialogTitle><DialogDescription>Busque no cadastro da clínica, incluindo pacientes importados, e abra um atendimento agora.</DialogDescription></DialogHeader>
    <Label htmlFor="avulso-clinic">Clínica</Label><select id="avulso-clinic" className="rounded-md border p-2 bg-background" value={clinic} onChange={e=>{setClinic(e.target.value);setSelected(null);setPage(0);}}>{clinics.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select>
    <Input aria-label="Buscar paciente no cadastro" placeholder="Nome, partes do nome, CPF ou telefone" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);setSelected(null);}} />
    {error&&<p role="alert" className="text-destructive text-sm">{error}</p>}
    {loading?<p role="status">Buscando pacientes…</p>:<div className="space-y-2">{patients.map(p=><Button key={p.id} variant={selected?.id===p.id?"default":"outline"} className="w-full h-auto justify-start whitespace-normal text-left" onClick={()=>{setSelected(p);requestId.current=crypto.randomUUID();}}><span>{p.nome}<span className="block text-xs">{p.data_nascimento?`Nascimento: ${p.data_nascimento.split('-').reverse().join('/')}`:"Nascimento não informado"}{p.cpf?` · CPF final ${p.cpf.replace(/\D/g,"").slice(-4)}`:""}</span></span></Button>)}{!patients.length&&!error&&<p>Nenhum paciente encontrado. Confira a clínica, tente parte do nome ou CPF. Cadastros pendentes de identificação continuam separados para conferência.</p>}</div>}
    <div className="flex justify-between items-center"><Button variant="outline" disabled={!page||loading} onClick={()=>setPage(p=>p-1)}>Anterior</Button><span className="text-sm">{count} pacientes · Página {page+1}</span><Button variant="outline" disabled={(page+1)*25>=count||loading} onClick={()=>setPage(p=>p+1)}>Próxima</Button></div>
    {selected&&<div className="space-y-3 border-t pt-3"><p>Paciente selecionado: <strong>{selected.nome}</strong></p><Label htmlFor="avulso-value">Valor da consulta (R$)</Label><Input id="avulso-value" inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} placeholder="Informe o valor; use 0 para atendimento sem cobrança"/><p className="text-xs text-muted-foreground">O atendimento começa agora. Nenhum pagamento será marcado como recebido.</p><Button disabled={saving||!value.trim()} onClick={create}>{saving?"Iniciando…":"Iniciar atendimento e abrir prontuário"}</Button></div>}
  </DialogContent></Dialog>;
}
