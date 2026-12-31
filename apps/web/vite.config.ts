import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const server = process.env['API'] ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest', srcDir: 'src', filename: 'sw.ts', registerType: 'prompt', injectRegister: false,
      manifest: {
        id: '/', name: 'Latewindow', short_name: 'Latewindow', description: 'Your days, planned backwards from the deadlines.', lang: 'en',
        start_url: '/today', scope: '/', display: 'standalone', background_color: '#07090d', theme_color: '#07090d', categories: ['productivity'],
        shortcuts: [{ name: 'Paste what I copied', short_name: 'Paste', url: '/today?paste' }, { name: 'Today', url: '/today' }, { name: 'Chat', url: '/chat' }],
        share_target: { action: '/share', method: 'POST', enctype: 'multipart/form-data', params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'files', accept: ['image/*', 'application/pdf', 'text/plain', 'text/csv', 'text/calendar', 'text/html', 'message/rfc822', ...['wordprocessingml.document', 'spreadsheetml.sheet', 'presentationml.presentation'].map((k) => `application/vnd.openxmlformats-officedocument.${k}`), '.pdf', '.txt', '.md', '.csv', '.ics', '.html', '.eml', '.docx', '.xlsx', '.pptx', '.heic', '.heif'] }] } },
        icons: [192, 512].flatMap((n) => (['any', 'maskable'] as const).map((purpose) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose }))),
      },
      // The shell is there without a connection. The PDF reader only comes with the first PDF. The people (39 MB) come when a scene needs them, see sw.ts.
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png}', '**/barlow-latin-{300,400,500}-*.woff2'], globIgnores: ['pdf/**', '**/pdf-*.js', '**/heic-to-*.js'], maximumFileSizeToCacheInBytes: 3_000_000 },
    }),
  ],
  optimizeDeps: { exclude: ['onnxruntime-web'] }, // it looks for its own file beside itself
  worker: { format: 'es' }, // so a worker can load the big readers only when it needs them
  build: { license: { fileName: 'licences.md' }, target: 'es2023', assetsInlineLimit: 0, chunkSizeWarningLimit: 1200 },
  server: { port: 5173, strictPort: true, proxy: { '/v1': server, '/healthz': server, '/enter': server, '/welcome': server } },
});
