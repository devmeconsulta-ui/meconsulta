import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
async function load(path){const source=await fs.readFile(new URL('../'+path,import.meta.url),'utf8');const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});return import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));}
const {sessionAwareFetch}=await load('src/integrations/supabase/sessionFetch.ts');
const {mergeOperationalPatients}=await load('src/lib/clinicPatientDirectory.ts');
const base='https://project.supabase.co',token='a'.repeat(64);
function storage(value){Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>value}});}
test('REST requests include the valid revocable session and preserve normal headers',async()=>{
 storage(JSON.stringify({token,expiresAt:'2099-01-01T00:00:00Z'}));let captured;
 await sessionAwareFetch(base,async(input,init)=>{captured=init.headers;return new Response('{}');})(base+'/rest/v1/pacientes',{headers:{apikey:'public-key',Prefer:'count=exact'}});
 assert.equal(captured.get('x-photo-session'),token);assert.equal(captured.get('apikey'),'public-key');assert.equal(captured.get('Prefer'),'count=exact');
});
test('stored session is not added to Edge Functions or third-party requests',async()=>{
 storage(JSON.stringify({token,expiresAt:'2099-01-01T00:00:00Z'}));const captured=[];
 const fetcher=sessionAwareFetch(base,async(input,init)=>{captured.push(init);return new Response('{}');});
 await fetcher(base+'/functions/v1/secure-auth',{headers:{apikey:'public-key'}});await fetcher('https://example.test/rest/v1/pacientes');
 assert.equal(new Headers(captured[0].headers).has('x-photo-session'),false);assert.equal(captured[1],undefined);
});
test('expired, malformed and missing sessions never authorize REST reads',async()=>{
 for(const value of [null,'invalid json',JSON.stringify({token,expiresAt:'2000-01-01T00:00:00Z'}),JSON.stringify({token:'invalid',expiresAt:'2099-01-01T00:00:00Z'})]){
  storage(value);let headers;await sessionAwareFetch(base,async(input,init)=>{headers=init.headers;return new Response('{}');})(base+'/rest/v1/pacientes');assert.equal(headers.has('x-photo-session'),false);
 }
});
test('Request headers and per-call headers are merged without dropping credentials',async()=>{
 storage(null);let headers;await sessionAwareFetch(base,async(input,init)=>{headers=init.headers;return new Response('{}');})(new Request(base+'/rest/v1/pacientes',{headers:{Authorization:'Bearer existing'}}),{headers:{apikey:'key'}});
 assert.equal(headers.get('Authorization'),'Bearer existing');assert.equal(headers.get('apikey'),'key');
});
test('patient directory includes activated patients without inventing consultations or duplicates',()=>{
 const before={paciente:{id:'1',nome:'Maria atual'},consultaCount:3,isInterno:false,hasOnline:true};
 const out=mergeOperationalPatients([before],[{id:'1',nome:'Maria origem'},{id:'2',nome:'Ana nova'},{id:'2',nome:'Ana duplicada'}]);
 assert.equal(out.length,2);assert.equal(out.find(x=>x.paciente.id==='1'),before);
 assert.equal(out.find(x=>x.paciente.id==='2').consultaCount,0);assert.equal(out.find(x=>x.paciente.id==='2').isInterno,true);
});
test('a patient with an existing app account does not become an editable internal-only profile',()=>{
 const [out]=mergeOperationalPatients([],[{id:'1',nome:'Ana',usuario_id:'account'}]);assert.equal(out.isInterno,false);assert.equal(out.hasOnline,true);
});
