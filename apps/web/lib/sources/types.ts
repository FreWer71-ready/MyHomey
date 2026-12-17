// Generisk struktur för datakällor per användare. Garmin är först; nästa blir en Android-webhook (Tasker), som skriver
// samma sorts rader (en rad per användare och källa i data_sources, färdig JSON i source_cache).

export type SourceStatus = 'new' | 'ok' | 'error' | 'invalid';

/** Min koppling till en källa (aldrig nyckel eller token). */
export type MySource = {
  provider: string;
  enabled: boolean;
  label: string | null;
  metrics: string[];
  hasKey: boolean;
  status: SourceStatus;
  error: string | null;
  lastSync: string | null;
  lastAttempt: string | null;
  nextRetry: string | null;
};

/** Ett kort att visa: en användares senast hämtade data. */
export type SourceCard<T = unknown> = { email: string; label: string | null; data: T; updatedAt: string; mine: boolean };

/** Adminöversikt: vem som har kopplat vad, utan nycklar. */
export type AdminSourceRow = { email: string; household: string | null; provider: string; enabled: boolean; status: SourceStatus; error: string | null; lastSync: string | null; nextRetry: string | null };

/** Namn på kortet: valt namn, annars förnamnet ur e-postadressen. */
export function sourceName(label: string | null | undefined, email: string): string {
  const l = label?.trim();
  if (l) return l;
  const first = email.split('@')[0].split(/[._-]/)[0];
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : email;
}
