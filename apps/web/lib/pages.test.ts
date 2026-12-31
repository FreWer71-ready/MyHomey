import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allRows } from './pages.ts';

/** Som databasen: högst 1 000 rader per fråga. */
const db = (n: number) => {
  const rows = Array.from({ length: n }, (_, i) => i);
  let calls = 0;
  return { page: async (from: number, to: number) => { calls++; return { data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null }; }, calls: () => calls };
};

test('allRows: hämtar alla rader i ordning, även de senaste', async () => {
  for (const n of [0, 1, 999, 1000, 1001, 1693, 6318, 18526]) {
    const { data, error } = await allRows(db(n).page);
    assert.equal(error, null);
    assert.equal(data.length, n);
    assert.equal(data.at(-1), n ? n - 1 : undefined);
    assert.ok(data.every((v, i) => v === i));
  }
});

test('allRows: en enda fråga när raderna ryms, tak på antal sidor, fel skickas vidare', async () => {
  const small = db(400);
  await allRows(small.page);
  assert.equal(small.calls(), 1);
  assert.equal((await allRows(db(9000).page, 3)).data.length, 3000);
  const { error } = await allRows(async () => ({ data: null, error: { message: 'fel' } }));
  assert.equal(error?.message, 'fel');
});
