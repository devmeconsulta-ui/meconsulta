import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0";
import { identityFor } from "../prontuario-fotos/index.ts";
const cors = { "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-photo-session", "Access-Control-Allow-Methods":"POST, OPTIONS" };
const headers = { ...cors, "Content-Type":"application/json", "Cache-Control":"no-store" };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clinical = ["prontuarios_paciente","receituarios_paciente","atestados_paciente","laudos_paciente","exames_paciente","encaminhamentos_paciente","relatorios_paciente"];
const financial = ["contas_receber","contas_pagar"];
function check(error: unknown) { if(error) throw new Error("Consulta indisponível"); }
async function sourcePeople(db:any,loteIds:string[]) {
 const {data,error}=await db.from("importacao_legado_registros").select("lote_id,tabela,origem_id,dados").in("lote_id",loteIds).in("tabela",["instituicao_usuarios","instituicoes_agenda","instituicoes_prestadores","prestadores"]);check(error);
 const maps=new Map<string,Map<string,any>>();
 for(const r of data||[]){if(!maps.has(r.tabela))maps.set(r.tabela,new Map());maps.get(r.tabela)!.set(r.lote_id+":"+r.origem_id,r.dados);}
 return maps;
}
function appointmentDoctor(data:any,maps:Map<string,Map<string,any>>,loteId:string) {
 const agenda=maps.get("instituicoes_agenda")?.get(loteId+":"+data.instituicoes_agenda_id);
 const link=maps.get("instituicoes_prestadores")?.get(loteId+":"+agenda?.instituicoes_prestadores_id);
 return maps.get("prestadores")?.get(loteId+":"+link?.prestadores_id)?.nome||link?.nome||null;
}
export function createLegacyHandler(db: any, identify = identityFor) {
 return async (req: Request) => {
  if(req.method === "OPTIONS") return new Response(null,{headers:cors});
  if(req.method !== "POST") return new Response("{}",{status:405,headers});
  try {
   const identity = await identify(db,req.headers.get("x-photo-session") || "");
   const raw = await req.text();if(raw.length>10000) return new Response("{}",{status:413,headers});
   const body = JSON.parse(raw);
   let clinicaId = identity.clinicaId;
   if(identity.medicoId) {
    if(body.access==="clinic-patient"){
     if(!["events","detail"].includes(body.action)||!uuid.test(String(body.clinicaId||""))||!uuid.test(String(body.patientId||""))||body.expectedMedicoId!==identity.medicoId)return new Response("{}",{status:403,headers});
     const {data:link,error:linkError}=await db.from("clinicas_medicos").select("id").eq("clinica_id",body.clinicaId).eq("medico_id",identity.medicoId).eq("ativo",true).maybeSingle();check(linkError);
     if(!link)return new Response("{}",{status:403,headers});
     const {data:visits,error:visitError}=await db.from("consultas").select("id").eq("clinica_id",body.clinicaId).eq("paciente_id",body.patientId).limit(1);check(visitError);
     if(!visits?.length){
      const {data:batches,error:batchError}=await db.from("importacao_legado_lotes").select("id").eq("clinica_id",body.clinicaId).eq("status","publicado");check(batchError);
      if(!batches?.length)return new Response("{}",{status:403,headers});
      const {data:patients,error:patientError}=await db.from("importacao_legado_pacientes").select("paciente_id").in("lote_id",batches.map((b:any)=>b.id)).eq("paciente_id",body.patientId).neq("identidade_status","revisar").limit(1);check(patientError);
      if(!patients?.length)return new Response("{}",{status:403,headers});
     }
     clinicaId=body.clinicaId;
    }else{
    // A physician can read only the patient and clinic of their own consultation.
    if(!["events","detail"].includes(body.action)||!uuid.test(String(body.consultaId||""))||!uuid.test(String(body.patientId||""))) return new Response("{}",{status:403,headers});
    const {data:consulta,error:ce}=await db.from("consultas").select("paciente_id,dependente_id,clinica_id,local:locais_atendimento(clinica_id)").eq("id",body.consultaId).eq("medico_id",identity.medicoId).eq("paciente_id",body.patientId).maybeSingle();check(ce);
    if(!consulta||consulta.dependente_id||consulta.paciente_id!==body.patientId) return new Response("{}",{status:403,headers});
    clinicaId=consulta.clinica_id||consulta.local?.clinica_id;
    if(!clinicaId) return new Response("{}",{status:403,headers});
    const {data:vinculo,error:ve}=await db.from("clinicas_medicos").select("id").eq("clinica_id",clinicaId).eq("medico_id",identity.medicoId).eq("ativo",true).maybeSingle();check(ve);
    if(!vinculo) return new Response("{}",{status:403,headers});
    }
   }
   if(!clinicaId) return new Response("{}",{status:403,headers});
   let canFinance = identity.source === "usuarios" && !identity.medicoId;
   if(identity.source === "usuarios_clinica") {
    const {data:user,error} = await db.from("usuarios_clinica").select("permissoes").eq("id",identity.userId).single();check(error);
    const permissions = Array.isArray(user?.permissoes) ? user.permissoes : [];
    if(!permissions.some((p:string)=>["pacientes","consultas","prontuario"].includes(p))) return new Response("{}",{status:403,headers});
    canFinance = permissions.includes("financeiro");
   }
   const page = Number(body.page ?? 0);if(!Number.isInteger(page)||page<0||page>100000) return new Response("{}",{status:400,headers});
   const {data:lotes,error:le} = await db.from("importacao_legado_lotes").select("id,origem,publicado_em,manifesto").eq("clinica_id",clinicaId).eq("status","publicado");check(le);
   const loteIds=(lotes || []).map((l:any)=>l.id);
   if(!loteIds.length) return new Response(JSON.stringify({patients:[],events:[],count:0}),{headers});
   const kinds=body.recordType==="clinical"?[...clinical]:[...clinical,"agendamentos","agendamentos_procedimentos","pessoas_carteiras_planos_convenio",...(canFinance?financial:[])];
   if(body.action === "patients") {
    let q=db.from("importacao_legado_pacientes").select("lote_id,origem_id,grupo_id,paciente_id,nome,cpf,telefone,nascimento,identidade_status,atendimentos,documentos,motivo_ativacao_pendente",{count:"exact"}).in("lote_id",loteIds);
    const term=String(body.search || "").trim().slice(0,100).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[%_\\]/g,"");
    if(term) q=/^\d{3,}$/.test(term)?q.ilike("cpf",`%${term}%`):q.ilike("nome_busca",`%${term}%`);
    if(body.reviewOnly===true) q=q.eq("identidade_status","revisar");
    const {data,count,error}=await q.order("nome").order("origem_id").range(page*30,page*30+29);check(error);
    return new Response(JSON.stringify({patients:data||[],count:count||0}),{headers});
   }
   let pq=db.from("importacao_legado_pacientes").select("lote_id,origem_id,grupo_id,paciente_id,nome,cpf,telefone,nascimento,identidade_status").in("lote_id",loteIds);
   if(uuid.test(String(body.patientId||""))) pq=pq.eq("paciente_id",body.patientId);
   else if(uuid.test(String(body.groupId||""))) pq=pq.eq("grupo_id",body.groupId);
   else return new Response("{}",{status:400,headers});
   if(identity.medicoId&&body.access==="clinic-patient")pq=pq.neq("identidade_status","revisar");
   const {data:people,error:pe}=await pq;check(pe);
   if(!people?.length) return new Response(JSON.stringify({events:[],count:0}),{headers});
   const groups=[...new Set(people.map((p:any)=>p.grupo_id))];
   let eq=db.from("importacao_legado_registros").select("lote_id,tabela,origem_id,criado_em_origem,autor_origem_id,agendamento_origem_id,dados",{count:"exact"}).in("lote_id",loteIds).in("grupo_id",groups).in("tabela",kinds);
   if(body.action === "detail") {
    if(!kinds.includes(body.table)||typeof body.sourceId!=="string"||body.sourceId.length>100||!loteIds.includes(body.loteId)) return new Response("{}",{status:400,headers});
    eq=eq.eq("lote_id",body.loteId);
    const {data:event,error}=await eq.eq("tabela",body.table).eq("origem_id",body.sourceId).maybeSingle();check(error);
    if(!event) return new Response("{}",{status:404,headers});
    const texts=JSON.stringify(event.dados);const hashes=[...new Set([...texts.matchAll(/mecmedia:([a-f0-9]{64})/g)].map(m=>m[1]))];
    let content=texts;
    if(hashes.length){const {data:images,error:ie}=await db.from("importacao_legado_midias").select("sha256,mime,conteudo_base64").eq("lote_id",event.lote_id).in("sha256",hashes);check(ie);
     for(const image of images||[]) content=content.split("mecmedia:"+image.sha256).join("data:"+image.mime+";base64,"+image.conteudo_base64);
    }
    const safeFinancial=["id","descricao","status","data_pago","data_vencimento","data_hora_baixa","valor_parcela","valor_pago","num_parcela","forma_pagamento","agendamento_id"];
    const payload=JSON.parse(content);
    let visible=financial.includes(event.tabela)?Object.fromEntries(safeFinancial.map(k=>[k,payload[k]??null])):payload;
    if(event.tabela==="agendamentos"){
     const maps=await sourcePeople(db,loteIds);
     visible=Object.fromEntries(["id","data","status","valor_total","desconto","forma_pagamento","obs","confirmacao_agendamento","motivo_cancelamento"].map(k=>[k,payload[k]??null]));
     visible.profissional_origem=appointmentDoctor(payload,maps,event.lote_id)||"Profissional não identificado na agenda de origem";
    }
    if(event.tabela==="agendamentos_procedimentos") {
     visible=Object.fromEntries(["id","qtd_procedimento","valor_atual","desconto","data_realizado","hora_realizado"].map(k=>[k,payload[k]??null]));
     if(canFinance){visible.tipo_repasse_origem=payload.tipo;visible.valor_repasse_origem=payload.valor_repasse;}
     let table="procedimentos_instituicoes_convenios",id=payload.procedimentos_instituicoes_convenios_id;
     for(const next of ["procedimentos_instituicoes_id","procedimentos_id","descricao"]){
      if(!id)break;
      const {data:ref,error:re}=await db.from("importacao_legado_registros").select("dados").eq("lote_id",event.lote_id).eq("tabela",table).eq("origem_id",id).maybeSingle();check(re);
      if(next==="descricao")visible.procedimento=ref?.dados?.descricao||null;
      else{id=ref?.dados?.[next];table=next==="procedimentos_instituicoes_id"?"procedimentos_instituicoes":"procedimentos";}
     }
    }
    return new Response(JSON.stringify({event:{...event,dados:visible},people,timezone:"original"}),{headers});
   }
   if(body.action!=="events") return new Response("{}",{status:400,headers});
   const {data:events,count,error}=await eq.order("criado_em_origem",{ascending:false,nullsFirst:false}).order("tabela").order("origem_id").range(page*25,page*25+24);check(error);
   const maps=await sourcePeople(db,loteIds);
   const {data:profiles,error:profileError}=await db.from("importacao_legado_registros").select("origem_id,dados").in("lote_id",loteIds).in("grupo_id",groups).eq("tabela","pessoas").in("origem_id",people.map((p:any)=>p.origem_id));check(profileError);
   const profileFields=["nome","cpf","nascimento","telefone1","telefone2","email","sexo","rua","numero","complemento","bairro","cidade","estado","cep","nome_mae","nome_pai","cns","obs","obs_consultorio","created_at","deleted_at"];
   return new Response(JSON.stringify({events:(events||[]).map((e:any)=>({lote_id:e.lote_id,tabela:e.tabela,origem_id:e.origem_id,criado_em_origem:e.criado_em_origem,autor:e.tabela==="agendamentos"?appointmentDoctor(e.dados,maps,e.lote_id):maps.get("instituicao_usuarios")?.get(e.lote_id+":"+e.autor_origem_id)?.nome|| (e.autor_origem_id?"Autor de origem #"+e.autor_origem_id:null),agendamento_origem_id:e.agendamento_origem_id,status:e.dados.status||null})),people,profiles:(profiles||[]).map((p:any)=>({sourceId:p.origem_id,data:Object.fromEntries(profileFields.filter(k=>p.dados[k]).map(k=>[k,p.dados[k]]))})),count:count||0,canFinance}),{headers});
  } catch(error) {
   const status=typeof (error as any)?.status==="number"?(error as any).status:500;
   return new Response(JSON.stringify({error:status===401?"Entre novamente para consultar o histórico importado.":"Não foi possível consultar o histórico importado."}),{status,headers});
  }
 };
}
if(import.meta.main){const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});Deno.serve(createLegacyHandler(db));}
