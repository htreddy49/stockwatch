import assert from 'node:assert/strict';
import { test } from 'node:test';
import { friendlyOAuthError, parseOAuthRedirect } from './oauthUrl.ts';

test('reads the code from a native redirect', () => {
  assert.deepEqual(parseOAuthRedirect('stockwatch://auth/callback?code=abc-123'), { code: 'abc-123', error: null });
  assert.deepEqual(parseOAuthRedirect('exp://192.168.1.5:8081/--/auth/callback?code=x&state=y'), { code: 'x', error: null });
});

test('reads errors from the query or the hash', () => {
  assert.deepEqual(parseOAuthRedirect('https://a.b/auth/callback#error=access_denied&error_description=User+cancelled+login'), {
    code: null,
    error: 'User cancelled login',
  });
  assert.equal(parseOAuthRedirect('stockwatch://auth/callback?error=server_error').error, 'server_error');
});

test('nothing useful', () => {
  assert.deepEqual(parseOAuthRedirect('stockwatch://auth/callback'), { code: null, error: null });
  assert.deepEqual(parseOAuthRedirect('stockwatch://auth/callback?code=%E0%A4%A'), { code: null, error: null });
});

test('friendly errors', () => {
  assert.match(friendlyOAuthError('Unsupported provider: provider is not enabled'), /isn’t set up yet/);
  assert.equal(friendlyOAuthError('User cancelled login'), 'Sign-in was cancelled.');
});
