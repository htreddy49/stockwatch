// Ask Upstox for today's token (you approve it in the Upstox app), or check the connection.
//
// Called two ways:
//  * by pg_cron every weekday morning, with the x-cron-secret header -> sends the request;
//  * by the app's Settings screen, signed in as UPSTOX_OWNER_EMAIL:
//      { "action": "status" }  -> { available, connected, expires_at }
//      { "action": "request" } -> sends the request now
// Anyone else gets { available: false }, so the Upstox card stays hidden for them.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json, safeEqual } from '../_shared/http.ts';
import { requestUpstoxToken } from '../_shared/upstox.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  // 1. The morning schedule.
  const cronSecret = Deno.env.get('CRON_SECRET');
  const givenSecret = req.headers.get('x-cron-secret');
  if (givenSecret) {
    if (!cronSecret || !safeEqual(givenSecret, cronSecret)) return json({ error: 'Unauthorized' }, 401);
    try {
      return json({ requested: true, ...(await requestUpstoxToken()) });
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, 502);
    }
  }

  // 2. The app, as the owner.
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: auth } = jwt ? await db.auth.getUser(jwt) : { data: { user: null } };
  if (!auth?.user) return json({ error: 'Unauthorized' }, 401);
  const owner = (Deno.env.get('UPSTOX_OWNER_EMAIL') ?? '').trim().toLowerCase();
  if (!owner || auth.user.email?.toLowerCase() !== owner) return json({ available: false });

  const body = await req.json().catch(() => ({}));
  if (body?.action === 'request') {
    try {
      await requestUpstoxToken();
      return json({ available: true, requested: true });
    } catch (e) {
      return json({ available: true, error: e instanceof Error ? e.message : String(e) }, 502);
    }
  }

  const { data: row } = await db.from('upstox_token').select('expires_at, received_at').eq('id', 1).maybeSingle();
  const connected = !!row && new Date(row.expires_at).getTime() > Date.now();
  return json({ available: true, connected, expires_at: row?.expires_at ?? null, received_at: row?.received_at ?? null });
});
