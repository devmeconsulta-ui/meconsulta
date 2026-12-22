import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0";
import { identityFor } from "../prontuario-fotos/index.ts";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-photo-session","Access-Control-Allow-Methods":"POST, OPTIONS"};
const headers={...cors,"Content-Type":"application/json","Cache-Control":"no-store"};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function check(error: unknown){if(error)throw new Error("Database operation failed");}
async function allPages(build: (from:number,to:number)=>any){
 const rows:any[]=[];
 for(let from=0;;from+=500){const {data,error}=await build(from,from+499);check(error);rows.push(...data||[]);if((data||[]).length<500)break;}
 return rows;
}
function normalize(s:unknown){return String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();}
export function matchesPatient(p:any,search:string){const term=normalize(search),digits=term.replace(/\D/g,"");if(digits.length>=3&&!/[a-z]/.test(term))return[p.cpf,p.telefone].some(v=>String(v||"").replace(/\D/g,"").includes(digits));return term.split(/\s+/).every(part=>normalize(p.nome).includes(part));}
export function matchesPatientIdentity(a:any,b:any){
 const digits=(v:any)=>String(v||"").replace(/\D/g,"");
 const phone=(v:any)=>{const d=digits(v);return d.length>11&&d.startsWith("55")?d.slice(2):d;};
 if(!normalize(a.nome)||normalize(a.nome)!==normalize(b.nome))return false;
 const ca=digits(a.cpf),cb=digits(b.cpf);
 if(ca&&cb&&ca!==cb)return false;
 if(a.data_nascimento&&b.data_nascimento&&a.data_nascimento.slice(0,10)!==b.data_nascimento.slice(0,10))return false;
 return ca.length===11&&!/^(\d)\1+$/.test(ca)&&ca===cb || phone(a.telefone).length>=10&&phone(a.telefone)===phone(b.telefone);
}
export function createMedicalVisitHandler(db:any,identify=identityFor){return async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response(null,{headers:cors});
 if(req.method!=="POST")return new Response("{}",{status:405,headers});
 const respond=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
 try{
  const identity=await identify(db,req.headers.get("x-photo-session")||"");
  if(!identity.medicoId&&!identity.clinicaId)return respond({},403);
  const raw=await req.text();if(raw.length>5000)return respond({},413);const body=JSON.parse(raw);
  if(body.expectedMedicoId && body.expectedMedicoId!==identity.medicoId)return respond({error:"Seu perfil mudou em outra aba. Atualize a página e acesse a Área médica para iniciar o atendimento."},409);
  let clinics:any[]=[];
  if(identity.medicoId){
   const {data:links,error:le}=await db.from("clinicas_medicos").select("clinica_id,clinica:clinicas(nome_fantasia)").eq("medico_id",identity.medicoId).eq("ativo",true);check(le);
   clinics=(links||[]).map((l:any)=>({id:l.clinica_id,nome:l.clinica?.nome_fantasia||"Clínica"}));
  }else{
   if(identity.source==="usuarios_clinica"){
    const {data:staff,error}=await db.from("usuarios_clinica").select("permissoes").eq("id",identity.userId).single();check(error);
    if(!Array.isArray(staff?.permissoes)||!staff.permissoes.some((p:string)=>["pacientes","consultas","agenda","prontuario"].includes(p)))return respond({},403);
   }
   clinics=[{id:identity.clinicaId,nome:"Clínica"}];
  }
  if(body.action==="clinics")return respond({clinics,canStartVisit:!!identity.medicoId&&identity.source==="usuarios"});
  if(!uuid.test(String(body.clinicaId||""))||!clinics.some((c:any)=>c.id===body.clinicaId))return respond({error:"Clínica não autorizada."},403);
  const clinic=body.clinicaId;
  async function belongs(patientId:string){
   const {data:visit,error:ve}=await db.from("consultas").select("id").eq("clinica_id",clinic).eq("paciente_id",patientId).limit(1);check(ve);if(visit?.length)return true;
   const {data:batches,error:be}=await db.from("importacao_legado_lotes").select("id").eq("clinica_id",clinic).eq("status","publicado");check(be);
   if(!batches?.length)return false;
   const {data:legacy,error:pe}=await db.from("importacao_legado_pacientes").select("paciente_id").in("lote_id",batches.map((b:any)=>b.id)).eq("paciente_id",patientId).neq("identidade_status","revisar").limit(1);check(pe);return !!legacy?.length;
  }
  if(body.action==="search"||body.action==="match"){
   const page=Number(body.page||0);if(!Number.isInteger(page)||page<0||page>100000)return respond({},400);
   const visits=await allPages((from,to)=>db.from("consultas").select("id,paciente_id").eq("clinica_id",clinic).not("paciente_id","is",null).order("id").range(from,to));
   const {data:batches,error:be}=await db.from("importacao_legado_lotes").select("id").eq("clinica_id",clinic).eq("status","publicado");check(be);
   const legacy=batches?.length?await allPages((from,to)=>db.from("importacao_legado_pacientes").select("lote_id,origem_id,paciente_id").in("lote_id",batches.map((b:any)=>b.id)).not("paciente_id","is",null).neq("identidade_status","revisar").order("lote_id").order("origem_id").range(from,to)):[];
   const ids=[...new Set([...visits,...legacy].map(p=>p.paciente_id).filter(Boolean))];
   const patients:any[]=[];
   for(let i=0;i<ids.length;i+=1000){const chunks=[];for(let j=i;j<Math.min(i+1000,ids.length);j+=200)chunks.push(ids.slice(j,j+200));const results=await Promise.all(chunks.map(chunk=>db.from("pacientes").select("id,nome,cpf,telefone,data_nascimento,endereco,bairro,cidade,estado,usuario_id,created_at").in("id",chunk)));for(const {data,error} of results){check(error);patients.push(...data||[]);}}
   if(body.action==="match"){
    const identity=body.patientIdentity;if(!identity||typeof identity.nome!=="string"||identity.nome.length>200)return respond({},400);
    const matches=patients.filter(p=>matchesPatientIdentity(p,identity)).sort((a,b)=>Number(!!b.usuario_id)-Number(!!a.usuario_id)||(a.created_at||"").localeCompare(b.created_at||"")||a.id.localeCompare(b.id));
    if(matches.length)return respond({patient:matches[0]});
    const cpf=String(identity.cpf||"").replace(/\D/g,"");
    const conflicting=patients.some(p=>cpf.length===11&&!/^(\d)\1+$/.test(cpf)&&String(p.cpf||"").replace(/\D/g,"")===cpf || normalize(p.nome)===normalize(identity.nome)&&String(p.telefone||"").replace(/\D/g,"").length>=10&&String(p.telefone||"").replace(/\D/g,"")===String(identity.telefone||"").replace(/\D/g,""));
    if(conflicting)return respond({error:"Há um cadastro com identificação divergente. Confira o paciente existente antes de agendar."},409);
    return respond({patient:null});
   }
   const matches=patients.filter(p=>matchesPatient(p,String(body.search||"").slice(0,100))).sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR")||a.id.localeCompare(b.id));
   return respond({patients:matches.slice(page*25,page*25+25),count:matches.length});
  }
  if(body.action==="record"){
   if(!identity.medicoId||identity.source!=="usuarios")return respond({},403);
   if(!uuid.test(String(body.patientId||"")))return respond({},400);
   if(!await belongs(body.patientId))return respond({},403);
   const {data:patient,error:pe}=await db.from("pacientes").select("id,nome,data_nascimento,cidade,estado,bairro").eq("id",body.patientId).single();check(pe);
   // Keep the same author restrictions as the medical consultation editor.
   const anamneses=await allPages((from,to)=>db.from("anamneses").select("id,created_at,queixa_principal,historia_doenca_atual,antecedentes_pessoais,antecedentes_familiares,exame_fisico,hipotese_diagnostica,conduta,observacoes").eq("paciente_id",body.patientId).eq("medico_id",identity.medicoId).order("created_at",{ascending:false}).order("id").range(from,to));
   const free=await allPages((from,to)=>db.from("prontuario_livre").select("id,created_at,conteudo").eq("paciente_id",body.patientId).eq("medico_id",identity.medicoId).order("created_at",{ascending:false}).order("id").range(from,to));
   return respond({patient,anamneses,free});
  }
  if(body.action!=="create")return respond({},400);
  if(!identity.medicoId||identity.source!=="usuarios")return respond({error:"Acesse a Área médica com seu perfil de médico para iniciar o atendimento."},403);
  if(!uuid.test(String(body.patientId||""))||!uuid.test(String(body.requestId||""))||typeof body.value!=="number"||!Number.isFinite(body.value)||body.value<0||body.value>1000000)return respond({error:"Confira o paciente e o valor informado."},400);
  if(!await belongs(body.patientId))return respond({error:"Paciente não pertence ao cadastro liberado desta clínica."},403);
  const {data:prior,error:priorError}=await db.from("consultas").select("id,medico_id,paciente_id,clinica_id").eq("id",body.requestId).maybeSingle();check(priorError);
  if(prior){if(prior.medico_id!==identity.medicoId||prior.paciente_id!==body.patientId||prior.clinica_id!==clinic)return respond({},409);return respond({consultaId:prior.id});}
  const {data:active,error:ae}=await db.from("consultas").select("id").eq("medico_id",identity.medicoId).eq("paciente_id",body.patientId).eq("clinica_id",clinic).is("dependente_id",null).eq("status_consulta","atendendo").gte("data_hora",new Date(Date.now()-12*60*60*1000).toISOString()).order("data_hora",{ascending:false}).limit(1);check(ae);
  if(active?.length)return respond({consultaId:active[0].id});
  const {data:patient,error:pe}=await db.from("pacientes").select("nome").eq("id",body.patientId).single();check(pe);
  const {data:doctor,error:de}=await db.from("medicos").select("percentual_repasse").eq("id",identity.medicoId).single();check(de);
  const percentage=Number(doctor?.percentual_repasse ?? 70);
  if(!Number.isFinite(percentage)||percentage<0||percentage>100)return respond({error:"Confira a configuração de repasse do médico antes de iniciar."},400);
  const value=Math.round(body.value*100)/100,doctorValue=Math.round(value*percentage)/100;
  const {error:ie}=await db.from("consultas").insert({id:body.requestId,medico_id:identity.medicoId,paciente_id:body.patientId,clinica_id:clinic,data_hora:new Date().toISOString(),nome_paciente_consulta:patient.nome,origem:"interna",tipo_servico:"consulta",tipo_atendimento:"particular",status_consulta:"atendendo",status_pagamento:"pendente",valor_consulta:value,valor_medico:doctorValue,valor_plataforma:Math.round((value-doctorValue)*100)/100,observacoes_paciente:"Atendimento avulso iniciado pelo médico."});check(ie);
  return respond({consultaId:body.requestId});
 }catch(error){return respond({error:(error as any)?.status===401?"Entre novamente para acessar os pacientes.":"Não foi possível concluir. Tente novamente."},(error as any)?.status===401?401:500);}
};}
if(import.meta.main){const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});Deno.serve(createMedicalVisitHandler(db));}
