import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/examBooking.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { allocateExamAmounts } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('distributes a booking discount proportionally between exams', () => {
  assert.deepEqual(allocateExamAmounts([100, 200], 270), [90, 180]);
});
test('preserves the exact total with fractional cents and free exams', () => {
  assert.deepEqual(allocateExamAmounts([10, 10, 10], 20), [6.67, 6.67, 6.66]);
  assert.deepEqual(allocateExamAmounts([0, 100], 80), [0, 80]);
  assert.deepEqual(allocateExamAmounts([0, 0], 0), [0, 0]);
  assert.deepEqual(allocateExamAmounts([0, 0], 0.01), [0.01, 0]);
});
test('rejects invalid financial input before saving a booking', () => {
  for (const [prices, total] of [[[], 10], [[NaN], 10], [[-1], 10], [[10], Infinity], [[10], -1]]) {
    assert.throws(() => allocateExamAmounts(prices, total));
  }
});
test('allocated amounts always add up to the discounted total in cents', () => {
  for (let count = 1; count <= 20; count++) {
    const prices = Array.from({ length: count }, (_, i) => (i + 1) * 7.91);
    const total = Math.round(prices.reduce((a, b) => a + b, 0) * 73) / 100;
    const result = allocateExamAmounts(prices, total);
    assert.equal(result.reduce((sum, amount) => sum + Math.round(amount * 100), 0), Math.round(total * 100));
    assert.ok(result.every(amount => amount >= 0));
  }
});
