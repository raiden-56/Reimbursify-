import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { errorHandler, notFound } from './lib/http.js';
import { requireAuth, requireOrg } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { meRouter } from './routes/me.js';
import { receiptsRouter } from './routes/receipts.js';
import { claimsRouter, eligibilityRouter } from './routes/claims.js';
import { approvalsRouter } from './routes/approvals.js';
import { financeRouter } from './routes/finance.js';
import { workspaceRouter } from './routes/workspace.js';
import { adminRouter } from './routes/admin.js';
import { platformRouter } from './routes/platform.js';
import { exportsRouter } from './routes/exports.js';
import { publicRouter } from './routes/public.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-origin' } }));
  app.use(cors({ origin: env.APP_URL, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: 'draft-7', legacyHeaders: false }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);

  const authed = express.Router();
  authed.use(requireAuth);
  authed.use('/me', meRouter);
  authed.use('/platform', platformRouter);
  authed.use('/receipts', requireOrg, receiptsRouter);
  authed.use('/claims', requireOrg, claimsRouter);
  authed.use('/eligibility', requireOrg, eligibilityRouter);
  authed.use('/approvals', requireOrg, approvalsRouter);
  authed.use('/finance', requireOrg, financeRouter);
  authed.use('/admin', requireOrg, adminRouter);
  authed.use('/exports', requireOrg, exportsRouter);
  authed.use('/', requireOrg, workspaceRouter);
  app.use('/api', authed);

  app.use('/api', (_req, _res, next) => next(notFound('Endpoint')));
  app.use(errorHandler);
  return app;
}
