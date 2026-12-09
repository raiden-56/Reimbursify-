/**
 * HTTP-level access-control tests. They need the Postgres container running and the demo seed
 * loaded (`npm run setup`). They only read data, apart from sign-ins that write audit entries.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

let server: Server;
let base = '';

async function login(email: string): Promise<string> {
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'Demo@12345' }) });
  expect(r.status).toBe(200);
  return ((await r.json()) as { accessToken: string }).accessToken;
}

const get = (path: string, token?: string) => fetch(`${base}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });

beforeAll(async () => {
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.close();
  await prisma.$disconnect();
});

describe('authentication', () => {
  it('rejects a wrong password without revealing whether the email exists', async () => {
    const a = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'priya@demo.reimbursify.test', password: 'wrong-password-1' }) });
    const b = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'nobody@demo.reimbursify.test', password: 'wrong-password-1' }) });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(((await a.json()) as { error: { message: string } }).error.message).toBe(((await b.json()) as { error: { message: string } }).error.message);
  });

  it('requires a token for app endpoints', async () => {
    expect((await get('/api/claims')).status).toBe(401);
    expect((await get('/api/claims', 'not-a-jwt')).status).toBe(401);
  });

  it('sets the refresh token as an httpOnly cookie, never in the body', async () => {
    const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'priya@demo.reimbursify.test', password: 'Demo@12345' }) });
    const cookie = r.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/rf_rt=/);
    expect(cookie.toLowerCase()).toContain('httponly');
    expect(Object.keys((await r.json()) as object)).toEqual(['accessToken']);
  });
});

describe('role-based access', () => {
  it('blocks employees from manager, finance, admin and platform APIs', async () => {
    const t = await login('priya@demo.reimbursify.test');
    for (const p of ['/api/approvals/pending', '/api/finance/queue', '/api/admin/members', '/api/platform/overview', '/api/exports/all-claims']) {
      expect([p, (await get(p, t)).status]).toEqual([p, 403]);
    }
    expect((await get('/api/claims', t)).status).toBe(200);
  });

  it('lets each role reach its own area', async () => {
    expect((await get('/api/approvals/pending', await login('arjun@demo.reimbursify.test'))).status).toBe(200);
    expect((await get('/api/finance/queue', await login('vikram@demo.reimbursify.test'))).status).toBe(200);
    expect((await get('/api/admin/members', await login('ananya@demo.reimbursify.test'))).status).toBe(200);
    expect((await get('/api/platform/overview', await login('admin@reimbursify.test'))).status).toBe(200);
  });
});

describe('data isolation', () => {
  it('hides another employee’s claim and receipt behind 404', async () => {
    const rohan = await prisma.user.findUniqueOrThrow({ where: { email: 'rohan@demo.reimbursify.test' } });
    const claim = await prisma.claim.findFirstOrThrow({ where: { ownerId: rohan.id, receiptId: { not: null } } });
    const priya = await login('priya@demo.reimbursify.test');
    expect((await get(`/api/claims/${claim.id}`, priya)).status).toBe(404);
    expect((await get(`/api/receipts/${claim.receiptId}/file`, priya)).status).toBe(404);
    // Rohan's manager can see it.
    expect((await get(`/api/claims/${claim.id}`, await login('arjun@demo.reimbursify.test'))).status).toBe(200);
  });

  it('never leaks claims across organizations', async () => {
    const lotus = await prisma.organization.findFirstOrThrow({ where: { slug: 'lotus-design-demo' } });
    const other = await prisma.claim.findFirst({ where: { orgId: { not: lotus.id } } });
    const isha = await login('isha@demo.reimbursify.test');
    expect((await get(`/api/claims/${other!.id}`, isha)).status).toBe(404);
    const list = (await (await get('/api/claims?pageSize=100', isha)).json()) as { items: { id: string }[] };
    expect(list.items.some((c) => c.id === other!.id)).toBe(false);
  });

  it('shows finance only the last four digits of bank accounts', async () => {
    const r = await get('/api/finance/queue?stage=payable', await login('vikram@demo.reimbursify.test'));
    const body = JSON.stringify(await r.json());
    expect(body).not.toMatch(/\d{9,18}/);
  });
});
