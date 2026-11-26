// Static server for the OmniCare doctor demo (Railway). Serves dist/doctor-demo with an SPA
// fallback so deep links such as /doctor/calendar work, and keeps the demo out of search engines.
import express from 'express';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), 'dist', 'doctor-demo');
if (!existsSync(join(root, 'index.html'))) {
  console.error(`Build missing: ${root}/index.html. Run "npm run build:doctor-demo" first.`);
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');
app.use((_request, response, next) => {
  response.setHeader('X-Robots-Tag', 'noindex, nofollow');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  next();
});
app.get('/healthz', (_request, response) => response.type('text').send('ok'));
app.use(
  express.static(root, {
    index: false,
    setHeaders: (response, path) => {
      const hashed = /-[A-Z0-9]{8}\.(js|css|mjs)$/.test(path);
      response.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }),
);
app.use((request, response, next) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') return next();
  if (/\.[a-z0-9]+$/i.test(request.path)) return response.status(404).end();
  response.setHeader('Cache-Control', 'no-cache');
  response.sendFile(join(root, 'index.html'));
});

const port = Number(process.env.PORT ?? 8080);
app.listen(port, '0.0.0.0', () => console.log(`OmniCare doctor demo on http://0.0.0.0:${port}`));
