import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
const source = await readFile(new URL('../src/lib/dashboardFinance.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { separarFinanceiro, somarConsultas, carregarPaginas } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const inicio = new Date('2026-12-01T03:00:00Z'), fim = new Date('2027-01-01T02:59:59.999Z');
const consulta = (id, extra = {}) => ({ id, data_hora: '2026-12-03T12:00:00Z', data_pagamento: null, status_pagamento: 'pendente', status_consulta: 'agendada', valor_consulta: 100, origem: 'interno', ...extra });

test('recebimentos usam data do pagamento, mesmo com atendimento em outro mês', () => {
  const f = separarFinanceiro([
    consulta('antiga', { data_hora: '2026-11-01T12:00:00Z', data_pagamento: '2026-12-03T12:00:00Z', status_pagamento: 'pago' }),
    consulta('outro-mes', { data_pagamento: '2027-01-02T12:00:00Z', status_pagamento: 'pago' }),
    consulta('legado', { status_pagamento: 'pago' }),
  ], inicio, fim);
  assert.deepEqual(f.recebidos.map(c => c.id), ['antiga', 'legado']);
  assert.equal(f.semDataPagamento, 1);
});
test('separa atendidos e não atendidos sem duplicar e exclui cancelados', () => {
  const rows = [consulta('agendada'), consulta('atendida', { status_consulta: 'atendida_medico' }), consulta('finalizada', { finalizado_medico: true }), consulta('falta', { status_consulta: 'nao_compareceu' }), consulta('cancelada', { status_consulta: 'cancelada' }), consulta('pg-cancelado', { status_pagamento: 'cancelado' }), consulta('outra-data', { data_hora: '2026-11-01T12:00:00Z' })];
  const f = separarFinanceiro([...rows, rows[0]], inicio, fim);
  assert.equal(f.pendentes.length, 4);
  assert.equal(f.atendidos.length, 2);
  assert.equal(f.naoAtendidos.length, 2);
  assert.equal(f.faltas.length, 1);
  assert.equal(f.agendados.length, 1);
  assert.equal(somarConsultas(f.pendentes), somarConsultas(f.atendidos) + somarConsultas(f.naoAtendidos));
});
test('recebimento de agendamento cancelado continua visível para conferência financeira', () => {
  const f = separarFinanceiro([consulta('pago-cancelado', { status_consulta: 'cancelada', status_pagamento: 'pago' })], inicio, fim);
  assert.equal(f.recebidos.length, 1);
  assert.equal(f.pendentes.length, 0);
});
test('dar baixa remove o atendimento da lista sem baixa e atualiza os recebidos', () => {
  const pendente = consulta('baixa-popup', { status_consulta: 'concluida', valor_consulta: 140 });
  const antes = separarFinanceiro([pendente], inicio, fim);
  assert.deepEqual(antes.atendidos.map(c => c.id), ['baixa-popup']);
  assert.equal(somarConsultas(antes.pendentes), 140);
  const depois = separarFinanceiro([{ ...pendente, status_pagamento: 'pago', data_pagamento: '2026-12-09T17:51:00Z' }], inicio, fim);
  assert.equal(depois.atendidos.length, 0);
  assert.equal(depois.pendentes.length, 0);
  assert.deepEqual(depois.recebidos.map(c => c.id), ['baixa-popup']);
  assert.equal(somarConsultas(depois.recebidos), 140);
});
test('origens e centavos reconciliam com o recebido total', () => {
  const f = separarFinanceiro([consulta('1', { valor_consulta: 0.1, status_pagamento: 'pago', origem: 'online' }), consulta('2', { valor_consulta: 0.2, status_pagamento: 'pago', origem: null })], inicio, fim);
  assert.equal(somarConsultas(f.recebidos), 0.3);
  assert.equal(somarConsultas(f.online), 0.1);
  assert.equal(somarConsultas(f.interno), 0.2);
});
test('respeita fronteiras do período no fuso de Brasília', () => {
  const f = separarFinanceiro([consulta('antes', { data_hora: '2026-12-01T02:59:59.999Z' }), consulta('inicio', { data_hora: inicio.toISOString() }), consulta('fim', { data_hora: fim.toISOString() }), consulta('depois', { data_hora: '2027-01-01T03:00:00Z' })], inicio, fim);
  assert.deepEqual(f.pendentes.map(c => c.id), ['inicio', 'fim']);
});
test('carrega mais de mil registros e não devolve totais parciais em caso de erro', async () => {
  const rows = Array.from({ length: 1201 }, (_, id) => ({ id }));
  assert.equal((await carregarPaginas(async (de, ate) => ({ data: rows.slice(de, ate + 1), error: null }))).length, 1201);
  await assert.rejects(carregarPaginas(async (de, ate) => de ? { data: null, error: new Error('offline') } : { data: rows.slice(de, ate + 1), error: null }), /offline/);
});
