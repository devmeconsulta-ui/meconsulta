import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
async function load(path,strip=false){let source=await fs.readFile(new URL('../'+path,import.meta.url),'utf8');if(strip)source=source.replace(/^import .*from .*;\r?\n/gm,'');const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});return import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));}
const {groupMedicalVisits,matchesPatient,serviceLabel}=await load('src/lib/medicalVisits.ts');
const {createMedicalVisitHandler,matchesPatientIdentity}=await load('supabase/functions/medico-atendimento/index.ts',true);
const clinic='12345678-1234-4234-8234-123456789abc',patient='22345678-1234-4234-8234-123456789abc',doctor='32345678-1234-4234-8234-123456789abc',requestId='42345678-1234-4234-8234-123456789abc';
const exam={id:'1',paciente_id:patient,medico_id:doctor,clinica_id:clinic,local_id:'local',agenda_slot_id:'slot',data_hora:'2026-12-15T12:00:00Z',tipo_servico:'exame',status_consulta:'aguardando',origem:'interna'};
test('multiple exams share a display group without modifying financial or clinical records',()=>{const input=[{...exam,valor_consulta:100},{...exam,id:'2',valor_consulta:200}];const before=structuredClone(input);const groups=groupMedicalVisits(input);assert.equal(groups.length,1);assert.deepEqual(groups[0].items,input);assert.deepEqual(input,before);});
test('different patients, dependents, doctors, times, status, clinic and slots remain separate',()=>{for(const change of [{paciente_id:'other'},{dependente:{id:'dependent'}},{medico_id:'other'},{clinica_id:'other'},{data_hora:'2026-12-15T13:00:00Z'},{status_consulta:'cancelada'},{agenda_slot_id:'other'},{local_id:'other'}])assert.equal(groupMedicalVisits([exam,{...exam,id:'2',...change}]).length,2);assert.equal(groupMedicalVisits([{...exam,paciente_id:null},{...exam,id:'2',paciente_id:null}]).length,2);});
test('consultations and returns are never grouped by patient name',()=>{assert.equal(groupMedicalVisits([{...exam,tipo_servico:'consulta'},{...exam,id:'2',tipo_servico:'consulta'}]).length,2);assert.equal(groupMedicalVisits([exam,{...exam,id:'2',tipo_servico:'retorno'}]).length,2);});
test('search ignores accents, spacing and order of name fragments, and formats of CPF or phone',()=>{const p={nome:'José Ádemar da Silva',cpf:'123.456.789-00',telefone:'(38) 99999-1234'};for(const term of ['JOSE','silva ademar','  ádemar   josé ','12345678900','38999991234'])assert.equal(matchesPatient(p,term),true);assert.equal(matchesPatient(p,'outra pessoa'),false);});
test('medical badges distinguish exams, consultations, returns and procedures',()=>{assert.equal(serviceLabel({tipo_servico:'consulta'}),'Consulta');assert.equal(serviceLabel({tipo_servico:'retorno'}),'Retorno');assert.equal(serviceLabel({tipo_servico:'procedimento'}),'Procedimento');assert.equal(serviceLabel({exame_tipo_id:'1',exame:{nome:'ECG'}}),'Exame: ECG');});
function db(resolve){const calls=[];return{calls,from(table){const ops=[];const q={};for(const method of ['select','eq','neq','in','not','order','range','limit','is','gte','insert'])q[method]=(...args)=>{ops.push([method,...args]);calls.push({table,method,args});return q;};q.then=(yes,no)=>Promise.resolve(resolve(table,ops)).then(yes,no);q.single=()=>Promise.resolve(resolve(table,ops));q.maybeSingle=q.single;return q;}};}
const identity=async()=>({medicoId:doctor,source:'usuarios'});
const req=body=>new Request('https://test.invalid',{method:'POST',body:JSON.stringify(body)});
function standard(table,ops){if(table==='clinicas_medicos')return{data:[{clinica_id:clinic,clinica:{nome_fantasia:'Clínica exemplo'}}]};if(table==='consultas'){if(ops.some(o=>o[0]==='insert'))return{error:null};if(ops.some(o=>o[0]==='eq'&&o[1]==='id'))return{data:null};if(ops.some(o=>o[0]==='eq'&&o[1]==='status_consulta'))return{data:[]};return{data:[{id:'visit',paciente_id:patient}]};}if(table==='pacientes')return{data:ops.some(o=>o[0]==='in')?[{id:patient,nome:'José Ádemar',cpf:null}]:{nome:'José Ádemar'}};if(table==='medicos')return{data:{percentual_repasse:70}};return{data:[]};}
test('invalid session and unrelated clinic cannot read or create appointments',async()=>{const database=db(standard);const fail=async()=>{throw{status:401};};assert.equal((await createMedicalVisitHandler(database,fail)(req({action:'search',clinicaId:clinic}))).status,401);assert.equal(database.calls.length,0);assert.equal((await createMedicalVisitHandler(database,identity)(req({action:'search',clinicaId:patient}))).status,403);assert.ok(!database.calls.some(c=>c.table==='pacientes'));});
test('search is clinic scoped, excludes identity reviews and supports pagination past 1000 source rows',async()=>{const database=db((table,ops)=>{if(table==='importacao_legado_lotes')return{data:[{id:'batch'}]};if(table==='importacao_legado_pacientes'){const start=ops.find(o=>o[0]==='range')[1];return{data:Array.from({length:start<1000?500:1},(_,i)=>({paciente_id:patient,origem_id:String(start+i)}))};}return standard(table,ops);});const response=await createMedicalVisitHandler(database,identity)(req({action:'search',clinicaId:clinic,search:'ademar'}));assert.equal(response.status,200);assert.equal((await response.json()).count,1);assert.ok(database.calls.some(c=>c.table==='consultas'&&c.method==='eq'&&c.args[0]==='clinica_id'&&c.args[1]===clinic));assert.ok(database.calls.some(c=>c.method==='range'&&c.args[0]===1000));assert.ok(database.calls.some(c=>c.method==='neq'&&c.args[0]==='identidade_status'&&c.args[1]==='revisar'));assert.ok(!database.calls.some(c=>c.method==='insert'));});
test('avulso creates only one pending consultation owned by the authenticated doctor',async()=>{const database=db(standard);const response=await createMedicalVisitHandler(database,identity)(req({action:'create',clinicaId:clinic,patientId:patient,requestId,value:100,medicoId:'foreign',status_pagamento:'pago'}));assert.equal(response.status,200);const write=database.calls.find(c=>c.method==='insert');assert.equal(write.table,'consultas');assert.equal(write.args[0].medico_id,doctor);assert.equal(write.args[0].status_consulta,'atendendo');assert.equal(write.args[0].status_pagamento,'pendente');assert.equal(write.args[0].valor_medico,70);assert.equal(write.args[0].valor_plataforma,30);assert.ok(!('data_pagamento' in write.args[0]));assert.ok(!database.calls.some(c=>c.table==='financeiro_auditoria'));});
test('repeated request ID returns the previous consultation without a second insert',async()=>{const database=db((t,ops)=>t==='consultas'&&ops.some(o=>o[0]==='eq'&&o[1]==='id')?{data:{id:requestId,medico_id:doctor,paciente_id:patient,clinica_id:clinic}}:standard(t,ops));const response=await createMedicalVisitHandler(database,identity)(req({action:'create',clinicaId:clinic,patientId:patient,requestId,value:100}));assert.equal(response.status,200);assert.ok(!database.calls.some(c=>c.method==='insert'));});
test('staff with patient access can search but cannot create a doctor avulso',async()=>{const database=db((t,ops)=>t==='usuarios_clinica'?{data:{permissoes:['pacientes']}}:standard(t,ops));const staff=async()=>({clinicaId:clinic,source:'usuarios_clinica',userId:'staff'});assert.equal((await createMedicalVisitHandler(database,staff)(req({action:'search',clinicaId:clinic}))).status,200);assert.equal((await createMedicalVisitHandler(database,staff)(req({action:'create',clinicaId:clinic,patientId:patient,requestId,value:100}))).status,403);assert.ok(!database.calls.some(c=>c.method==='insert'));});
test('negative amounts, unrelated patients and existing ID collisions are rejected',async()=>{for(const value of [-1,'100',1000001]){const database=db(standard);assert.equal((await createMedicalVisitHandler(database,identity)(req({action:'create',clinicaId:clinic,patientId:patient,requestId,value}))).status,400);assert.ok(!database.calls.some(c=>c.method==='insert'));}const database=db((t,ops)=>t==='consultas'&&ops.some(o=>o[0]==='eq'&&o[1]==='id')?{data:{id:requestId,medico_id:'foreign',paciente_id:patient,clinica_id:clinic}}:standard(t,ops));assert.equal((await createMedicalVisitHandler(database,identity)(req({action:'create',clinicaId:clinic,patientId:patient,requestId,value:100}))).status,409);});
test('patient outside clinic registry cannot be used for an avulso',async()=>{const database=db((t,ops)=>t==='consultas'||t==='importacao_legado_lotes'?{data:[]}:standard(t,ops));const response=await createMedicalVisitHandler(database,identity)(req({action:'create',clinicaId:clinic,patientId:patient,requestId,value:100}));assert.equal(response.status,403);assert.ok(!database.calls.some(c=>c.method==='insert'));});
test('an ongoing consultation is reopened without adding another charge',async()=>{const database=db((t,ops)=>t==='consultas'&&ops.some(o=>o[0]==='eq'&&o[1]==='status_consulta')?{data:[{id:'existing-active'}]}:standard(t,ops));const response=await createMedicalVisitHandler(database,identity)(req({action:'create',clinicaId:clinic,patientId:patient,requestId,value:100}));assert.equal(response.status,200);assert.equal((await response.json()).consultaId,'existing-active');assert.ok(!database.calls.some(c=>c.method==='insert'));});
test('a stale medical screen using the clinic session is rejected before listing patients or creating a visit',async()=>{const database=db(standard);const owner=async()=>({clinicaId:clinic,source:'usuarios',tipo:'clinica'});for(const action of ['clinics','search','create']){const response=await createMedicalVisitHandler(database,owner)(req({action,clinicaId:clinic,patientId:patient,requestId,value:0,expectedMedicoId:doctor}));assert.equal(response.status,409);assert.match((await response.json()).error,/perfil mudou em outra aba/);}assert.equal(database.calls.length,0);});
test('clinic session declares that it cannot initiate a medical visit and gives a clear create denial',async()=>{const database=db(standard);const owner=async()=>({clinicaId:clinic,source:'usuarios',tipo:'clinica'});const response=await createMedicalVisitHandler(database,owner)(req({action:'clinics'}));assert.equal(response.status,200);assert.equal((await response.json()).canStartVisit,false);const denied=await createMedicalVisitHandler(database,owner)(req({action:'create',clinicaId:clinic,patientId:patient,requestId,value:0}));assert.equal(denied.status,403);assert.match((await denied.json()).error,/Área médica/);assert.ok(!database.calls.some(c=>c.method==='insert'));});
test('valid doctor session starts a zero-fee visit without marking a payment as received',async()=>{const database=db(standard);const response=await createMedicalVisitHandler(database,identity)(req({action:'create',clinicaId:clinic,patientId:patient,requestId,value:0,expectedMedicoId:doctor}));assert.equal(response.status,200);const row=database.calls.find(c=>c.method==='insert').args[0];assert.equal(row.valor_consulta,0);assert.equal(row.valor_medico,0);assert.equal(row.status_pagamento,'pendente');assert.ok(!('data_pagamento' in row));});

test('server identity matching normalizes spaces and country codes but blocks conflicting birth dates and CPF',()=>{
 const a={nome:' Maria   Alvares ',cpf:'12345678901',telefone:'+55 (38) 99999-1111',data_nascimento:'1990-01-01'};
 assert.equal(matchesPatientIdentity(a,{...a,nome:'MARIA ÁLVARES',telefone:'38999991111'}),true);
 assert.equal(matchesPatientIdentity(a,{...a,cpf:'12345678902'}),false);
 assert.equal(matchesPatientIdentity(a,{...a,data_nascimento:'1991-01-01'}),false);
 assert.equal(matchesPatientIdentity(a,{nome:'Ana Alvares',telefone:a.telefone}),false);
});
test('clinic-scoped matching reuses imported patients without writing another patient',async()=>{
 const row={id:patient,nome:'José Ádemar',cpf:'12345678901',telefone:'38999991111',created_at:'2026-01-01'};
 const database=db((t,o)=>t==='pacientes'?{data:[row]}:standard(t,o));
 const response=await createMedicalVisitHandler(database,identity)(req({action:'match',clinicaId:clinic,patientIdentity:{nome:'JOSE ADEMAR',cpf:'123.456.789-01'}}));
 assert.equal(response.status,200);assert.equal((await response.json()).patient.id,patient);
 assert.ok(database.calls.some(c=>c.table==='consultas'&&c.method==='eq'&&c.args[0]==='clinica_id'&&c.args[1]===clinic));
 assert.ok(!database.calls.some(c=>c.method==='insert'));
});
test('matching requires a live session and does not silently create a conflicting identity',async()=>{
 const database=db((t,o)=>t==='pacientes'?{data:[{id:patient,nome:'José Ádemar',cpf:'12345678901',data_nascimento:'1990-01-01'}]}:standard(t,o));
 const body={action:'match',clinicaId:clinic,patientIdentity:{nome:'José Ádemar',cpf:'12345678901',data_nascimento:'1991-01-01'}};
 assert.equal((await createMedicalVisitHandler(database,async()=>{throw{status:401};})(req(body))).status,401);
 assert.equal(database.calls.length,0);
 assert.equal((await createMedicalVisitHandler(database,identity)(req(body))).status,409);
 assert.ok(!database.calls.some(c=>c.method==='insert'));
});

test('doctor reads an imported patient without creating a consultation, scoped by active clinic and author',async()=>{
 const database=db((table,ops)=>{
  if(table==='consultas')return{data:[]};
  if(table==='importacao_legado_lotes')return{data:[{id:'published'}]};
  if(table==='importacao_legado_pacientes')return{data:[{paciente_id:patient}]};
  if(table==='anamneses'||table==='prontuario_livre')return{data:[]};
  return standard(table,ops);
 });
 const response=await createMedicalVisitHandler(database,identity)(req({action:'record',clinicaId:clinic,patientId:patient,expectedMedicoId:doctor}));
 assert.equal(response.status,200);
 assert.deepEqual((await response.json()).anamneses,[]);
 for(const table of ['anamneses','prontuario_livre']){
  assert.ok(database.calls.some(c=>c.table===table&&c.method==='eq'&&c.args[0]==='medico_id'&&c.args[1]===doctor));
  assert.ok(database.calls.some(c=>c.table===table&&c.method==='eq'&&c.args[0]==='paciente_id'&&c.args[1]===patient));
 }
 assert.ok(!database.calls.some(c=>c.method==='insert'));
});
test('patient dossier rejects inactive clinic, unrelated patient, staff and switched medical identity',async()=>{
 const body={action:'record',clinicaId:clinic,patientId:patient,expectedMedicoId:doctor};
 for(const resolve of [
  (t,o)=>t==='clinicas_medicos'?{data:[]}:standard(t,o),
  (t,o)=>['consultas','importacao_legado_lotes'].includes(t)?{data:[]}:standard(t,o),
 ]){
  const database=db(resolve);assert.equal((await createMedicalVisitHandler(database,identity)(req(body))).status,403);
  assert.ok(!database.calls.some(c=>c.table==='anamneses'||c.table==='prontuario_livre'));
 }
 const database=db(standard);
 assert.equal((await createMedicalVisitHandler(database,async()=>({source:'usuarios',clinicaId:clinic}))(req({...body,expectedMedicoId:undefined}))).status,403);
 assert.equal((await createMedicalVisitHandler(database,identity)(req({...body,expectedMedicoId:patient}))).status,409);
 assert.ok(!database.calls.some(c=>c.table==='anamneses'||c.table==='prontuario_livre'));
});
