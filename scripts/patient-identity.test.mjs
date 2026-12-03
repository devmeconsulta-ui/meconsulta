import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
const source = await readFile(new URL('../src/lib/patientIdentity.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { samePatientIdentity } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
test('matches the same name and CPF despite formatting and accents', () => {
  assert.equal(samePatientIdentity({ nome: 'MARIA ÁLVARES', cpf: '123.456.789-01' }, { nome: ' Maria Alvares ', cpf: '12345678901' }), true);
});
test('matches a complete name and phone with or without the country code', () => {
  assert.equal(samePatientIdentity({ nome: 'Maria Alvares', telefone: '+55 (38) 99999-1111' }, { nome: 'Maria Alvares', telefone: '38999991111' }), true);
});
test('does not merge relatives sharing a phone or homonyms with no identifying data', () => {
  assert.equal(samePatientIdentity({ nome: 'Maria Alvares', telefone: '38999991111' }, { nome: 'Ana Alvares', telefone: '38999991111' }), false);
  assert.equal(samePatientIdentity({ nome: 'Maria Alvares' }, { nome: 'Maria Alvares' }), false);
});
test('requires review when CPF or birth date conflicts', () => {
  const a = { nome: 'Maria Alvares', telefone: '38999991111', cpf: '12345678901', data_nascimento: '1990-01-01' };
  assert.equal(samePatientIdentity(a, { ...a, cpf: '12345678902' }), false);
  assert.equal(samePatientIdentity(a, { ...a, data_nascimento: '1991-01-01' }), false);
});
test('does not treat repeated-digit placeholder documents as proof of identity', () => {
  assert.equal(samePatientIdentity({ nome: 'Maria Alvares', cpf: '00000000000' }, { nome: 'Maria Alvares', cpf: '00000000000' }), false);
});
