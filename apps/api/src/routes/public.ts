import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { parseBody } from '../lib/http.js';
import { prisma } from '../lib/prisma.js';
import { email } from '../lib/notify.js';
import { getFeatures } from '../lib/features.js';

/** Unauthenticated endpoints used by the marketing site. */
export const publicRouter = Router();

const limiter = rateLimit({ windowMs: 60 * 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' } } });

publicRouter.get('/features', async (_req, res) => {
  const f = await getFeatures();
  res.json({ selfServeSignup: f.selfServeSignup });
});

publicRouter.post('/contact', limiter, async (req, res) => {
  const body = parseBody(
    z.object({
      name: z.string().trim().min(2, 'Enter your name').max(80),
      email: z.string().trim().toLowerCase().email('Enter a valid work email'),
      company: z.string().trim().max(120).optional().or(z.literal('')),
      teamSize: z.enum(['1-10', '11-50', '51-200', '201-1000', '1000+']).optional(),
      topic: z.enum(['DEMO', 'PRICING', 'SUPPORT', 'PARTNERSHIP', 'OTHER']).default('DEMO'),
      message: z.string().trim().min(10, 'Tell us a little more (at least 10 characters)').max(3000),
    }),
    req.body,
  );
  // Delivered through the configured EmailProvider (logged to EmailOutbox in development).
  await email.send(process.env.CONTACT_EMAIL || 'contact-inbox@reimbursify.local', `[${body.topic}] ${body.name}${body.company ? ` · ${body.company}` : ''}`, `From: ${body.name} <${body.email}>\nCompany: ${body.company || '-'}\nTeam size: ${body.teamSize ?? '-'}\n\n${body.message}`);
  await prisma.auditLog.create({ data: { action: 'public.contact_request', entityType: 'Contact', actorEmail: body.email, data: { topic: body.topic, company: body.company || null }, ip: req.ip } });
  res.status(201).json({ ok: true });
});
