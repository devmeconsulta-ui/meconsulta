import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import DOMPurify from "dompurify";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { legacyRequest, legacyDate, legacyTitles, type LegacyEvent } from "@/lib/legacyHistory";
import { legacyClinicalContent } from "@/lib/legacyDocument";

const names: Record<string,string> = {conteudo:"Conteúdo clínico",profissional_origem:"Profissional de origem",procedimento:"Procedimento",tipo_repasse_origem:"Tipo de repasse na origem",valor_repasse_origem:"Repasse na origem",obs:"Observações",queixa_principal:"Queixa principal",h_m_a:"História da doença atual",h_p:"História pessoal",h_f:"História familiar",hipotese_diagnostica:"Hipótese diagnóstica",conduta:"Conduta",exame_fisico:"Exame físico",cid:"CID",receituario:"Receituário",impressao:"Versão de impressão",status:"Situação na origem",data:"Data",valor_total:"Valor original",valor_pago:"Valor pago na origem",valor_parcela:"Valor da parcela",valor_atual:"Valor original",desconto:"Desconto",descricao:"Descrição",forma_pagamento:"Forma de pagamento na origem",data_pago:"Data de pagamento na origem",data_vencimento:"Vencimento",qtd_procedimento:"Quantidade",num_parcela:"Parcela",carteirinha:"Carteirinha",validade:"Validade"};
export function SafeValue({ value }: { value: unknown }) {
  if (Array.isArray(value)) return <div className="space-y-3">{value.map((item,index)=><SafeValue key={index} value={item}/>)}</div>;
  if (typeof value !== "string") return <pre className="whitespace-pre-wrap break-words text-sm">{JSON.stringify(value,null,2)}</pre>;
  if (!/<[a-z][\s\S]*>/i.test(value)) return <p className="whitespace-pre-wrap break-words text-sm">{value}</p>;
  const clean=DOMPurify.sanitize(value,{
    FORBID_TAGS:["script","style","iframe","object","embed","form","input","button","video","audio","svg","math"],
    FORBID_ATTR:["style","srcset"],
    ALLOWED_URI_REGEXP:/^(?:data:image\/(?:png|jpeg|gif|webp);base64,|#)/i,
  });
  return <div className="prose prose-sm max-w-none break-words dark:prose-invert [&_img]:max-w-full [&_table]:max-w-full" dangerouslySetInnerHTML={{__html:clean}} />;
}
function Details({ event, scope }: { event: LegacyEvent; scope: Record<string,string> }) {
  const [showPrint,setShowPrint]=useState(false);
  const {data,isLoading,error}=useQuery({queryKey:["legacy-detail",scope,event.lote_id,event.tabela,event.origem_id],queryFn:()=>legacyRequest<{event:LegacyEvent}>({action:"detail",...scope,table:event.tabela,sourceId:event.origem_id,loteId:event.lote_id})});
  if(isLoading)return <p className="py-6 text-sm">Carregando documento…</p>;
  if(error)return <p role="alert" className="text-sm text-destructive">{(error as Error).message}</p>;
  const raw=data?.event.dados||{};
  const content=legacyClinicalContent(raw,Object.keys(names));
  let fields=Object.entries(content).filter(([k,v])=>v!==null&&v!==""&&k!=="tipo"&&(k!=="impressao"||showPrint));
  if(!fields.length&&content.impressao)fields=[["impressao",content.impressao]];
  const emf=[...JSON.stringify(content).matchAll(/data:image\/emf;base64,([A-Za-z0-9+/=]+)/g)];
  return <div className="space-y-4">
    <p className="text-xs text-muted-foreground">Registro original #{event.origem_id}{event.agendamento_origem_id?` · Atendimento de origem #${event.agendamento_origem_id}`:""}. Histórico preservado; não altera o financeiro atual.</p>
    {fields.map(([key,value])=><section key={key} className="rounded-lg border p-4"><h4 className="mb-2 text-sm font-semibold">{names[key]||key.replace(/_/g," ")}</h4><SafeValue value={value}/></section>)}
    {!!content.impressao&&<Button variant="outline" size="sm" onClick={()=>setShowPrint(v=>!v)}>{showPrint?"Ocultar versão de impressão":"Ver versão de impressão original"}</Button>}
    {emf.map((m,i)=><a key={i} className="block text-sm text-primary underline" href={m[0]} download={`imagem-original-${i+1}.emf`}>Baixar imagem original EMF (sem prévia no navegador)</a>)}
  </div>;
}
export function LegacyPatientHistory({ patientId,groupId,consultaId,clinicaId,expectedMedicoId }: { patientId?: string; groupId?: string; consultaId?: string; clinicaId?: string; expectedMedicoId?: string }) {
  const [page,setPage]=useState(0),[selected,setSelected]=useState<LegacyEvent|null>(null);
  const [recordType,setRecordType]=useState("clinical");
  const scope: Record<string,string>=patientId?{patientId}:{groupId:groupId!};
  if(consultaId)scope.consultaId=consultaId;
  if(clinicaId){scope.clinicaId=clinicaId;scope.access="clinic-patient";scope.expectedMedicoId=expectedMedicoId||"";}
  scope.recordType=recordType;
  const {data,isLoading,error}=useQuery({queryKey:["legacy-events",scope,page],queryFn:()=>legacyRequest<{events:LegacyEvent[];count:number;profiles?:{sourceId:string;data:Record<string,unknown>}[]}>({action:"events",...scope,page})});
  if(isLoading)return <p className="py-6 text-sm">Carregando histórico importado…</p>;
  if(error)return <p role="alert" className="py-4 text-sm text-destructive">{(error as Error).message}</p>;
  return <div className="space-y-3">
    <label className="flex flex-wrap items-center gap-2 text-sm font-medium">Mostrar no histórico
      <select aria-label="Tipo de registro importado" className="rounded-md border bg-background p-2" value={recordType} onChange={event=>{setRecordType(event.target.value);setPage(0);setSelected(null);}}>
        <option value="clinical">Prontuários e documentos clínicos</option>
        <option value="all">Todos os registros, incluindo atendimentos</option>
      </select>
    </label>
    <p className="text-xs text-muted-foreground">Datas e situações mantidas como registradas no sistema anterior. Os valores históricos não entram no caixa ou nos repasses atuais.</p>
    {data?.profiles?.map(p=><details key={p.sourceId} className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-medium">Dados cadastrais de origem #{p.sourceId}</summary><dl className="mt-3 grid gap-3 sm:grid-cols-2">{Object.entries(p.data).map(([k,v])=><div key={k} className="min-w-0"><dt className="text-xs font-medium text-muted-foreground">{names[k]||k.replace(/_/g," ")}</dt><dd className="break-words"><SafeValue value={v}/></dd></div>)}</dl></details>)}
    {!data?.events.length?<p className="py-6 text-center text-sm text-muted-foreground">{recordType==="clinical"?"Nenhum prontuário clínico vinculado a este cadastro. Se houver apenas agendamentos, eles aparecem em Todos os registros; cadastros em conferência precisam de identificação antes da liberação.":"Nenhum registro importado vinculado a este cadastro."}</p>:data.events.map(e=><div key={`${e.lote_id}:${e.tabela}:${e.origem_id}`} className="flex items-start justify-between gap-3 rounded-lg border p-3">
      <div className="min-w-0"><p className="font-medium text-sm">{legacyTitles[e.tabela]||e.tabela}</p><p className="text-xs text-muted-foreground">{legacyDate(e.criado_em_origem)}</p>{e.autor&&<p className="mt-1 text-xs">{e.autor}</p>}{e.status&&<Badge className="mt-1" variant="outline">{e.status}</Badge>}</div>
      <Button variant="outline" size="sm" onClick={()=>setSelected(e)}>Ver registro</Button>
    </div>)}
    {!!data?.count&&<div className="flex flex-wrap items-center justify-between gap-2"><Button variant="outline" size="sm" disabled={!page} onClick={()=>setPage(p=>p-1)}>Página anterior</Button><span className="text-xs">Exibindo {page*25+1} a {Math.min((page+1)*25,data.count)} de {data.count} registros · Página {page+1} de {Math.ceil(data.count/25)}</span><Button variant="outline" size="sm" disabled={(page+1)*25>=data.count} onClick={()=>setPage(p=>p+1)}>Próxima página</Button></div>}
    <Dialog open={!!selected} onOpenChange={v=>{if(!v)setSelected(null);}}><DialogContent className="max-w-4xl max-h-[88vh] overflow-y-auto"><DialogHeader><DialogTitle>{selected?legacyTitles[selected.tabela]||"Registro importado":"Registro importado"}</DialogTitle><DialogDescription>{selected?legacyDate(selected.criado_em_origem):""} · Sistema anterior</DialogDescription></DialogHeader>{selected&&<Details event={selected} scope={scope}/>}</DialogContent></Dialog>
  </div>;
}
