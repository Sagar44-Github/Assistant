import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// AES-256-GCM. `context` ties the secret to its place, so a sealed value copied to another row or use does not open.
export function seal(key: Buffer, text: string, context: string): Buffer {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(context));
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}

/** Null when it was changed, belongs somewhere else, or was made with another key. */
export function unseal(key: Buffer, sealed: Buffer, context: string): string | null {
  try {
    const d = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(context)).setAuthTag(sealed.subarray(12, 28));
    return Buffer.concat([d.update(sealed.subarray(28)), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}
