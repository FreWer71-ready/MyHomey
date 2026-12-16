import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { publicUrl } from '@/lib/paths';
import { syncStrava } from '@/lib/strava-source';

/** Strava skickar tillbaka hit med en kod (eller error=access_denied); edge-funktionen byter den mot nycklar, sedan hämtas de första passen. */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const back = (r: string) => {
    const res = NextResponse.redirect(publicUrl(`/halsa?strava=${r}`, req.nextUrl.origin));
    res.cookies.delete('strava_state');
    return res;
  };
  if (!code || !state || state !== req.cookies.get('strava_state')?.value) return back('fel');
  const redirect = publicUrl('/api/strava/callback', req.nextUrl.origin).toString();
  const sb = await createClient();
  const { data, error } = await sb.functions.invoke('strava', { body: { action: 'exchange', code, redirect } });
  if (error || !data?.ok) return back('fel');
  await syncStrava();
  return back('ok');
}
