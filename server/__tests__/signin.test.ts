import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createMmiApp } from '../app.ts';

const JSON_HEADERS = { 'Content-Type': 'application/json' };
const PASSWORD = 'test-only-password';

async function start() {
  const created = createMmiApp({
    dbPath: ':memory:',
    fetchImpl: async () => {
      throw new Error('no network in tests');
    },
  });
  const server = await new Promise<import('node:http').Server>((resolve) => {
    const s = created.app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(base + path, { method: 'POST', headers: { ...JSON_HEADERS, ...headers }, body: JSON.stringify(body) });
  return {
    ...created,
    base,
    post,
    async stop() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      created.close();
    },
  };
}

// Read from the running app, so a route added later is checked without editing this list.
function allApiRoutes(app: unknown): { method: string; path: string }[] {
  const stack = (app as { _router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] } })
    ._router.stack;
  return stack.flatMap(({ route }) =>
    route ? Object.keys(route.methods).map((m) => ({ method: m.toUpperCase(), path: route.path })) : []
  );
}

const OPEN = new Set([
  'GET /api/health',
  'GET /api/auth/status',
  'POST /api/auth/claim',
  'POST /api/auth/login',
  'POST /api/auth/logout',
  'POST /api/webhooks/ingest/:sourceId',
]);

test('every API route except the listed few refuses a visitor who has not signed in', async () => {
  const ctx = await start();
  try {
    const routes = allApiRoutes(ctx.app);
    assert.ok(routes.length >= 18, `only ${routes.length} routes found`);
    for (const { method, path } of routes) {
      if (OPEN.has(`${method} ${path}`)) continue;
      const res = await fetch(ctx.base + path.replace(/:\w+/g, 'x'), {
        method,
        headers: { ...JSON_HEADERS, Authorization: 'Bearer invented-token' },
        body: method === 'GET' ? undefined : '{}',
      });
      assert.equal(res.status, 401, `${method} ${path} is open`);
      assert.deepEqual(Object.keys((await res.json()) as object).sort(), ['code', 'error']);
    }
  } finally {
    await ctx.stop();
  }
});

test('unusual spellings of a protected address stay protected', async () => {
  const ctx = await start();
  try {
    for (const path of ['/API/Workspace/Bootstrap', '/api/workspace/bootstrap/', '/api/auth/../sources', '/api//sources', '/api/health/../sources']) {
      const res = await fetch(ctx.base + path);
      assert.ok([401, 404].includes(res.status), `${path} answered ${res.status}`);
    }
  } finally {
    await ctx.stop();
  }
});

test('signing in opens the workspace and signing out closes it again', async () => {
  const ctx = await start();
  try {
    const claim = await ctx.post('/api/auth/claim', { password: PASSWORD, actorName: 'Test' });
    assert.equal(claim.status, 201);
    const headers = { Authorization: `Bearer ${((await claim.json()) as { token: string }).token}` };
    const url = `${ctx.base}/api/workspace/bootstrap?autoRefresh=0`;
    assert.equal((await fetch(url, { headers })).status, 200);
    await ctx.post('/api/auth/logout', {}, headers);
    assert.equal((await fetch(url, { headers })).status, 401);
  } finally {
    await ctx.stop();
  }
});

test('an expired session is refused', async () => {
  const ctx = await start();
  try {
    ctx.mmiDb.createSession('old-token', 'Test', 'Administrator');
    ctx.mmiDb.db.prepare('UPDATE auth_sessions SET expires_at = ?').run('2020-01-01T00:00:00.000Z');
    const res = await fetch(`${ctx.base}/api/sources`, { headers: { Authorization: 'Bearer old-token' } });
    assert.equal(res.status, 401);
  } finally {
    await ctx.stop();
  }
});

test('a visitor over the internet cannot claim the administrator password', async () => {
  const ctx = await start();
  const before = process.env.NODE_ENV;
  try {
    const body = { password: PASSWORD, actorName: 'Stranger' };
    assert.equal((await ctx.post('/api/auth/claim', body, { 'X-Forwarded-For': '203.0.113.9' })).status, 403);
    process.env.NODE_ENV = 'production';
    assert.equal((await ctx.post('/api/auth/claim', body)).status, 403);
    assert.equal(ctx.mmiDb.getAuthStatus().requiresClaim, true);
  } finally {
    if (before === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = before;
    await ctx.stop();
  }
});

test('password guessing is stopped after eight wrong attempts', async () => {
  const ctx = await start();
  try {
    ctx.mmiDb.claimFirstRunAdmin(PASSWORD);
    for (let i = 0; i < 8; i += 1) {
      const res = await ctx.post('/api/auth/login', { password: `wrong-${i}` }, { 'X-Forwarded-For': `203.0.113.${i}` });
      assert.equal(res.status, 401);
    }
    assert.equal((await ctx.post('/api/auth/login', { password: PASSWORD })).status, 429);
  } finally {
    await ctx.stop();
  }
});
