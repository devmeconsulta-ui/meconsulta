import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { legacyRequest, legacyDate, type LegacyPerson } from "@/lib/legacyHistory";
import { LegacyPatientHistory } from "@/components/clinica/LegacyPatientHistory";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { maskCPF, maskPhone } from "@/lib/maskUtils";

export default function ClinicaHistoricoImportado(){
 const [search,setSearch]=useState(""),[term,setTerm]=useState(""),[page,setPage]=useState(0),[reviewOnly,setReviewOnly]=useState(false),[selected,setSelected]=useState<LegacyPerson|null>(null);
 useEffect(()=>{const timer=setTimeout(()=>{setTerm(search);setPage(0);},300);return()=>clearTimeout(timer);},[search]);
 const {data,isLoading,error,refetch}=useQuery({queryKey:["legacy-patients",term,page,reviewOnly],queryFn:()=>legacyRequest<{patients:LegacyPerson[];count:number}>({action:"patients",search:term,page,reviewOnly})});
 return <div className="space-y-5">
  <div><h1 className="text-2xl font-bold">Histórico importado</h1><p className="text-sm text-muted-foreground">Cadastros e registros do sistema anterior, com os vínculos e conteúdos de origem preservados.</p></div>
  <div className="rounded-lg border bg-muted/30 p-4 text-sm">Os registros históricos não geram cobranças, movimentações de caixa ou repasses atuais. Cadastros marcados para conferência permanecem separados para evitar unir pessoas diferentes.</div>
  <div className="flex flex-wrap items-center justify-between gap-3"><Input className="sm:max-w-sm" aria-label="Buscar paciente importado" placeholder="Buscar por nome ou CPF (somente números)..." value={search} onChange={e=>setSearch(e.target.value)}/><label className="flex items-center gap-2 text-sm"><Checkbox checked={reviewOnly} onCheckedChange={v=>{setReviewOnly(v===true);setPage(0);}}/>Somente cadastros para conferir</label></div>
  {isLoading?<p className="py-8">Carregando cadastros…</p>:error?<div role="alert" className="space-y-2"><p className="text-sm text-destructive">{(error as Error).message}</p><Button variant="outline" onClick={()=>refetch()}>Tentar novamente</Button></div>:<>
   <p className="text-xs text-muted-foreground">{data?.count||0} cadastros de origem encontrados. Mais de um registro pode estar vinculado ao mesmo paciente.</p>
   <div className="overflow-x-auto rounded-xl border"><Table><TableHeader><TableRow><TableHead>Paciente</TableHead><TableHead>Contato</TableHead><TableHead>Identidade</TableHead><TableHead>Histórico</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow></TableHeader><TableBody>
    {data?.patients.map(p=><TableRow key={`${p.lote_id}:${p.origem_id}`}><TableCell><p className="font-medium">{p.nome || "Cadastro sem nome na origem"}</p><p className="text-xs text-muted-foreground">{p.cpf?maskCPF(p.cpf):"CPF não informado"} · {p.nascimento?legacyDate(p.nascimento):"Nascimento não informado"}</p></TableCell><TableCell className="whitespace-nowrap">{p.telefone?maskPhone(p.telefone):"Não informado"}</TableCell><TableCell><Badge variant={p.identidade_status==="revisar"?"secondary":"outline"}>{p.identidade_status==="revisar"?"Conferir identidade":p.paciente_id?"Disponível no cadastro normal":p.motivo_ativacao_pendente?"Identificação pendente":"Cadastro de origem"}</Badge></TableCell><TableCell className="text-xs">{p.atendimentos} atendimentos<br/>{p.documentos} documentos</TableCell><TableCell><Button variant="outline" size="sm" onClick={()=>setSelected(p)}>Ver histórico</Button></TableCell></TableRow>)}
    {!data?.patients.length&&<TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Nenhum cadastro encontrado.</TableCell></TableRow>}
   </TableBody></Table></div>
   {!!data?.count&&<div className="flex items-center justify-between gap-2"><Button variant="outline" disabled={!page} onClick={()=>setPage(p=>p-1)}>Anterior</Button><span className="text-sm">Página {page+1} de {Math.ceil(data.count/30)}</span><Button variant="outline" disabled={(page+1)*30>=data.count} onClick={()=>setPage(p=>p+1)}>Próxima</Button></div>}
  </>}
  <Dialog open={!!selected} onOpenChange={v=>{if(!v)setSelected(null);}}><DialogContent className="max-w-4xl max-h-[88vh] overflow-y-auto"><DialogHeader><DialogTitle>{selected?.nome}</DialogTitle><DialogDescription>{selected?.identidade_status==="revisar"?"Identidade aguardando conferência. Os registros deste cadastro foram preservados separadamente.":"Histórico preservado do sistema anterior."}</DialogDescription></DialogHeader>{selected&&<LegacyPatientHistory key={selected.grupo_id} groupId={selected.grupo_id}/>}</DialogContent></Dialog>
 </div>;
}
