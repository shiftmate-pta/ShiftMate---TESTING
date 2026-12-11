const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomBytes } = require('node:crypto');

test('relay scopes credentials, blocks replay, and expires opaque receipts', async () => {
  const { default: worker, Receipt } = await import('../calendar-relay-test/worker.mjs');
  const origin = 'https://shiftmate-pta.github.io';
  const submit = randomBytes(32).toString('hex');
  const read = randomBytes(32).toString('hex');
  const hash = token => createHash('sha256').update(token).digest('hex');
  const id = [Date.now(), hash(submit), hash(read)].join('.');
  const records = new Map();
  let alarm;
  let allowRate = true;
  let transactionQueue = Promise.resolve();
  const receipt = new Receipt({ storage: {
    transaction(callback) {
      const task = transactionQueue.then(() => callback({
        get: key => records.get(key),
        put: (key, value) => records.set(key, value),
        setAlarm: time => { alarm = time; }
      }));
      transactionQueue = task;
      return task;
    },
    deleteAll: () => records.clear()
  } });
  const env = {
    PWA_ORIGIN: origin,
    RECEIPT_LIMIT: { limit: async () => ({ success: allowRate }) },
    RECEIPTS: {
      idFromName: name => name,
      get: () => ({ fetch: (url, init) => receipt.fetch(new Request(url, init)) })
    }
  };
  const send = (op, body, from = op === 'read' ? origin : null) => worker.fetch(
    new Request('https://test.invalid/' + op, {
      method: 'POST', body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', ...(from ? { Origin: from } : {}) }
    }), env
  );
  const submitBody = { id, token: submit };
  const readBody = { id, token: read };
  assert.deepEqual(await (await send('read', readBody)).json(), { state: 'waiting' });
  assert.equal((await send('read', submitBody)).status, 403);
  assert.equal((await send('claim', readBody)).status, 403);
  assert.equal((await send('read', readBody, 'https://other.invalid')).status, 403);
  assert.equal((await send('claim', { ...submitBody, code: 'SYNTHETIC' })).status, 400);
  assert.equal((await send('finish', { ...submitBody, result: 'verified' })).status, 409);
  const claims = await Promise.all([send('claim', submitBody), send('claim', submitBody)]);
  assert.deepEqual(claims.map(item => item.status).sort(), [200, 409]);
  assert.equal(alarm, Number(id.split('.')[0]) + 900_000);
  assert.deepEqual(await (await send('read', readBody)).json(), { state: 'running' });
  assert.equal((await send('finish', { ...submitBody, result: 'verified' })).status, 200);
  assert.equal((await send('finish', { ...submitBody, result: 'verified' })).status, 200);
  assert.equal((await send('finish', { ...submitBody, result: 'failed' })).status, 409);
  const confirmed = await send('read', readBody);
  assert.equal(confirmed.headers.get('access-control-allow-origin'), origin);
  assert.equal(confirmed.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await confirmed.json(), { state: 'verified' });
  assert.deepEqual([...records], [['state', 'verified']]);
  assert.equal((await send('claim', { ...submitBody, id: id.replace(/^\d+/, Date.now() - 901_000) })).status, 410);
  allowRate = false;
  assert.equal((await send('read', readBody)).status, 429);
  await receipt.alarm();
  assert.equal(records.size, 0);
});
