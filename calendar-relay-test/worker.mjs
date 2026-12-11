const lifetime = 15 * 60_000;
const tokenPattern = /^[a-f0-9]{64}$/;
const identifierPattern = /^(\d{13})\.([a-f0-9]{64})\.([a-f0-9]{64})$/;
const operations = new Set(['claim', 'finish', 'read']);

function reply(status, body) {
  return new Response(body == null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });
}

async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let body = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 512) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
  return JSON.parse(body + decoder.decode());
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const cors = origin === env.PWA_ORIGIN;
    const result = await handle(request, env, origin, cors).catch(() => reply(503));
    if (!cors) return result;
    const headers = new Headers(result.headers);
    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
    headers.set('Vary', 'Origin');
    return new Response(result.body, { status: result.status, headers });
  }
};

async function handle(request, env, origin, cors) {
  const url = new URL(request.url);
  const operation = url.pathname.slice(1);
  if (!operations.has(operation) || url.search) return reply(404);
  if (operation === 'read' ? !cors : origin !== null) return reply(403);
  if (request.method === 'OPTIONS' && cors) return reply(204);
  if (request.method !== 'POST') return reply(405);
  const { success } = await env.RECEIPT_LIMIT.limit({
    key: request.headers.get('CF-Connecting-IP') || 'unknown'
  });
  if (!success) return reply(429);
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return reply(415);
  const body = await readBody(request).catch(() => null);
  const { id, token, result } = body || {};
  if (typeof id !== 'string' || typeof token !== 'string' || !tokenPattern.test(token)) return reply(400);
  if (Object.keys(body).length !== (operation === 'finish' ? 3 : 2)) return reply(400);
  if (operation === 'finish' && result !== 'verified' && result !== 'failed') return reply(400);
  const match = identifierPattern.exec(id);
  if (!match || match[2] === match[3]) return reply(400);
  const created = Number(match[1]);
  if (created > Date.now() + 60_000 || created + lifetime <= Date.now()) return reply(410);
  const expectedHash = match[operation === 'read' ? 3 : 2];
  if (await digest(token) !== expectedHash) return reply(403);
  // Only validated operation metadata goes to the Durable Object.
  return env.RECEIPTS.get(env.RECEIPTS.idFromName(id)).fetch('https://receipt.internal/' + operation, {
    method: 'POST',
    body: JSON.stringify({ expires: created + lifetime, result })
  });
}

export class Receipt {
  constructor(state) {
    this.storage = state.storage;
  }

  async fetch(request) {
    const { expires, result } = await request.json();
    const operation = new URL(request.url).pathname;
    if (expires <= Date.now()) return reply(410);
    return this.storage.transaction(async transaction => {
      const state = await transaction.get('state');
      if (operation === '/read') return reply(200, { state: state || 'waiting' });
      if (operation === '/claim') {
        if (state) return reply(409, { state });
        await transaction.setAlarm(expires);
        await transaction.put('state', 'running');
        return reply(200, { state: 'running' });
      }
      if (state === result) return reply(200, { state });
      if (state !== 'running') return reply(409);
      await transaction.put('state', result);
      return reply(200, { state: result });
    });
  }

  async alarm() {
    await this.storage.deleteAll();
  }
}
