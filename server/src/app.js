/**
 * Express application: security middleware, JSON API under /api, and the
 * static frontend from ../client.
 */
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { CLIENT_ROOT, SERVER_ROOT, config } from './config.js';
import { errorHandler, notFound } from './lib/http.js';
import { loadUser } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import catalogRoutes from './routes/catalog.js';
import commerceRoutes from './routes/commerce.js';
import communityRoutes from './routes/community.js';
import accountRoutes from './routes/account.js';
import adminRoutes from './routes/admin.js';
import chatRoutes from './routes/chat.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY : 'loopback'); // TRUST_PROXY=1 behind a host's load balancer

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // The markup keeps the original inline onclick="" handlers.
        scriptSrcAttr: ["'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        workerSrc: ["'self'"],
        manifestSrc: ["'self'"],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginEmbedderPolicy: false,
  }));
  // Small JSON bodies everywhere, except KYC documents and profile photos (base64 files).
  const BODY_LIMITS = { '/api/kyc': '16mb', '/api/account/avatar': '600kb' };
  app.use((req, res, next) => express.json({ limit: BODY_LIMITS[req.path] || '100kb' })(req, res, next));
  app.use(cookieParser());
  // CORS, only for the frontend origins listed in CLIENT_ORIGIN.
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && config.clientOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Expose-Headers', 'X-Session-Token');
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Max-Age', '600');
        return res.sendStatus(204);
      }
    }
    next();
  });
  app.use(loadUser);

  // Brute-force protection on login/sign-up; a general ceiling on the API.
  const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: config.isTest ? 1000 : 30, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many attempts. Please wait a few minutes and try again.' } });
  const apiLimiter = rateLimit({ windowMs: 60_000, limit: config.isTest ? 10_000 : 300, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many requests. Please slow down.' } });

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/config', (_req, res) => res.json({
    chatMode: config.chatEnabled ? 'ai' : 'offline',
    pointsPerRupee: config.pointsPerRupee,
    minWithdrawalPoints: config.minWithdrawalPoints,
  }));
  app.use('/api', apiLimiter);
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/signup', authLimiter);
  app.use('/api/auth/forgot', authLimiter);
  app.use('/api/auth/reset', authLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/coupons', catalogRoutes);
  app.use('/api/account', accountRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api', communityRoutes);
  app.use('/api', commerceRoutes);
  app.use('/api', (_req, _res, next) => next(notFound('Unknown API endpoint.')));

  // Vendor library served from node_modules (no CDN needed).
  app.get('/vendor/chart.umd.min.js', (_req, res) => {
    res.sendFile(path.join(SERVER_ROOT, 'node_modules', 'chart.js', 'dist', 'chart.umd.min.js'));
  });
  // API docs
  app.use('/docs', express.static(path.join(SERVER_ROOT, '..', 'docs', 'api')));

  app.use(express.static(CLIENT_ROOT, { dotfiles: 'ignore', extensions: ['html'] }));
  app.use(errorHandler);
  return app;
}
