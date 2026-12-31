import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './index.ts';

const good = {
  PUBLIC_URL: 'https://a.example', DATABASE_URL: 'postgresql://app:pw@db.example:5432/postgres',
  GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret', ALLOWED_EMAILS: ' Me@Example.com, you@example.com ',
  TICK_SECRET: 't'.repeat(32), DATA_KEY: Buffer.alloc(32).toString('base64'),
  VAPID_PUBLIC_KEY: 'B'.repeat(87), VAPID_PRIVATE_KEY: 'x'.repeat(43),
};
const fail = (env: Record<string, string | undefined>) => { try { loadConfig(env); } catch (e) { expect(e).toBeInstanceOf(ConfigError); return (e as Error).message; } throw new Error('it started'); };

describe('settings', () => {
  it('reads good values and cleans them up', () => {
    const c = loadConfig({ ...good, FILES_URL: 'https://abc.supabase.co/', FILES_KEY: 'k'.repeat(40) });
    expect(c.FILES_URL).toBe('https://abc.supabase.co');
    expect(loadConfig(good).FILES_KEY).toBeUndefined(); // the app runs without it, and Settings says what is missing
    expect(c.ALLOWED_EMAILS).toEqual(['me@example.com', 'you@example.com']);
    expect(c.PORT).toBe(3000);
    expect(c.OIDC_ISSUER).toBe('https://accounts.google.com');
  });
  it('names every missing value at once', () => {
    const text = fail({});
    for (const k of Object.keys(good)) expect(text).toContain(`${k} is missing`);
  });
  it('treats an empty value as missing', () => expect(fail({ ...good, TICK_SECRET: '' })).toContain('TICK_SECRET is missing'));
  it('never shows a wrong value', () => {
    const text = fail({ ...good, TICK_SECRET: 'too-short-secret', DATABASE_URL: 'mysql://root:hunter2@x' });
    expect(text).toContain('TICK_SECRET is wrong');
    expect(text).toContain('DATABASE_URL is wrong');
    expect(text).not.toMatch(/too-short-secret|hunter2/);
  });
  it('refuses http outside this computer', () => {
    expect(fail({ ...good, PUBLIC_URL: 'http://a.example' })).toContain('https://');
    expect(loadConfig({ ...good, PUBLIC_URL: 'http://localhost:3000' }).PUBLIC_URL).toBe('http://localhost:3000');
  });
});
