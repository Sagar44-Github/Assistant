import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Events, OAuth2Server } from 'oauth2-mock-server';

export type Account = { email: string; name: string; verified?: boolean };

/** Plays Google on this computer: real signatures, a real code exchange, and a page to choose who you are. */
export async function startFakeGoogle(accounts: Account[]) {
  const server = new OAuth2Server(), codes = new Map<string, Account>();
  await server.issuer.keys.generate('RS256');
  await server.start(0, 'localhost');
  const issuer = server.issuer.url!, authorize = `${issuer}/authorize`;

  const chooser = createServer((req, res) => {
    const q = new URL(req.url!, 'http://x').search.replaceAll('&', '&amp;');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Choose an account</title><body style="font:18px system-ui;padding:32px;line-height:3">
      <p>This stands in for Google on this computer. Who are you?</p>${accounts.map((a) => `<a href="${authorize}${q}&amp;login_hint=${encodeURIComponent(a.email)}">${a.name} (${a.email})</a><br>`).join('')}`);
  });
  await new Promise<void>((r) => chooser.listen(0, 'localhost', r));

  server.service.on(Events.BeforeWellKnownOpenIdConfiguration, (r) => Object.assign(r.body, { authorization_endpoint: `http://localhost:${(chooser.address() as AddressInfo).port}/` }));
  server.service.on(Events.BeforeAuthorizeRedirect, (to, req) => {
    const who = new URL(req.url!, 'http://x').searchParams.get('login_hint'), a = accounts.find((x) => x.email === who), code = to.url.searchParams.get('code');
    if (a && code) codes.set(code, a);
  });
  server.service.on(Events.BeforeTokenSigning, (token, req) => {
    const a = codes.get(String(req.body.code));
    if (a) Object.assign(token.payload, { sub: `sub-${a.email}`, email: a.email, email_verified: a.verified ?? true, name: a.name });
  });
  return {
    issuer,
    /** What the browser does when somebody chooses an account. Gives back the address Google would send them to. */
    async choose(startUrl: string, email: string) {
      const r = await fetch(`${authorize}${new URL(startUrl).search}&login_hint=${encodeURIComponent(email)}`, { redirect: 'manual' });
      return r.headers.get('location')!;
    },
    stop: async () => { chooser.close(); await server.stop(); },
  };
}
