// Builds the landing page and shows the finished version on http://localhost:4700
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
await build({ root }); (await preview({ root })).printUrls();
