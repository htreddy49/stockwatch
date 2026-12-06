// Reads the result of an OAuth redirect, e.g.
//   stockwatch://auth/callback?code=abc
//   https://app.example.com/auth/callback#error=access_denied&error_description=...
// Pure string parsing (React Native's URL class doesn't fully support searchParams).

export interface OAuthRedirect {
  code: string | null;
  error: string | null;
}

export function parseOAuthRedirect(url: string): OAuthRedirect {
  const params: Record<string, string> = {};
  const parts = [url.split('#')[0].split('?')[1], url.split('#')[1]];
  for (const part of parts) {
    if (!part) continue;
    for (const pair of part.split('&')) {
      if (!pair) continue;
      const [k, v = ''] = pair.split('=');
      try {
        params[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
      } catch {
        // ignore malformed pairs
      }
    }
  }
  const error = params.error_description || params.error || null;
  return { code: params.code || null, error };
}

/** Turn provider/Supabase error text into something a person can act on. */
export function friendlyOAuthError(message: string): string {
  if (/provider is not enabled|unsupported provider/i.test(message)) return 'This sign-in option isn’t set up yet. Use email and password for now.';
  if (/access_denied|cancel/i.test(message)) return 'Sign-in was cancelled.';
  if (/code verifier|flow state|expired|already been used/i.test(message)) return 'That sign-in link expired. Please try again.';
  return message;
}
