const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');

test('PWA launches only from saved calendar changes and commits only a matching receipt', async () => {
  const endpoint = 'https://relay.invalid';
  const script = readFileSync(path.join(__dirname, '../calendarSyncTest.js'), 'utf8')
    .replace(/const relay = '[^']*'/, "const relay = '" + endpoint + "'");
  const store = new Map();
  const elements = new Map();
  const events = new Map();
  const calls = [];
  const digests = [];
  const location = { href: 'https://shiftmate-pta.github.io/ShiftMate---TESTING/' };
  const navigator = { standalone: true, onLine: true };
  const window = { addEventListener: (name, fn) => events.set(name, fn) };
  let outcome = 'waiting';
  runInNewContext(script, {
    URL, navigator, location, window, TextEncoder, AbortSignal,
    crypto: {
      getRandomValues: bytes => crypto.getRandomValues(bytes),
      subtle: { digest(...args) {
        const promise = crypto.subtle.digest(...args);
        digests.push(promise);
        return promise;
      } }
    },
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
    document: {
      hidden: false, addEventListener: (name, fn) => events.set(name, fn),
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, { addEventListener: (name, fn) => events.set(id, fn) });
        return elements.get(id);
      }
    },
    setTimeout: () => 0, clearTimeout() {},
    fetch: async (url, options) => {
      calls.push([url, JSON.parse(options.body)]);
      return { ok: true, json: async () => ({ state: outcome }) };
    }
  });
  const cycle = { startDate: '2026-12-31', days: [
    { code: ' a/l ', entered: true }, { code: 'RDO' }, { code: 'SYNTHETIC', entered: false },
    { code: 'OFF', type: 'Off' }, { partner: 'Example' }
  ] };
  const sync = window.ShiftMateCalendarTest.sync;
  async function tick() {
    await Promise.all(digests);
    await new Promise(resolve => setImmediate(resolve));
  }
  const status = () => JSON.parse([...store.values()][0]);
  sync(cycle);
  assert.ok(location.href.startsWith('https:'));
  elements.get('appleCalendarSync').checked = true;
  events.get('appleCalendarSync')();
  await tick();
  navigator.onLine = false;
  sync(cycle);
  assert.equal(status().pending, undefined);
  navigator.onLine = true;
  sync(cycle);
  const launch = location.href;
  const payload = JSON.parse(new URL(launch).searchParams.get('text'));
  assert.equal(payload.environment, 'shiftmate-test-v1');
  assert.equal(new URL(launch).searchParams.get('name'), 'ShiftMate.TEST.Calendar.Sync');
  assert.equal(payload.days.length, 14);
  assert.equal(JSON.stringify(payload.days.slice(0, 2)), '[{"date":"2026-12-31","code":"A/L"},{"date":"2027-01-01","code":""}]');
  assert.ok(payload.days.slice(1).every(day => day.code === ''));
  const originalRun = status().pending.id;
  sync(cycle);
  await tick();
  assert.equal(location.href, launch);
  assert.equal(status().pending.id, originalRun);
  assert.equal(status().lastSuccess, undefined);
  outcome = 'verified';
  events.get('visibilitychange')();
  await tick();
  assert.equal(status().pending, undefined);
  assert.ok(status().lastSuccess);
  assert.deepEqual(Object.keys(calls[0][1]).sort(), ['id', 'token']);
  assert.equal(calls[0][0], endpoint + '/read');
  assert.notEqual(calls[0][1].token, payload.token);
  sync({ ...cycle, notes: 'payroll only' });
  assert.equal(location.href, launch);
  sync({ ...cycle, days: [{ code: 'S/L' }] });
  assert.notEqual(status().pending.id, originalRun);
  outcome = 'failed';
  events.get('pageshow')();
  await tick();
  assert.equal(status().pending, undefined);
  assert.match(status().notice, /failed/);
  sync(cycle);
  assert.ok(status().pending);
  window.ShiftMateCalendarTest.invalidate();
  outcome = 'verified';
  events.get('pageshow')();
  await tick();
  assert.deepEqual(status().synced, {});
});
