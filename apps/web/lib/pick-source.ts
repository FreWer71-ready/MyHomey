import 'server-only';
import { cache } from 'react';
import { createClient } from './supabase/server';

/** Vald avgång på Hem (tågnummer och ordinarie avgång), gemensam för hushållets enheter. */
export type CommutePick = { ident: string; dep: number };

/** Hushållets valda avgång (tabellen commute_pick, RLS). Null om inget val, valet är äldre än 6 h, tabellen saknas eller vid fel. */
export const loadPick = cache(async (): Promise<CommutePick | null> => {
  if (process.env.NODE_ENV === 'development' && process.env.DEMO_DATA) return null;
  try {
    const sb = await createClient();
    const { data, error } = await sb.from('commute_pick').select('ident, dep').maybeSingle();
    if (error || !data) return null;
    const dep = Date.parse(data.dep);
    return Number.isFinite(dep) && Date.now() - dep < 6 * 3600_000 ? { ident: data.ident, dep } : null;
  } catch {
    return null;
  }
});
