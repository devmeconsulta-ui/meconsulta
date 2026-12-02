/** Allocate a booking total in cents so discounts never create rounding drift. */
export function allocateExamAmounts(prices: number[], total: number): number[] {
  if (!prices.length || !Number.isFinite(total) || total < 0 || prices.some(p => !Number.isFinite(p) || p < 0)) {
    throw new Error("Valores de exames inválidos");
  }
  const cents = Math.round(total * 100);
  const weights = prices.map(p => Math.round(p * 100));
  const sum = weights.reduce((a, b) => a + b, 0);
  const shares = weights.map(w => sum ? cents * w / sum : cents / prices.length);
  const allocated = shares.map(Math.floor);
  const remainder = cents - allocated.reduce((a, b) => a + b, 0);
  const order = shares.map((s, i) => ({ i, fraction: s - allocated[i] }))
    .sort((a, b) => b.fraction - a.fraction || a.i - b.i);
  for (let i = 0; i < remainder; i++) allocated[order[i].i]++;
  return allocated.map(value => value / 100);
}
