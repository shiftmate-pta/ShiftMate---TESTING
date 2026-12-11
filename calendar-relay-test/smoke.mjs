import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const target = new URL(process.argv[2]);
assert.ok(
  (target.protocol === 'https:' && target.hostname.startsWith('shiftmate-test-calendar-receipts.') && target.hostname.endsWith('.workers.dev')) ||
  (target.protocol === 'http:' && target.hostname === '127.0.0.1'),
  'Use the dedicated ShiftMate TEST Worker or local Wrangler.'
);
const origin = 'https://shiftmate-pta.github.io';
const lifetime = 900_000;
const hash = value => createHash('sha256').update(value).digest('hex');

function run(created = Date.now()) {
  const submit = randomBytes(32).toString('hex');
  const read = randomBytes(32).toString('hex');
  const id = [created, hash(submit), hash(read)].join('.');
  return { submit: { id, token: submit }, read: { id, token: read } };
}

function send(operation, body, requestOrigin = operation === 'read' ? origin : '') {
  return fetch(new URL('/' + operation, target), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(requestOrigin && { Origin: requestOrigin }) },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000)
  });
}

const request = run();
const receipt = () => send('read', request.read);
const preflight = await fetch(new URL('/read', target), {
  method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'POST' }
});
assert.equal(preflight.status, 204, 'PWA preflight');
assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
assert.deepEqual(await (await receipt()).json(), { state: 'waiting' });
assert.equal((await send('claim', request.read)).status, 403, 'read credential cannot claim');
assert.equal((await send('read', request.submit)).status, 403, 'submit credential cannot read');
assert.equal((await send('read', request.read, 'https://example.invalid')).status, 403, 'foreign origin');
assert.equal((await send('claim', { ...request.submit, unexpected: 'synthetic' })).status, 400, 'unknown field');
assert.equal((await send('finish', { ...request.submit, result: 'verified' })).status, 409, 'finish before claim');
const claims = await Promise.all([send('claim', request.submit), send('claim', request.submit)]);
assert.deepEqual(claims.map(response => response.status).sort(), [200, 409], 'concurrent replay');
assert.deepEqual(await (await receipt()).json(), { state: 'running' });
assert.equal((await send('finish', { ...request.submit, result: 'verified' })).status, 200);
assert.equal((await send('finish', { ...request.submit, result: 'verified' })).status, 200, 'idempotent finish');
assert.equal((await send('finish', { ...request.submit, result: 'failed' })).status, 409, 'conflicting finish');
const verified = await receipt();
assert.equal(verified.headers.get('cache-control'), 'no-store');
assert.deepEqual(await verified.json(), { state: 'verified' });
// Use the server's clock for the near-expiry fixture. The CLI host may be a few seconds ahead or behind.
const serverTime = Date.parse(verified.headers.get('date') || '');
const expiring = run((Number.isFinite(serverTime) ? serverTime : Date.now()) - lifetime + 12_000);
assert.equal((await send('claim', expiring.submit)).status, 200, 'claim before expiry');
await delay(12_500);
assert.equal((await send('read', expiring.read)).status, 410, 'read after expiry');
assert.equal((await send('claim', expiring.submit)).status, 410, 'claim after expiry');
console.log('Synthetic claim, concurrent replay, scoped access, receipt retrieval and expiry passed.');
