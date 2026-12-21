import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';

async function load(path) {
  const source = await fs.readFile(new URL('../'+path,import.meta.url),'utf8');
  const {outputText} = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext}});
  return import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
}
const {formatPatientDate,patientAge} = await load('src/lib/patientDates.ts');
const {legacyClinicalContent} = await load('src/lib/legacyDocument.ts');

test('birth dates remain calendar dates in Brazil, including birthdays and leap years',()=>{
  const previous = process.env.TZ;
  try {
    process.env.TZ='America/Sao_Paulo';
    assert.equal(formatPatientDate('1935-03-10'),'10/03/1935');
    assert.equal(formatPatientDate('1943-05-28'),'28/05/1943');
    assert.equal(patientAge('1973-09-09',new Date(2026,8,8)),52);
    assert.equal(patientAge('1973-09-09',new Date(2026,8,9)),53);
    assert.equal(formatPatientDate('2000-02-29'),'29/02/2000');
    assert.equal(formatPatientDate('2001-02-29'),'Não informado');
    assert.equal(patientAge('2027-01-01',new Date(2026,11,18)),null);
  } finally { if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous; }
});

test('old free clinical text and HTML are retained for the sanitized renderer',()=>{
  const text='<p>Queixa registrada no sistema anterior</p>';
  assert.deepEqual(legacyClinicalContent({prontuario:text,senha:'oculta'},[]),{conteudo:text});
  assert.deepEqual(legacyClinicalContent({receituario:['Texto 1','Texto 2']},[]),{conteudo:['Texto 1','Texto 2']});
});

test('structured clinical forms survive and metadata cannot replace missing clinical content',()=>{
  const form={queixa_principal:'Sintoma',conduta:'Orientações'};
  assert.deepEqual(legacyClinicalContent({prontuario:form},[]),form);
  assert.deepEqual(legacyClinicalContent({obs:'Observação',senha:'oculta',paciente_id:'interno'},['obs']),{obs:'Observação'});
});
