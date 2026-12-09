/**
 * Records a read-only snapshot of the seeded demo data for the static (GitHub Pages) build.
 *
 * It signs in as every demo account against a running API (default http://localhost:4100),
 * requests every GET endpoint the web app uses, and writes the responses to
 * apps/web/public/demo/. The web app's demo backend (apps/web/src/demo) serves them in the
 * browser. Run after `npm run db:seed` with the API running:
 *
 *   npx tsx src/dev/recordDemo.ts
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prisma } from '../lib/prisma.js';

const API = process.env.RECORD_API ?? 'http://localhost:4100';
const PASSWORD = 'Demo@12345';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../../../web/public/demo');

const ASSISTANT_STARTERS = ['How much can I claim this month?', 'Can I claim my internet bill?', 'Is my laptop purchase eligible?', 'Why was my previous claim rejected?', 'Which documents are missing?', 'When will my pending claims be paid?'];

type Rec = { status: number; body: unknown };
interface Session {
  email: string;
  orgId: string | null;
  responses: Record<string, Rec>;
  assistant: Record<string, unknown>;
}

/** Canonical key: path plus sorted query string. Must match apps/web/src/demo/backend.ts. */
const keyOf = (path: string, params: Record<string, string | number | undefined> = {}) => {
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => [k, String(v)] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  return q.length ? `${path}?${new URLSearchParams(q as [string, string][]).toString()}` : path;
};

async function call(token: string | null, path: string, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`${API}/api${path}`, { ...init, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) } });
    if (r.status !== 429 || attempt >= 5) return r;
    // The API allows 600 requests a minute; wait for the window named in the RateLimit header.
    const reset = Number(/reset=(\d+)/.exec(r.headers.get('ratelimit') ?? '')?.[1] ?? 30);
    console.log(`  rate limited, waiting ${reset + 1}s`);
    await new Promise((ok) => setTimeout(ok, (reset + 1) * 1000));
  }
}

async function json(token: string, path: string): Promise<Rec> {
  const r = await call(token, path);
  const text = await r.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  return { status: r.status, body };
}

/** GET a list endpoint and merge every page into one response (the browser re-paginates). */
async function all(token: string, path: string, params: Record<string, string | undefined> = {}): Promise<Rec> {
  const first = await json(token, keyOf(path, { ...params, page: '1', pageSize: '100' }));
  const b = first.body as { items?: unknown[]; total?: number } | null;
  if (first.status !== 200 || !b?.items) return first;
  const items = [...b.items];
  for (let page = 2; items.length < (b.total ?? 0) && page < 50; page++) {
    const next = await json(token, keyOf(path, { ...params, page: String(page), pageSize: '100' }));
    const nb = next.body as { items?: unknown[] } | null;
    if (!nb?.items?.length) break;
    items.push(...nb.items);
  }
  return { status: 200, body: { ...b, items, total: items.length, page: 1, pageSize: items.length } };
}

const ids = (rec: Rec | undefined): string[] => ((rec?.body as { items?: { id: string }[] } | null)?.items ?? []).map((i) => i.id);
const arr = <T>(rec: Rec | undefined): T[] => (Array.isArray(rec?.body) ? (rec!.body as T[]) : []);

const files = new Map<string, { path: string; type: string }>();
let fileCount = 0;

async function saveFile(token: string, apiPath: string) {
  if (files.has(apiPath)) return;
  const r = await call(token, apiPath);
  if (r.status !== 200) return;
  const name = `f${++fileCount}`;
  await writeFile(join(OUT, 'files', name), Buffer.from(await r.arrayBuffer()));
  files.set(apiPath, { path: `files/${name}`, type: r.headers.get('content-type') ?? 'application/octet-stream' });
}

async function record(email: string, token: string, orgId: string | null): Promise<Session> {
  const s: Session = { email, orgId, responses: {}, assistant: {} };
  const put = (path: string, params: Record<string, string | undefined>, rec: Rec) => (s.responses[keyOf(path, params)] = rec);
  const get = async (path: string, params: Record<string, string | undefined> = {}) => {
    const rec = await json(token, keyOf(path, params));
    put(path, params, rec);
    return rec;
  };
  const list = async (path: string, params: Record<string, string | undefined> = {}) => {
    const rec = await all(token, path, params);
    put(path, params, rec);
    return rec;
  };

  const me = await get('/me');
  if (me.status !== 200) throw new Error(`/me failed for ${email}`);

  // Employee workspace
  await get('/dashboard');
  const today = new Date();
  for (let i = 1; i < 12; i++) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    await get('/dashboard', { month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` });
  }
  for (const p of ['/reminders', '/categories', '/policy', '/me/notification-preferences', '/reports', '/recurring', '/support']) await get(p);
  for (const m of ['3', '6', '12', '24']) await get('/analytics', { months: m });
  await list('/notifications');
  await list('/notifications', { unread: '1' });

  const claimIds = new Set<string>();
  const receiptIds = new Set<string>();
  ids(await list('/claims')).forEach((i) => claimIds.add(i));
  for (const status of ['unsubmitted', 'claimed', 'processing', 'needs_manual']) await list('/receipts', { status });
  ids(await list('/receipts')).forEach((i) => receiptIds.add(i));
  await list('/receipts', { duplicates: '1' });
  for (const r of arr<{ id: string }>(s.responses['/reports'])) {
    const rep = await get(`/reports/${r.id}`);
    ((rep.body as { claims?: { id: string }[] } | null)?.claims ?? []).forEach((c) => claimIds.add(c.id));
    await list('/claims', { reportId: r.id });
  }

  // Manager
  const pending = await list('/approvals/pending');
  if (pending.status === 200) {
    ids(pending).forEach((i) => claimIds.add(i));
    await list('/approvals/pending', { flagged: '1' });
    await list('/approvals/history');
    for (const p of ['/approvals/dashboard', '/approvals/delegations', '/approvals/delegates']) await get(p);
    const team = await get('/approvals/team');
    ids(await list('/approvals/team/claims')).forEach((i) => claimIds.add(i));
    for (const m of arr<{ memberId: string }>(team)) {
      ids(await list('/approvals/team/claims', { memberId: m.memberId })).forEach((i) => claimIds.add(i));
    }
  }

  // Finance
  const fin = await get('/finance/dashboard');
  if (fin.status === 200) {
    for (const stage of ['verify', 'payable', 'processing', 'failed', 'paid']) ids(await list('/finance/queue', { stage })).forEach((i) => claimIds.add(i));
    await list('/finance/queue', { stage: 'verify', duplicates: '1' });
    for (const reconciled of [undefined, '0', '1']) await list('/finance/payments', { reconciled });
  }

  // Organization admin
  const overview = await get('/admin/overview');
  if (overview.status === 200) {
    for (const p of ['/admin/organization', '/admin/invitations', '/admin/departments', '/admin/teams', '/admin/categories', '/admin/policies', '/admin/workflow', '/admin/integrations']) await get(p);
    await list('/admin/members');
    const audit = await list('/admin/audit');
    // Drop the sign-ins this recorder itself made.
    const ab = audit.body as { items?: { userAgent?: string | null }[]; total?: number } | null;
    if (ab?.items) {
      ab.items = ab.items.filter((e) => e.userAgent !== 'node');
      ab.total = ab.items.length;
    }
  }

  // Platform admin
  const platform = await get('/platform/overview');
  if (platform.status === 200) {
    for (const p of ['/platform/subscriptions', '/platform/health', '/platform/support', '/platform/settings', '/platform/email-outbox']) await get(p);
    for (const days of ['7', '30', '90']) await get('/platform/ai-usage', { days });
    await list('/platform/organizations');
    await list('/platform/users');
  }

  // Details and files
  for (const id of claimIds) {
    const c = await get(`/claims/${id}`);
    const body = c.body as { receipt?: { id: string } | null; attachments?: { id: string }[]; payments?: { id: string; hasProof?: boolean }[] } | null;
    if (body?.receipt?.id) receiptIds.add(body.receipt.id);
    for (const a of body?.attachments ?? []) await saveFile(token, `/claims/${id}/attachments/${a.id}`);
  }
  for (const id of receiptIds) {
    await get(`/receipts/${id}`);
    await saveFile(token, `/receipts/${id}/file`);
  }
  for (const p of ((s.responses[keyOf('/finance/payments')]?.body as { items?: { id: string; proofName?: string | null }[] } | null)?.items ?? [])) {
    await saveFile(token, `/finance/payments/${p.id}/proof`);
  }

  // Assistant answers for the suggested questions
  const meBody = me.body as { features?: Record<string, boolean> };
  if (orgId && meBody.features?.assistant !== false) {
    // The starters, then the follow-up suggestions those answers offer.
    const queue = [...ASSISTANT_STARTERS];
    while (queue.length && Object.keys(s.assistant).length < 20) {
      const q = queue.shift()!;
      if (s.assistant[q.toLowerCase()]) continue;
      const r = await call(token, '/assistant', { method: 'POST', body: JSON.stringify({ question: q }) });
      if (!r.ok) continue;
      const answer = (await r.json()) as { suggestions?: string[] };
      s.assistant[q.toLowerCase()] = answer;
      queue.push(...(answer.suggestions ?? []));
    }
  }
  return s;
}

async function login(email: string): Promise<string> {
  const r = await call(null, '/auth/login', { method: 'POST', body: JSON.stringify({ email, password: PASSWORD }) });
  if (!r.ok) throw new Error(`Login failed for ${email}: ${r.status}`);
  return ((await r.json()) as { accessToken: string }).accessToken;
}

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(join(OUT, 'files'), { recursive: true });
  await mkdir(join(OUT, 'sessions'), { recursive: true });

  const users = await prisma.user.findMany({
    where: { OR: [{ email: { endsWith: '@demo.reimbursify.test' } }, { email: 'admin@reimbursify.test' }] },
    select: { email: true, name: true, defaultOrgId: true, memberships: { where: { status: 'ACTIVE' }, select: { orgId: true } } },
    orderBy: { email: 'asc' },
  });

  const accounts: { email: string; name: string; defaultSession: string; sessions: Record<string, string> }[] = [];
  let n = 0;
  for (const u of users) {
    let token = await login(u.email);
    const me = (await (await call(token, '/me')).json()) as { activeOrg?: { id: string } | null };
    const startOrg = me.activeOrg?.id ?? u.defaultOrgId ?? null;
    const orgIds = u.memberships.length ? [startOrg, ...u.memberships.map((m) => m.orgId).filter((o) => o !== startOrg)] : [null];
    const sessions: Record<string, string> = {};
    for (const orgId of orgIds) {
      if (orgId && orgId !== startOrg) {
        const r = await call(token, '/auth/switch-org', { method: 'POST', body: JSON.stringify({ orgId }) });
        token = ((await r.json()) as { accessToken: string }).accessToken;
      }
      const s = await record(u.email, token, orgId);
      const file = `s${++n}.json`;
      await writeFile(join(OUT, 'sessions', file), JSON.stringify(s));
      sessions[orgId ?? 'none'] = file;
      console.log(`${u.email} ${orgId ?? '(platform)'}: ${Object.keys(s.responses).length} responses`);
    }
    // Switching org changes the user's default; put it back.
    if (orgIds.length > 1 && startOrg) await call(token, '/auth/switch-org', { method: 'POST', body: JSON.stringify({ orgId: startOrg }) });
    accounts.push({ email: u.email, name: u.name, defaultSession: sessions[startOrg ?? 'none'], sessions });
  }

  const features = await (await call(null, '/public/features')).json();
  await writeFile(join(OUT, 'index.json'), JSON.stringify({ recordedAt: new Date().toISOString(), password: PASSWORD, accounts, files: Object.fromEntries(files), features }));
  console.log(`Saved ${accounts.length} accounts and ${files.size} files to ${OUT}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
