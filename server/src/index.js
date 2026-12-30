// BDH Ordo — Document Register & Project Monitoring server.
// Serves the JSON API under /api and the built web client for everything else.
import cookieParser from 'cookie-parser';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadUser, requireAjax, requireAuth } from './auth.js';
import { isDbDown, pool } from './db.js';
import { migrate } from './migrate.js';
import auditRoutes from './routes/audit.js';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import documentRoutes from './routes/documents.js';
import projectRoutes from './routes/projects.js';
import qmsRoutes from './routes/qms.js';
import qmsRegisterRoutes from './routes/qmsRegisters.js';
import qmsP3Routes from './routes/qmsP3.js';
import qmsP4Routes from './routes/qmsP4.js';
import qmsP5Routes from './routes/qmsP5.js';
import settingsRoutes from './routes/settings.js';
import userRoutes from './routes/users.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.set('trust proxy', false);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  const api = express.Router();
  api.use(requireAjax, loadUser);
  api.get('/health', (_req, res, next) => { pool.query('SELECT 1').then(() => res.json({ ok: true }), next); });
  api.use('/auth', authRoutes);
  api.use(requireAuth);
  api.use('/users', userRoutes);
  api.use('/settings', settingsRoutes);
  api.use('/documents', documentRoutes);
  api.use('/projects', projectRoutes);
  api.use('/qms/registers', qmsRegisterRoutes);
  api.use('/qms/registers', qmsP3Routes);
  api.use('/qms/registers', qmsP4Routes);
  api.use('/qms/registers', qmsP5Routes);
  api.use('/qms', qmsRoutes);
  api.use('/dashboard', dashboardRoutes);
  api.use('/audit', auditRoutes);
  api.use((_req, res) => res.status(404).json({ error: 'Not found.' }));
  api.use((err, req, res, _next) => {
    if (err.status) return res.status(err.status).json({ error: err.message, ...(err.problems ? { problems: err.problems } : {}) });
    if (err.code === '23505') return res.status(409).json({ error: 'That value already exists.' });
    if (isDbDown(err)) {
      console.error(new Date().toISOString(), 'Database not reachable:', err.message);
      return res.status(503).json({ error: 'The database is not responding. Nothing was saved. Try again in a minute.' });
    }
    // Log what is needed to trace the fault. `detail` is left out: it can contain the record itself.
    console.error(new Date().toISOString(), req.method, req.path, err.code ?? '', err.constraint ?? '', err.stack);
    res.status(500).json({ error: 'Something went wrong on the server. It has been logged.' });
  });
  app.use('/api', api);

  // Web client (built with `npm run build` in /client)
  const dist = path.resolve(here, '..', process.env.CLIENT_DIST || '../client/dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    app.get('/', (_req, res) => res.type('text').send('API is running. Build the client (client/dist) to serve the web app.'));
  }
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8090);
  const start = process.env.MIGRATE_ON_START === 'false' ? Promise.resolve() : migrate({ quiet: true });
  start
    .then(() => createApp().listen(port, () => console.log(`BDH Ordo running on http://localhost:${port}`)))
    .catch(e => { console.error('Startup failed:', e.message); process.exit(1); });
}
