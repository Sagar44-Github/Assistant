// Fresh random values for a new installation. Copy them straight into Render and the Supabase vault, not into a file or a chat.
//   node tools/secrets.ts
import { randomBytes } from 'node:crypto';
import { newPushKeys } from '../packages/notify/src/index.ts';

export function newSecrets() {
  const push = newPushKeys();
  return { TICK_SECRET: randomBytes(32).toString('base64url'), DATA_KEY: randomBytes(32).toString('base64'), VAPID_PUBLIC_KEY: push.publicKey, VAPID_PRIVATE_KEY: push.privateKey };
}
if (import.meta.main) for (const [k, v] of Object.entries(newSecrets())) console.log(`${k}=${v}`);
