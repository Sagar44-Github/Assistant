// Shows the design prototypes. No packages needed.
//   node design-lab/serve.mjs           only on this computer
//   node design-lab/serve.mjs --phone   also for a phone in the same Wi-Fi
import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT ?? 4600);
const phone = process.argv.includes('--phone');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2' };

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = join(root, path);
    if (file !== root && !file.startsWith(root + sep)) throw new Error('outside');
    if ((await stat(file)).isDirectory()) {
      if (!path.endsWith('/')) { res.writeHead(302, { Location: path + '/' }).end(); return; }
      if (path === '/') {
        const dirs = (await readdir(root, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<meta name="viewport" content="width=device-width"><title>Design lab</title><body style="font:20px system-ui;padding:24px;line-height:2.4">' + dirs.map((d) => `<a href="/${d}/">${d}</a><br>`).join(''));
        return;
      }
      file = join(file, 'index.html');
    }
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': (types[extname(file)] ?? 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-store' }).end(body);
  } catch { res.writeHead(404).end('Not found'); }
}).listen(port, phone ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`Design lab: http://localhost:${port}/`);
  if (phone) for (const n of Object.values(networkInterfaces()).flat()) if (n.family === 'IPv4' && !n.internal) console.log(`On the phone: http://${n.address}:${port}/`);
});
