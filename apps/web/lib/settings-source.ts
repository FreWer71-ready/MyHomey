import 'server-only';
import { cache } from 'react';
import { createClient } from './supabase/server';
import { parseSettings, type Settings } from './settings';

/** Hushållets inställningar (en rad per hushåll, RLS). {} om tabellen saknas, ingen är inloggad eller vid fel. */
export const loadSettings = cache(async (): Promise<Settings> => {
  if (process.env.NODE_ENV === 'development' && process.env.DEMO_DATA) return { ...(process.env.DEMO_BODYFILL === '0' ? { bodyFill: false } : {}), ...(process.env.DEMO_SOUND === '1' ? { soundMeter: true } : {}) };
  try {
    const sb = await createClient();
    const { data, error } = await sb.from('settings').select('data').maybeSingle();
    return error || !data ? {} : parseSettings(data.data);
  } catch {
    return {};
  }
});
