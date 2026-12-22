import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
const compile=async(path,prelude='')=>{
 let source=await fs.readFile(new URL('../'+path,import.meta.url),'utf8');
 source=source.replace(/^import .*from .*;\r?\n/gm,'');
 const {outputText}=ts.transpileModule(prelude+'\n'+source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
 return import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
};
const session=await compile('supabase/functions/_shared/photo-session.ts');
const sessionUrl='data:text/javascript;base64,'+Buffer.from(`export const isSessionToken=${session.isSessionToken.toString()}; export const tokenDigest=${session.tokenDigest.toString()};`).toString('base64');
const {createImportHandler}=await compile('supabase/functions/legado-importar/index.ts',`import {isSessionToken,tokenDigest} from ${JSON.stringify(sessionUrl)};`);
const {createLegacyHandler}=await compile('supabase/functions/historico-legado/index.ts','const identityFor=async()=>{throw new Error("Use injected identity in tests");};');
const clinic='3ed777fd-e92c-493d-ad28-1352af533146',batch='7bd29c2a-49e5-833f-bd1c-b02ce1222e35',group='12345678-1234-4234-8234-123456789abc';
function database(resolve){
 const calls=[];
 return {calls,from(table){const ops=[];const q={};for(const method of ['select','eq','neq','limit','gt','in','ilike','order','range','upsert'])q[method]=(...args)=>{ops.push([method,...args]);calls.push({table,method,args});return q;};q.then=(ok,fail)=>Promise.resolve(resolve(table,ops)).then(ok,fail);q.maybeSingle=()=>Promise.resolve(resolve(table,ops));q.single=q.maybeSingle;return q;}};
}
const request=(body,token)=>new Request('https://example.test',{method:'POST',headers:token?{'x-import-token':token}:{},body:JSON.stringify(body)});
test('bulk import rejects missing and invalid capabilities before writing',async()=>{
 const db=database(()=>({data:null,error:null}));
 assert.equal((await createImportHandler(db)(request({},null))).status,401);
 assert.equal(db.calls.length,0);
 assert.equal((await createImportHandler(db)(request({},'a'.repeat(64)))).status,401);
 assert.ok(!db.calls.some(c=>c.method==='upsert'));
 assert.ok(db.calls.some(c=>c.method==='eq'&&c.args[0]==='status'&&c.args[1]==='preparando'));
 assert.ok(db.calls.some(c=>c.method==='gt'&&c.args[0]==='import_expires_at'));
});
test('bulk capability only writes its batch and allows no operational table',async()=>{
 const db=database(t=>({data:t==='importacao_legado_lotes'?{id:batch}:null,error:null}));
 const response=await createImportHandler(db)(request({action:'registros',rows:[{lote_id:'foreign',tabela:'pessoas',origem_id:'1',dados:{nome:'Teste'},sha256:'b'.repeat(64)}]},'a'.repeat(64)));
 assert.equal(response.status,200);
 const write=db.calls.find(c=>c.method==='upsert');
 assert.equal(write.table,'importacao_legado_registros');
 assert.equal(write.args[0][0].lote_id,batch);
 assert.equal((await createImportHandler(db)(request({action:'consultas',rows:[{}]},'a'.repeat(64)))).status,400);
 assert.ok(!db.calls.some(c=>c.table==='consultas'));
});
test('read access requires a validated clinic identity',async()=>{
 const db=database(()=>({data:[],error:null}));
 const response=await createLegacyHandler(db,async()=>({clinicaId:null}))(request({action:'patients'}));
 assert.equal(response.status,403);
 assert.equal(db.calls.length,0);
});
test('patient searches use the server clinic and only published batches',async()=>{
 const db=database(t=>({data:t==='importacao_legado_lotes'?[{id:batch}]:[],count:0,error:null}));
 const response=await createLegacyHandler(db,async()=>({clinicaId:clinic,source:'usuarios'}))(request({action:'patients',clinicaId:'foreign',search:'ÁLVARO'}));
 assert.equal(response.status,200);
 assert.ok(db.calls.some(c=>c.table==='importacao_legado_lotes'&&c.method==='eq'&&c.args[0]==='clinica_id'&&c.args[1]===clinic));
 assert.ok(db.calls.some(c=>c.method==='eq'&&c.args[0]==='status'&&c.args[1]==='publicado'));
 assert.ok(db.calls.some(c=>c.method==='ilike'&&c.args[1]==='%alvaro%'));
});
test('a foreign patient group produces no events',async()=>{
 const db=database(t=>({data:t==='importacao_legado_lotes'?[{id:batch}]:[],error:null}));
 const response=await createLegacyHandler(db,async()=>({clinicaId:clinic,source:'usuarios'}))(request({action:'events',groupId:group}));
 assert.equal(response.status,200);
 assert.equal((await response.json()).count,0);
 assert.ok(!db.calls.some(c=>c.table==='importacao_legado_registros'));
});
test('clinical employees cannot read financial archive events',async()=>{
 const db=database(t=>({data:t==='usuarios_clinica'?{permissoes:['pacientes']}:t==='importacao_legado_lotes'?[{id:batch}]:t==='importacao_legado_pacientes'?[{grupo_id:group}]:[],count:0,error:null}));
 const identity=async()=>({clinicaId:clinic,source:'usuarios_clinica',userId:'staff'});
 const response=await createLegacyHandler(db,identity)(request({action:'detail',groupId:group,loteId:batch,table:'contas_receber',sourceId:'1'}));
 assert.equal(response.status,400);
 const kinds=db.calls.find(c=>c.table==='importacao_legado_registros'&&c.method==='in'&&c.args[0]==='tabela').args[1];
 assert.ok(!kinds.includes('contas_receber'));
 assert.ok(!kinds.includes('contas_pagar'));
});
test('clinical archive access is denied to employees without clinical permission',async()=>{
 const db=database(()=>({data:{permissoes:['financeiro']},error:null}));
 const response=await createLegacyHandler(db,async()=>({clinicaId:clinic,source:'usuarios_clinica',userId:'staff'}))(request({action:'patients'}));
 assert.equal(response.status,403);
});
test('a detail request cannot select an unpublished or foreign batch',async()=>{
 const db=database(t=>({data:t==='importacao_legado_lotes'?[{id:batch}]:t==='importacao_legado_pacientes'?[{grupo_id:group}]:[],error:null}));
 const response=await createLegacyHandler(db,async()=>({clinicaId:clinic,source:'usuarios'}))(request({action:'detail',groupId:group,loteId:group,table:'prontuarios_paciente',sourceId:'1'}));
 assert.equal(response.status,400);
});
test('identical source author IDs from different batches never change attribution',async()=>{
 const other='22345678-1234-4234-8234-123456789abc';
 const db=database((t,ops)=>{
  if(t==='importacao_legado_lotes')return{data:[{id:batch},{id:other}],error:null};
  if(t==='importacao_legado_pacientes')return{data:[{grupo_id:group,origem_id:'1'}],error:null};
  if(ops.some(x=>x[0]==='range'))return{data:[{lote_id:batch,tabela:'prontuarios_paciente',origem_id:'2',autor_origem_id:'7',dados:{}}],count:1,error:null};
  if(ops.some(x=>x[0]==='in'&&x[1]==='tabela'&&x[2].includes('instituicao_usuarios')))return{data:[{lote_id:batch,tabela:'instituicao_usuarios',origem_id:'7',dados:{nome:'Autor correto'}},{lote_id:other,tabela:'instituicao_usuarios',origem_id:'7',dados:{nome:'Autor de outro lote'}}],error:null};
  return{data:[],error:null};
 });
 const response=await createLegacyHandler(db,async()=>({clinicaId:clinic,source:'usuarios'}))(request({action:'events',groupId:group}));
 assert.equal(response.status,200);
 assert.equal((await response.json()).events[0].autor,'Autor correto');
});

const doctor='32345678-1234-4234-8234-123456789abc',visit='42345678-1234-4234-8234-123456789abc';
const physician=async()=>({clinicaId:null,medicoId:doctor,source:'usuarios'});
function doctorDb({consultation=true,linked=true}={}) {
 return database(t=>({data:t==='consultas'?(consultation?{paciente_id:group,clinica_id:clinic}:null):t==='clinicas_medicos'?(linked?{id:'link'}:null):t==='importacao_legado_lotes'?[{id:batch}]:t==='importacao_legado_pacientes'?[{grupo_id:group,origem_id:'1'}]:[],count:0,error:null}));
}
test('physician reads patient history only through own consultation and active clinic link',async()=>{
 const db=doctorDb();
 const response=await createLegacyHandler(db,physician)(request({action:'events',patientId:group,consultaId:visit,clinicaId:'foreign'}));
 assert.equal(response.status,200);
 assert.ok(db.calls.some(c=>c.table==='consultas'&&c.method==='eq'&&c.args[0]==='medico_id'&&c.args[1]===doctor));
 assert.ok(db.calls.some(c=>c.table==='consultas'&&c.method==='eq'&&c.args[0]==='paciente_id'&&c.args[1]===group));
 assert.ok(db.calls.some(c=>c.table==='importacao_legado_lotes'&&c.method==='eq'&&c.args[0]==='clinica_id'&&c.args[1]===clinic));
 assert.ok(!db.calls.find(c=>c.table==='importacao_legado_registros'&&c.method==='in'&&c.args[0]==='tabela').args[1].includes('contas_receber'));
});
test('physician cannot browse registry or supply a group without a consultation',async()=>{
 for(const body of [{action:'patients'},{action:'events',groupId:group},{action:'events',patientId:group}]) {
  const db=doctorDb();
  assert.equal((await createLegacyHandler(db,physician)(request(body))).status,403);
  assert.equal(db.calls.length,0);
 }
});
test('foreign consultation and inactive doctor link cannot expose history',async()=>{
 for(const options of [{consultation:false},{linked:false}]) {
  const db=doctorDb(options);
  assert.equal((await createLegacyHandler(db,physician)(request({action:'events',patientId:group,consultaId:visit}))).status,403);
  assert.ok(!db.calls.some(c=>c.table==='importacao_legado_registros'));
 }
});
test('physician cannot open financial document through clinical history',async()=>{
 const response=await createLegacyHandler(doctorDb(),physician)(request({action:'detail',patientId:group,consultaId:visit,loteId:batch,table:'contas_receber',sourceId:'1'}));
 assert.equal(response.status,400);
});

test('clinical history filter returns documents without appointments or financial entries',async()=>{
 const db=doctorDb();
 const response=await createLegacyHandler(db,physician)(request({action:'events',patientId:group,consultaId:visit,recordType:'clinical'}));
 assert.equal(response.status,200);
 const tables=db.calls.find(c=>c.table==='importacao_legado_registros'&&c.method==='in'&&c.args[0]==='tabela').args[1];
 assert.ok(tables.includes('prontuarios_paciente'));assert.ok(!tables.includes('agendamentos'));assert.ok(!tables.includes('contas_receber'));
 const denied=await createLegacyHandler(doctorDb(),physician)(request({action:'detail',patientId:group,consultaId:visit,loteId:batch,recordType:'clinical',table:'agendamentos',sourceId:'1'}));
 assert.equal(denied.status,400);
});

function registryDb({linked=true,belongs=true}={}){return database((table,ops)=>{
 if(table==='clinicas_medicos')return{data:linked?{id:'active'}:null};
 if(table==='consultas')return{data:[]};
 if(table==='importacao_legado_lotes')return{data:[{id:batch}]};
 if(table==='importacao_legado_pacientes')return{data:belongs?[{grupo_id:group,origem_id:'source',paciente_id:group}]:[]};
 return{data:[],count:0};
});}
const registryRequest={action:'events',access:'clinic-patient',clinicaId:clinic,patientId:group,expectedMedicoId:doctor,recordType:'clinical'};
test('doctor reads old documents of an activated patient without inventing an appointment',async()=>{
 const db=registryDb();const response=await createLegacyHandler(db,physician)(request(registryRequest));
 assert.equal(response.status,200);
 assert.ok(db.calls.some(c=>c.table==='clinicas_medicos'&&c.method==='eq'&&c.args[0]==='medico_id'&&c.args[1]===doctor));
 assert.ok(db.calls.some(c=>c.table==='importacao_legado_pacientes'&&c.method==='neq'&&c.args[0]==='identidade_status'&&c.args[1]==='revisar'));
 assert.ok(!db.calls.some(c=>c.method==='upsert'));
});
test('registry history access blocks foreign patients, inactive links, groups and switched profiles',async()=>{
 for(const options of [{linked:false},{belongs:false}]){
  const db=registryDb(options);assert.equal((await createLegacyHandler(db,physician)(request(registryRequest))).status,403);
  assert.ok(!db.calls.some(c=>c.table==='importacao_legado_registros'));
 }
 for(const body of [{...registryRequest,patientId:undefined,groupId:group},{...registryRequest,expectedMedicoId:group},{...registryRequest,action:'patients'}]){
  const db=registryDb();assert.equal((await createLegacyHandler(db,physician)(request(body))).status,403);assert.equal(db.calls.length,0);
 }
});
