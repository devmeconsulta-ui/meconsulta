import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { photoSessionHeaders } from "@/lib/prontuarioFotos";
import { medicalRequestError } from "@/lib/accountSession";
import { formatPatientDate } from "@/lib/patientDates";
import { LegacyPatientHistory, SafeValue } from "@/components/clinica/LegacyPatientHistory";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Patient = {id:string;nome:string;data_nascimento?:string|null};
type Clinic = {id:string;nome:string};
type RecordRow = {id:string;created_at:string;[key:string]:unknown};
const labels: Record<string,string> = {queixa_principal:"Queixa principal",historia_doenca_atual:"História da doença atual",antecedentes_pessoais:"Antecedentes pessoais",antecedentes_familiares:"Antecedentes familiares",exame_fisico:"Exame físico",hipotese_diagnostica:"Hipótese diagnóstica",conduta:"Conduta",observacoes:"Observações",conteudo:"Prontuário livre"};
async function request<T>(body:Record<string,unknown>):Promise<T>{
  const {data,error}=await supabase.functions.invoke("medico-atendimento",{body,headers:photoSessionHeaders()});
  if(error||data?.error)throw new Error(await medicalRequestError(error,data));
  return data;
}

/** Registry search is independent of consultation date, status and service filters. */
export function MedicalPatientSearch({search}:{search:string}){
  const {currentUser}=useAuth();
  const doctor=currentUser?.medicoId;
  const [term,setTerm]=useState("");
  const [chosenClinic,setChosenClinic]=useState("");
  const [pagination,setPagination]=useState({term:"",clinic:"",page:0});
  const [selected,setSelected]=useState<{patient:Patient;clinic:string}|null>(null);
  useEffect(()=>{const timer=setTimeout(()=>setTerm(search.trim()),350);return()=>clearTimeout(timer);},[search]);
  const clinics=useQuery({queryKey:["medical-registry-clinics",doctor],enabled:!!doctor&&search.trim().length>=2,retry:false,queryFn:()=>request<{clinics:Clinic[]}>({action:"clinics",expectedMedicoId:doctor})});
  const clinic=chosenClinic||clinics.data?.clinics[0]?.id||"";
  const page=pagination.term===term&&pagination.clinic===clinic?pagination.page:0;
  const patients=useQuery({queryKey:["medical-registry-search",doctor,clinic,term,page],enabled:!!doctor&&!!clinic&&term.length>=2&&term===search.trim(),retry:false,queryFn:()=>request<{patients:Patient[];count:number}>({action:"search",clinicaId:clinic,search:term,page,expectedMedicoId:doctor})});
  const record=useQuery({queryKey:["medical-registry-record",doctor,selected?.clinic,selected?.patient.id],enabled:!!doctor&&!!selected,retry:false,queryFn:()=>request<{patient:Patient;anamneses:RecordRow[];free:RecordRow[]}>({action:"record",clinicaId:selected!.clinic,patientId:selected!.patient.id,expectedMedicoId:doctor})});
  if(!doctor||search.trim().length<2)return null;
  const error=clinics.error||patients.error;
  const waiting=term!==search.trim()||clinics.isLoading||patients.isLoading;
  return <section className="space-y-3 rounded-xl border bg-card p-4" aria-label="Pacientes no cadastro da clínica">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Pacientes no cadastro da clínica</h2><p className="text-sm text-muted-foreground">Busca em todos os pacientes liberados, incluindo importados e pacientes sem consulta. Os filtros de atendimentos não se aplicam aqui.</p></div>
      {!!clinics.data?.clinics.length&&<label className="text-sm">Clínica <select aria-label="Clínica para buscar pacientes" className="rounded-md border bg-background p-2" value={clinic} onChange={e=>{setChosenClinic(e.target.value);setSelected(null);}}>{clinics.data.clinics.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>}
    </div>
    {error?<p role="alert" className="text-sm text-destructive">{(error as Error).message}</p>:waiting?<p role="status" className="text-sm">Buscando no cadastro da clínica…</p>:!clinic?<p className="text-sm">Nenhuma clínica ativa vinculada ao seu perfil médico.</p>:<>
      {!patients.data?.patients.length&&<p className="text-sm text-muted-foreground">Nenhum paciente encontrado neste cadastro. Tente parte do nome, CPF ou telefone. Cadastros em conferência continuam separados.</p>}
      {patients.data?.patients.map(p=><div key={p.id} className="flex items-center justify-between gap-3 rounded-lg border p-3"><div><p className="font-medium">{p.nome}</p><p className="text-sm text-muted-foreground">Nascimento: {formatPatientDate(p.data_nascimento)}</p></div><Button variant="outline" onClick={()=>setSelected({patient:p,clinic})}>Ver prontuário</Button></div>)}
      {!!patients.data?.count&&<div className="flex items-center justify-between gap-2"><Button variant="outline" size="sm" disabled={!page} onClick={()=>setPagination({term,clinic,page:page-1})}>Anterior</Button><span className="text-sm">{patients.data.count} pacientes · Página {page+1} de {Math.ceil(patients.data.count/25)}</span><Button variant="outline" size="sm" disabled={(page+1)*25>=patients.data.count} onClick={()=>setPagination({term,clinic,page:page+1})}>Próxima</Button></div>}
    </>}
    <Dialog open={!!selected} onOpenChange={open=>{if(!open)setSelected(null);}}><DialogContent className="max-w-4xl max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Prontuário — {selected?.patient.nome}</DialogTitle><DialogDescription>Consulta ao histórico do paciente. Para registrar um novo atendimento, use Atender avulso.</DialogDescription></DialogHeader>
      {record.isLoading?<p>Carregando prontuário…</p>:record.error?<p role="alert" className="text-destructive">{(record.error as Error).message}</p>:record.data&&<>
        <p className="text-sm">Nascimento: {formatPatientDate(record.data.patient.data_nascimento)}</p>
        <section className="space-y-3"><h3 className="font-semibold">Seus prontuários no MeConsulta</h3>
          {![...record.data.anamneses,...record.data.free].length&&<p className="text-sm text-muted-foreground">Nenhum prontuário novo registrado por este perfil médico para o paciente. Confira o histórico antigo abaixo.</p>}
          {[...record.data.anamneses,...record.data.free].sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(row=><details key={row.id} className="rounded-lg border p-3"><summary className="cursor-pointer font-medium">{row.conteudo!==undefined?"Prontuário livre":"Prontuário estruturado"} · {new Date(row.created_at).toLocaleString("pt-BR")}</summary><div className="mt-3 space-y-3">{Object.entries(labels).filter(([key])=>row[key]!=null&&row[key]!=="").map(([key,label])=><section key={key}><h4 className="text-sm font-semibold">{label}</h4><SafeValue value={row[key]}/></section>)}</div></details>)}
        </section>
        {selected&&<section className="space-y-3 border-t pt-4"><h3 className="font-semibold">Histórico antigo do paciente</h3><LegacyPatientHistory key={selected.patient.id+selected.clinic} patientId={selected.patient.id} clinicaId={selected.clinic} expectedMedicoId={doctor}/></section>}
      </>}
    </DialogContent></Dialog>
  </section>;
}
