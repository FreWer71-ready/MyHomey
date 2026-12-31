// Databasen lämnar högst 1 000 rader per fråga, utan fel eller varning. Stigande tidsordning gör då att de SENASTE raderna
// saknas (grafen blev en rak linje mot slutet). Allt som kan bli längre hämtas därför sida för sida. Ren logik.

export const PAGE_ROWS = 1000;
type Page<T> = { data: T[] | null; error: { message: string } | null };

/**
 * Hämtar alla rader. `page(from, to)` ska ha en entydig sortering (t.ex. tid + enhet), annars kan rader hoppa mellan sidorna.
 * Första sidan ensam (räcker oftast), sedan fyra i taget. Högst `maxPages` sidor.
 */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<Page<T>>, maxPages = 40): Promise<{ data: T[]; error: { message: string } | null }> {
  const get = (i: number) => page(i * PAGE_ROWS, (i + 1) * PAGE_ROWS - 1);
  const out: T[] = [];
  for (let i = 0; i < maxPages;) {
    const n = i === 0 ? 1 : Math.min(4, maxPages - i);
    const batch = await Promise.all(Array.from({ length: n }, (_, k) => get(i + k)));
    for (const { data, error } of batch) {
      if (error) return { data: out, error };
      out.push(...(data ?? []));
      if ((data?.length ?? 0) < PAGE_ROWS) return { data: out, error: null };
    }
    i += n;
  }
  return { data: out, error: null };
}
