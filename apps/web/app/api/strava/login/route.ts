import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { publicUrl } from '@/lib/paths';

/** Startar inloggningen mot Strava (OAuth). state skyddar mot förfalskade återanrop. */
export async function GET(req: NextRequest) {
  const state = crypto.randomUUID().replaceAll('-', '');
  const redirect = publicUrl('/api/strava/callback', req.nextUrl.origin).toString();
  const sb = await createClient();
  const { data, error } = await sb.functions.invoke('strava', { body: { action: 'authorize', state, redirect } });
  if (error || !data?.url) return NextResponse.redirect(publicUrl('/halsa?strava=fel', req.nextUrl.origin));
  const res = NextResponse.redirect(data.url);
  res.cookies.set('strava_state', state, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 600 });
  return res;
}
