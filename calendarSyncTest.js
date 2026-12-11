(() => {
  const key = 'shiftmate-test:calendar-sync:v1';
  const relay = ''; // Set to the isolated HTTPS Worker URL after TEST infrastructure is approved and verified.
  const lifetime = 15 * 60_000;
  const enabledControl = document.getElementById('appleCalendarSync');
  const message = document.getElementById('appleCalendarStatus');
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  let nextRun;
  let polling = false;
  let timer;

  function state() {
    return JSON.parse(localStorage.getItem(key)) || { enabled: false, synced: {} };
  }

  function write(value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function show(text) {
    const saved = state();
    enabledControl.checked = saved.enabled;
    if (!relay) message.textContent = 'The TEST receipt relay is awaiting configuration.';
    else if (!standalone) message.textContent = 'Open ShiftMate TEST from its iPhone Home Screen icon.';
    else {
      const last = saved.lastSuccess ? ' Last verified ' + new Date(saved.lastSuccess).toLocaleString() + '.' : '';
      message.textContent = (text || saved.notice || (saved.pending ? 'Calendar verification pending.' : '')) + last;
    }
  }

  function hex(bytes) {
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  async function mint() {
    const submit = hex(crypto.getRandomValues(new Uint8Array(32)));
    const read = hex(crypto.getRandomValues(new Uint8Array(32)));
    const hashes = await Promise.all([submit, read].map(async token =>
      hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))))
    ));
    nextRun = { submit, read, hashes };
  }

  function snapshot(cycle) {
    const date = new Date(cycle.startDate + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== cycle.startDate) return null;
    const days = [];
    for (let index = 0; index < 14; index++) {
      const day = cycle.days[index];
      const code = typeof day?.code === 'string' ? day.code.trim().toUpperCase() : '';
      days.push({ date: date.toISOString().slice(0, 10), code:
        (day?.entered ?? Boolean(code)) && day.type !== 'Off' && code !== 'RDO' ? code : '' });
      date.setUTCDate(date.getUTCDate() + 1);
    }
    return days;
  }

  function sync(cycle) {
    const saved = state();
    if (!saved.enabled || !relay || !standalone) return;
    const days = snapshot(cycle);
    if (!days) return;
    const fingerprint = JSON.stringify(days.map(day => day.code));
    if (!saved.pending && saved.synced[cycle.startDate] === fingerprint) return;
    if (saved.pending) {
      if (Date.now() < saved.pending.expires + 60_000) {
        void poll();
        return;
      }
      if (!confirm('The last Calendar run could not be confirmed. Check that it has stopped in Shortcuts. Retry only after it has ended.')) return;
    }
    if (!navigator.onLine) return show('Offline. Use Update Pay Cycle when you are back online.');
    if (!nextRun) {
      void mint().catch(reportError);
      return show('Preparing the receipt. Press Update Pay Cycle again.');
    }
    const now = Date.now();
    const { submit, read, hashes } = nextRun;
    nextRun = undefined;
    saved.pending = {
      id: now + '.' + hashes.join('.'), read, cycle: cycle.startDate, fingerprint,
      expires: now + lifetime, generation: saved.generation
    };
    delete saved.synced[cycle.startDate];
    delete saved.notice;
    write(saved);
    show();
    const payload = JSON.stringify({
      environment: 'shiftmate-test-v1', id: saved.pending.id, token: submit, days
    });
    const encode = encodeURIComponent;
    location.href = 'shortcuts://run-shortcut?name=' + encode('ShiftMate TEST Calendar Sync') +
      '&input=text&text=' + encode(payload);
    void mint().catch(reportError);
    schedulePoll();
  }

  function schedulePoll() {
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(() => void poll(), 5000);
  }

  async function poll() {
    if (polling || !relay || !standalone || document.hidden) return;
    const request = state().pending;
    if (!request) return;
    if (Date.now() >= request.expires) return show('Receipt expired. Check Shortcuts before retrying with Update Pay Cycle.');
    polling = true;
    try {
      const response = await fetch(relay + '/read', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: request.id, token: request.read }),
        credentials: 'omit', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) return;
      const result = (await response.json()).state;
      if (result !== 'verified' && result !== 'failed') return;
      const saved = state();
      if (saved.pending?.id !== request.id) return;
      if (result === 'verified') {
        if (saved.generation === request.generation) saved.synced[request.cycle] = request.fingerprint;
        saved.lastSuccess = Date.now();
        delete saved.notice;
      } else {
        saved.notice = 'Calendar sync failed. Use Update Pay Cycle to retry.';
      }
      delete saved.pending;
      write(saved);
      show();
    } catch {
      show('Calendar verification pending. Waiting for the TEST relay.');
    } finally {
      polling = false;
      if (state().pending) schedulePoll();
    }
  }

  function reportError() {
    message.textContent = 'Calendar sync is unavailable on this device.';
  }

  function invalidate() {
    const saved = state();
    saved.generation = (saved.generation || 0) + 1;
    saved.synced = {};
    write(saved);
  }

  enabledControl.addEventListener('change', () => {
    try {
      const saved = state();
      saved.enabled = enabledControl.checked;
      if (saved.enabled) {
        saved.generation = (saved.generation || 0) + 1;
        saved.synced = {};
      }
      write(saved);
      show();
    } catch {
      reportError();
    }
  });
  document.addEventListener('visibilitychange', () => { void poll(); });
  window.addEventListener('pageshow', () => { void poll(); });
  window.ShiftMateCalendarTest = {
    sync(cycle) { try { sync(cycle); } catch { reportError(); } },
    invalidate() { try { invalidate(); } catch { reportError(); } }
  };
  try {
    show();
    if (standalone && relay) void mint().catch(reportError);
  } catch {
    reportError();
  }
})();
