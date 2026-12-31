import { type Google, type Identity, type Pending, seal, type Session, unseal } from '@app/core';
import { AppError } from '@app/domain';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

declare module 'fastify' {
  interface FastifyRequest { session: Session | null }
}

export type AuthDeps = { identity: Identity; google: Google; dataKey: Buffer; secure: boolean; /** The landing page */ welcome: string | undefined };
const TEN_MINUTES = 600;
// With __Host- the browser itself makes sure that no other address can set or read it.
const key = (secure: boolean) => (secure ? '__Host-session' : 'session');
/** Somebody who carries no key at all. If a key still fits is asked with every request to /v1. */
export const stranger = (req: FastifyRequest, secure: boolean) => !req.cookies[key(secure)];

export function auth(app: FastifyInstance, { identity, google, dataKey, secure, welcome }: AuthDeps) {
  const name = key(secure), waiting = secure ? '__Host-signin' : 'signin';
  const cookie = { path: '/', httpOnly: true, secure, sameSite: 'lax' } as const;
  const limit = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };

  // The door. The landing page leads to /enter: with a key straight to the day, without one to the sign-in page. /welcome leads back out.
  app.get('/enter', async (req, reply) => reply.header('cache-control', 'no-store').redirect(stranger(req, secure) ? '/start' : '/today'));
  app.get('/welcome', async (_req, reply) => reply.header('cache-control', 'no-store').redirect(welcome ?? '/start'));

  app.get('/v1/auth/google/start', limit, async (_req, reply) => {
    const { url, pending } = await google.start();
    return reply.setCookie(waiting, seal(dataKey, JSON.stringify(pending), 'signin').toString('base64url'), { ...cookie, maxAge: TEN_MINUTES }).redirect(url);
  });

  // A person sees this address, so a problem leads back to the sign-in page with its code instead of showing JSON.
  app.get('/v1/auth/google/callback', limit, async (req, reply) => {
    reply.clearCookie(waiting, cookie);
    try {
      const sealed = req.cookies[waiting], text = sealed && unseal(dataKey, Buffer.from(sealed, 'base64url'), 'signin');
      if (!text) throw new AppError('SIGN_IN_FAILED');
      const person = await google.finish(req.url.slice(req.url.indexOf('?')), JSON.parse(text) as Pending);
      const { token, expiresAt } = await identity.signIn(person, req.headers['user-agent'] ?? '');
      return reply.setCookie(name, token, { ...cookie, expires: expiresAt }).redirect('/today');
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      req.log.warn({ traceId: req.id, code: e.code }, 'sign-in refused');
      return reply.redirect(`/start?problem=${e.code}`);
    }
  });

  app.post('/v1/auth/logout', { preHandler: signedIn }, async (req, reply) => {
    await identity.signOut(me(req));
    return reply.clearCookie(name, cookie).code(204).send();
  });

  async function signedIn(req: FastifyRequest, reply: FastifyReply) {
    const token = req.cookies[name];
    req.session = token ? await identity.session(token) : null;
    if (!req.session) throw new AppError('UNAUTHENTICATED');
    reply.header('cache-control', 'no-store').setCookie(name, token!, { ...cookie, expires: req.session.expiresAt });
  }
  return signedIn;
}

export const me = (req: FastifyRequest): Session => {
  if (!req.session) throw new AppError('UNAUTHENTICATED');
  return req.session;
};
