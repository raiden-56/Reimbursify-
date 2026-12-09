/**
 * In-browser demo backend for the static build (GitHub Pages).
 *
 * It replaces `window.fetch` for `/api/*` requests and answers them from a snapshot of the seeded
 * demo data, recorded by `apps/api/src/dev/recordDemo.ts` into `public/demo/`. Lists are
 * re-filtered, sorted and paginated here so search, filters and paging still work.
 *
 * The demo is read-only: sign-in, org switching and browsing work; anything that would change
 * data returns a clear "read-only demo" error instead of pretending to succeed.
 */

interface Rec {
  status: number;
  body: unknown;
}
interface Session {
  email: string;
  orgId: string | null;
  responses: Record<string, Rec>;
  assistant: Record<string, unknown>;
}
interface Account {
  email: string;
  name: string;
  defaultSession: string;
  sessions: Record<string, string>;
}
interface DemoIndex {
  recordedAt: string;
  password: string;
  accounts: Account[];
  files: Record<string, { path: string; type: string }>;
  features: unknown;
}
interface State {
  email: string;
  file: string;
}

const STORAGE_KEY = 'reimbursify-demo-session';
const asset = (p: string) => `${import.meta.env.BASE_URL}demo/${p}`;

/** Parameters that select a different recorded response. Everything else is applied in the browser. */
const VARIANT_PARAMS = new Set(['stage', 'flagged', 'unread', 'duplicates', 'months', 'month', 'days', 'reportId', 'memberId', 'reconciled']);

const READ_ONLY = { error: { code: 'DEMO_READ_ONLY', message: 'This is a read-only demo, so changes aren’t saved. Connect the Reimbursify API to use this.' } };
const NOT_FOUND = { error: { code: 'NOT_FOUND', message: 'We couldn’t find that.' } };
const UNAUTHENTICATED = { error: { code: 'UNAUTHENTICATED', message: 'Please sign in again.' } };

let originalFetch: typeof fetch;
let indexPromise: Promise<DemoIndex> | null = null;
const sessions = new Map<string, Promise<Session>>();

const loadIndex = () => (indexPromise ??= originalFetch(asset('index.json')).then((r) => r.json() as Promise<DemoIndex>));
const loadSession = (file: string) => {
  if (!sessions.has(file)) sessions.set(file, originalFetch(asset(`sessions/${file}`)).then((r) => r.json() as Promise<Session>));
  return sessions.get(file)!;
};

function readState(): State | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as State) : null;
  } catch {
    return null;
  }
}
function writeState(s: State | null) {
  try {
    if (s) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable: the session lasts until reload */
  }
}

const tokenFor = (s: State) => `demo.${btoa(`${s.email}|${s.file}`)}`;

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  if (status === 204) return new Response(null, { status });
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

/** Canonical key, identical to the recorder's. */
function keyOf(path: string, params: [string, string][]) {
  const q = params.filter(([, v]) => v !== '').sort(([a], [b]) => a.localeCompare(b));
  return q.length ? `${path}?${new URLSearchParams(q).toString()}` : path;
}

// ---------- list filtering ----------

type Item = Record<string, unknown>;
const get = (o: unknown, k: string): unknown => (o && typeof o === 'object' ? (o as Item)[k] : undefined);

const getters: Record<string, (i: Item) => unknown> = {
  status: (i) => i.status,
  category: (i) => [get(i.category, 'id'), get(i.category, 'code'), i.categoryId, i.categoryCode].filter((v) => v != null),
  departmentId: (i) => get(i.department, 'id') ?? i.departmentId,
  role: (i) => i.roles,
  entityType: (i) => i.entityType,
  date: (i) => (i.expenseDate ?? i.receiptDate ?? i.paidOn ?? i.date ?? i.createdAt) as string | undefined,
  amount: (i) => (i.amount ?? i.totalAmount ?? i.claimedAmount) as number | undefined,
};

/** Applies a filter only when the items actually carry the field, so unknown params never empty a list. */
function filterBy(items: Item[], read: (i: Item) => unknown, test: (v: unknown) => boolean): Item[] {
  if (!items.some((i) => read(i) != null)) return items;
  return items.filter((i) => test(read(i)));
}

function sortValue(i: Item, key: string): unknown {
  if (key in i) return i[key];
  if (key === 'amount') return getters.amount(i);
  if (key === 'date') return getters.date(i);
  if (key === 'waiting') return i.waitingDays;
  if (key === 'owner' || key === 'employee') return get(i.owner, 'name');
  if (key === 'category') return get(i.category, 'name');
  return undefined;
}

function applyListParams(body: Item & { items: Item[] }, params: URLSearchParams, path: string): Item {
  let items = [...body.items];
  const q = params.get('q')?.trim().toLowerCase();
  if (q) items = items.filter((i) => JSON.stringify(i).toLowerCase().includes(q));
  const status = params.get('status');
  if (status && path !== '/receipts') {
    const wanted = status.split(',');
    items = filterBy(items, getters.status, (v) => wanted.includes(String(v)));
  }
  const category = params.get('category');
  if (category) items = filterBy(items, getters.category, (v) => (v as unknown[]).includes(category));
  const dept = params.get('departmentId');
  if (dept) items = filterBy(items, getters.departmentId, (v) => v === dept);
  const role = params.get('role');
  if (role) items = filterBy(items, getters.role, (v) => Array.isArray(v) && v.includes(role));
  const entityType = params.get('entityType');
  if (entityType) items = filterBy(items, getters.entityType, (v) => v === entityType);
  const from = params.get('from');
  const to = params.get('to');
  if (from) items = filterBy(items, getters.date, (v) => String(v).slice(0, 10) >= from);
  if (to) items = filterBy(items, getters.date, (v) => String(v).slice(0, 10) <= to);
  const min = params.get('minAmount');
  const max = params.get('maxAmount');
  if (min) items = filterBy(items, getters.amount, (v) => Number(v) >= Number(min) * 100);
  if (max) items = filterBy(items, getters.amount, (v) => Number(v) <= Number(max) * 100);

  const sort = params.get('sort');
  if (sort && items.some((i) => sortValue(i, sort) != null)) {
    const dir = params.get('dir') === 'asc' ? 1 : -1;
    items.sort((a, b) => {
      const x = sortValue(a, sort);
      const y = sortValue(b, sort);
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * dir;
    });
  }

  const pageSize = Math.min(100, Math.max(1, Number(params.get('pageSize')) || 20));
  const page = Math.max(1, Number(params.get('page')) || 1);
  return { ...body, items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize };
}

// ---------- request handling ----------

async function currentSession(req: Request): Promise<{ state: State; session: Session } | null> {
  const state = readState();
  const auth = req.headers.get('authorization') ?? '';
  if (!state || auth !== `Bearer ${tokenFor(state)}`) return null;
  return { state, session: await loadSession(state.file) };
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    return (await req.clone().json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function handleAuth(path: string, req: Request): Promise<Response | null> {
  const index = await loadIndex();
  if (path === '/auth/login' && req.method === 'POST') {
    const { email, password } = await readBody(req);
    const account = index.accounts.find((a) => a.email === String(email ?? '').trim().toLowerCase());
    await new Promise((ok) => setTimeout(ok, 350)); // feels like a real sign-in
    if (!account || password !== index.password) return json(401, { error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
    const state = { email: account.email, file: account.defaultSession };
    writeState(state);
    return json(200, { accessToken: tokenFor(state) });
  }
  if ((path === '/auth/refresh' || path === '/auth/switch-org') && req.method === 'POST') {
    const state = readState();
    if (!state) return json(401, UNAUTHENTICATED);
    const { orgId } = await readBody(req);
    const account = index.accounts.find((a) => a.email === state.email);
    if (!account) return json(401, UNAUTHENTICATED);
    if (typeof orgId === 'string') {
      const file = account.sessions[orgId];
      if (!file) return json(404, NOT_FOUND);
      state.file = file;
      writeState(state);
    }
    return json(200, { accessToken: tokenFor(state) });
  }
  if (path === '/auth/logout') {
    writeState(null);
    return json(200, { ok: true });
  }
  if (path.startsWith('/auth/')) return json(403, READ_ONLY);
  return null;
}

async function serveFile(path: string): Promise<Response | null> {
  const index = await loadIndex();
  const file = index.files[path];
  if (!file) return null;
  const r = await originalFetch(asset(file.path));
  const ext = file.type.includes('pdf') ? 'pdf' : file.type.split('/')[1]?.split(';')[0] ?? 'bin';
  return new Response(await r.blob(), { status: 200, headers: { 'content-type': file.type, 'content-disposition': `attachment; filename="receipt.${ext}"` } });
}

function assistantFallback(question: string) {
  return {
    answer: `This demo can answer the suggested questions using the sample organization’s policy and your sample claims. “${question}” needs the live Reimbursify API, which isn’t connected to this static demo.`,
    suggestions: ['How much can I claim this month?', 'Can I claim my internet bill?', 'When will my pending claims be paid?'],
    sources: [],
  };
}

async function handle(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.slice(url.pathname.indexOf('/api/') + 4);
  const method = req.method.toUpperCase();

  if (path === '/public/features') return json(200, (await loadIndex()).features);
  const authResponse = await handleAuth(path, req);
  if (authResponse) return authResponse;
  if (path.startsWith('/public/')) return json(403, READ_ONLY);

  const ctx = await currentSession(req);
  if (!ctx) return json(401, UNAUTHENTICATED);
  const { session } = ctx;

  if (method === 'POST' && path === '/notifications/read') return json(200, { ok: true });
  if (method === 'POST' && path === '/assistant') {
    const question = String((await readBody(req)).question ?? '').trim();
    await new Promise((ok) => setTimeout(ok, 600));
    return json(200, session.assistant[question.toLowerCase()] ?? assistantFallback(question));
  }
  if (method !== 'GET') return json(403, READ_ONLY);

  if (/\/(file|proof)$|\/attachments\/[^/]+$/.test(path)) {
    return (await serveFile(path)) ?? json(404, { error: { code: 'NOT_FOUND', message: 'This file isn’t included in the demo.' } });
  }
  if (path.startsWith('/exports/') || path.endsWith('.pdf') || path === '/me/export') {
    return json(403, { error: { code: 'DEMO_READ_ONLY', message: 'Exports and PDF downloads need the live Reimbursify API, which isn’t connected to this demo.' } });
  }

  const params = url.searchParams;
  const variant = [...params.entries()].filter(([k]) => VARIANT_PARAMS.has(k) || (k === 'status' && path === '/receipts'));
  const rec = session.responses[keyOf(path, variant)] ?? (variant.length ? session.responses[keyOf(path, [])] : undefined);
  if (!rec) return json(404, NOT_FOUND);

  const body = rec.body as (Item & { items?: Item[] }) | null;
  if (rec.status === 200 && body && Array.isArray(body.items)) return json(200, applyListParams(body as Item & { items: Item[] }, params, path));
  return json(rec.status, rec.body);
}

/** Installs the demo backend. Requests outside `/api/` go to the network as usual. */
export function installDemoBackend() {
  originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const { pathname, origin } = new URL(req.url);
    if (origin !== window.location.origin || !pathname.includes('/api/')) return originalFetch(input, init);
    try {
      return await handle(req);
    } catch (e) {
      console.error('[demo backend]', e);
      return json(500, { error: { code: 'INTERNAL', message: 'The demo couldn’t load this data. Refresh the page and try again.' } });
    }
  };
  void loadIndex();
}
