import { AppError } from '@app/domain';
import * as oidc from 'openid-client';
import type { Person } from './identity.ts';

export type Pending = { state: string; nonce: string; verifier: string };

/** Sign-in with OpenID Connect: authorization code, PKCE, state and nonce. The library checks the signature and every claim. */
export function createGoogle({ issuer, clientId, clientSecret, redirectUri }: { issuer: string; clientId: string; clientSecret: string; redirectUri: string }) {
  let known: Promise<oidc.Configuration> | undefined;
  const config = () => (known ??= oidc.discovery(new URL(issuer), clientId, clientSecret, undefined, issuer.startsWith('http:') ? { execute: [oidc.allowInsecureRequests] } : undefined)
    .catch((e: unknown) => { known = undefined; throw new AppError('SIGN_IN_FAILED', 'Google cannot be reached right now. Try again in a minute.', { cause: e }); }));
  return {
    async start(): Promise<{ url: string; pending: Pending }> {
      const pending = { state: oidc.randomState(), nonce: oidc.randomNonce(), verifier: oidc.randomPKCECodeVerifier() };
      const url = oidc.buildAuthorizationUrl(await config(), {
        redirect_uri: redirectUri, scope: 'openid email profile', state: pending.state, nonce: pending.nonce, prompt: 'select_account',
        code_challenge: await oidc.calculatePKCECodeChallenge(pending.verifier), code_challenge_method: 'S256',
      });
      return { url: url.href, pending };
    },
    async finish(query: string, pending: Pending): Promise<Person> {
      const c = await config();
      try {
        const tokens = await oidc.authorizationCodeGrant(c, new URL(`${redirectUri}${query}`), { expectedState: pending.state, expectedNonce: pending.nonce, pkceCodeVerifier: pending.verifier, idTokenExpected: true });
        const { sub, email, email_verified, name } = tokens.claims()!;
        if (typeof email !== 'string') throw new Error('no email');
        return { provider: 'google', subject: sub, email, emailVerified: email_verified === true, name: typeof name === 'string' && name ? name : email };
      } catch (e) {
        throw new AppError('SIGN_IN_FAILED', 'The sign-in was stopped or took too long. Try again.', { cause: e });
      }
    },
  };
}
export type Google = ReturnType<typeof createGoogle>;
