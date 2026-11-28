import './env.ts';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { closeDb, getDatabaseHealth } from './db.ts';
import { runMigrations } from './migrations.ts';
import {
  checkRateLimit,
  getClientIp,
  resolveSession,
  seedAdminFromEnvIfEmpty,
  verifyCsrfHeader,
} from './auth.ts';
import { startBackupScheduler, stopBackupScheduler } from './backup.ts';
import { HttpError, sendJson } from './httpUtils.ts';
import { handleAuthRoutes } from './routes/authRoutes.ts';
import { handleAdminRoutes } from './routes/adminRoutes.ts';
import { handleCrmRoutes } from './routes/crmRoutes.ts';
import { handleDocumentRoutes } from './routes/documentRoutes.ts';
import { handleFinanceRoutes } from './routes/financeRoutes.ts';
import { handleAmcRoutes } from './routes/amcRoutes.ts';
import { handleServiceRoutes } from './routes/serviceRoutes.ts';
import { handleInventoryRoutes } from './routes/inventoryRoutes.ts';
import { handleReportsRoutes } from './routes/reportsRoutes.ts';
import type { RequestContext } from './types.ts';

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '127.0.0.1';
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const CSRF_EXEMPT_PATHS = new Set(['/api/auth/login', '/api/auth/setup', '/api/auth/logout']);

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function applySecurityHeaders(res: http.ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

function serveStatic(res: http.ServerResponse, urlObj: URL): void {
  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Frontend build not found. Run npm run build first, or use Vite dev server.');
    return;
  }

  let relPath: string;
  try {
    relPath = decodeURIComponent(urlObj.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }
  if (relPath === '/') relPath = '/index.html';
  const safePath = path.normalize(path.join(DIST_DIR, relPath));

  if (!safePath.startsWith(DIST_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let filePath = safePath;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=86400',
  });
  fs.createReadStream(filePath).pipe(res);
}

async function routeApiRequest(ctx: RequestContext): Promise<void> {
  const { url, method, res, ip } = ctx;

  if (!checkRateLimit(`api:${ip}`, 300, 60 * 1000)) {
    throw new HttpError(429, 'Rate limit exceeded. Please slow down requests.');
  }

  if (url.pathname === '/api/health' && method === 'GET') {
    const dbHealth = getDatabaseHealth();
    const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

    if (isProd && !dbHealth.connected) {
      sendJson(res, 503, {
        ok: false,
        service: 'craft-comfort-hvac',
        environment: 'production',
        timestamp: new Date().toISOString(),
        database: dbHealth,
        error: dbHealth.error || 'Production database unavailable',
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      service: 'craft-comfort-hvac',
      environment: process.env.NODE_ENV || 'development',
      timestamp: new Date().toISOString(),
      database: dbHealth,
    });
    return;
  }

  // Enforce CSRF check on all authenticated state-changing requests
  if (
    ctx.user &&
    !CSRF_EXEMPT_PATHS.has(url.pathname) &&
    method !== 'GET' &&
    method !== 'HEAD' &&
    method !== 'OPTIONS'
  ) {
    if (!verifyCsrfHeader(ctx)) {
      throw new HttpError(403, 'CSRF validation failed. Please refresh and try again.');
    }
  }

  const handlers = [
    handleAuthRoutes,
    handleAdminRoutes,
    handleCrmRoutes,
    handleDocumentRoutes,
    handleFinanceRoutes,
    handleAmcRoutes,
    handleServiceRoutes,
    handleInventoryRoutes,
    handleReportsRoutes,
  ];

  for (const handler of handlers) {
    if (await handler(ctx)) {
      return;
    }
  }

  sendJson(res, 404, { error: 'API route not found' });
}

let isServerlessInitialized = false;
export async function ensureServerlessInitialized(): Promise<void> {
  if (!isServerlessInitialized) {
    const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
    if (!isProd) {
      try {
        await runMigrations();
        seedAdminFromEnvIfEmpty();
      } catch (err: any) {
        console.error('[Craft Comfort API] Local initialization error:', err?.message || err);
      }
    }
    isServerlessInitialized = true;
  }
}

export async function handleApiRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  applySecurityHeaders(res);
  await ensureServerlessInitialized();
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const method = req.method || 'GET';
    const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

    if (isProd && url.pathname !== '/api/health' && !getDatabaseHealth().connected) {
      sendJson(res, 503, {
        error: 'Production database unavailable. Supabase PostgreSQL connection is required. Ephemeral SQLite storage is strictly disabled.',
        code: 'DATABASE_UNAVAILABLE',
      });
      return;
    }

    const ip = getClientIp(req);
    const sessionInfo = resolveSession(req);
    const ctx: RequestContext = {
      req,
      res,
      url,
      method,
      ip,
      user: sessionInfo.user,
      csrfToken: sessionInfo.csrfToken,
      sessionId: sessionInfo.sessionId,
    };
    await routeApiRequest(ctx);
  } catch (err: any) {
    const statusCode = Number(err?.statusCode) || 500;
    if (statusCode >= 500) {
      console.error('[Craft Comfort API Error]', err?.message || err);
    }
    if (!res.headersSent) {
      const safeMessage =
        statusCode >= 500
          ? 'An unexpected internal error occurred. Please try again.'
          : err?.message || 'Request failed';
      sendJson(res, statusCode, { error: safeMessage });
    }
  }
}

export async function initializeServerApp(): Promise<http.Server> {
  await runMigrations();
  seedAdminFromEnvIfEmpty();

  const server = http.createServer(async (req, res) => {
    applySecurityHeaders(res);
    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
      if (url.pathname.startsWith('/api/')) {
        await handleApiRequest(req, res);
        return;
      }
      serveStatic(res, url);
    } catch (err: any) {
      const statusCode = Number(err?.statusCode) || 500;
      if (!res.headersSent) {
        sendJson(res, statusCode, { error: err?.message || 'Request failed' });
      }
    }
  });

  return server;
}

const isMainModule = Boolean(
  process.argv[1] &&
  (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` ||
   process.argv[1].endsWith('index.ts') ||
   process.argv[1].endsWith('server.ts'))
);

if (isMainModule) {
  initializeServerApp()
    .then(server => {
      startBackupScheduler();
      server.listen(PORT, HOST, () => {
        console.log(`[Craft Comfort API] Enterprise SQLite Server listening on http://${HOST}:${PORT}`);
      });

      const shutdown = () => {
        stopBackupScheduler();
        server.close(() => {
          closeDb();
          process.exit(0);
        });
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch(err => {
      console.error('[Craft Comfort API] Fatal startup failure:', err);
      process.exit(1);
    });
}
