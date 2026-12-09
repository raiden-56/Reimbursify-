import { env } from './config/env.js';
import { createApp } from './app.js';
import { prisma } from './lib/prisma.js';
import { recoverPendingReceipts } from './services/receiptPipeline.js';
import { shutdownOcr } from './services/ai/ocr.js';
import { runScheduledJobs } from './services/scheduler.js';

const app = createApp();
const server = app.listen(env.PORT, async () => {
  console.info(`Reimbursify API listening on http://localhost:${env.PORT} (${env.NODE_ENV}) · OCR=${env.OCR_PROVIDER} · AI=${env.AI_PROVIDER}`);
  await recoverPendingReceipts().catch((e) => console.error('[boot] receipt recovery failed', e));
});

const timer = setInterval(() => runScheduledJobs().catch((e) => console.error('[jobs]', e)), 60 * 60_000);
setTimeout(() => runScheduledJobs().catch((e) => console.error('[jobs]', e)), 15_000);

async function shutdown(signal: string) {
  console.info(`${signal} received, shutting down`);
  clearInterval(timer);
  server.close();
  await shutdownOcr();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
