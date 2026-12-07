// Upstox posts today's access token here after you approve the request in the Upstox app.
// Register this function's URL as the "Notifier URL" of your Upstox app:
//   https://YOUR-REF.supabase.co/functions/v1/upstox-notifier
//
// Upstox doesn't sign these calls, so before storing anything we check that:
//   * client_id is our app's, and
//   * the token really works with Upstox and belongs to the expected Upstox user.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { json } from '../_shared/http.ts';
import { nextUpstoxExpiry, verifyUpstoxToken } from '../_shared/upstox.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  let payload: { client_id?: string; user_id?: string; access_token?: string; message_type?: string };
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const clientId = Deno.env.get('UPSTOX_CLIENT_ID');
  if (!clientId || payload.client_id !== clientId) return json({ error: 'Unknown client' }, 403);
  if (!payload.access_token || typeof payload.access_token !== 'string' || payload.access_token.length > 4000) {
    return json({ error: 'No token' }, 400);
  }

  const upstoxUser = await verifyUpstoxToken(payload.access_token);
  const expectedUser = Deno.env.get('UPSTOX_USER_ID');
  if (!upstoxUser || (payload.user_id && payload.user_id !== upstoxUser) || (expectedUser && upstoxUser !== expectedUser)) {
    return json({ error: 'Token rejected' }, 403);
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { error } = await db.from('upstox_token').upsert({
    id: 1,
    access_token: payload.access_token,
    upstox_user: upstoxUser,
    received_at: new Date().toISOString(),
    expires_at: nextUpstoxExpiry().toISOString(),
  });
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true });
});
