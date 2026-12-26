(() => {
  'use strict';
  const TIME_ZONE = 'Europe/Tirane';
  const year = new Intl.DateTimeFormat('en', { timeZone: TIME_ZONE, year: 'numeric' }).format(new Date());
  document.getElementById('year').textContent = year;

  const link = document.getElementById('registration-link');
  if (!link) return;
  let requestId = 0;
  let controller;
  let expiry;
  const hide = () => {
    requestId += 1;
    controller?.abort();
    clearTimeout(expiry);
    link.hidden = true;
  };
  const check = async () => {
    hide();
    if (navigator.onLine === false || document.visibilityState === 'hidden') return;
    const config = window.APC_CONFIG;
    if (!config?.registrationEnabled || !config.supabaseUrl || !config.supabasePublicKey) return;
    const current = requestId;
    const pending = new AbortController();
    controller = pending;
    const timeout = setTimeout(() => pending.abort(), 5000);
    try {
      const response = await fetch(config.supabaseUrl + '/rest/v1/rpc/apc_registration_network_allowed', {
        method: 'POST',
        headers: { apikey: config.supabasePublicKey, 'Content-Type': 'application/json' },
        body: '{}',
        cache: 'no-store',
        credentials: 'omit',
        signal: pending.signal
      });
      const allowed = response.ok && (await response.json()) === true;
      if (current !== requestId || pending.signal.aborted) return;
      if (allowed && navigator.onLine !== false && document.visibilityState !== 'hidden') {
        link.hidden = false;
        expiry = setTimeout(hide, 10000);
      }
    } catch {
      if (current === requestId) link.hidden = true;
    } finally {
      clearTimeout(timeout);
    }
  };
  window.addEventListener('offline', hide);
  window.addEventListener('online', check);
  window.addEventListener('focus', check);
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hide();
    else void check();
  });
  navigator.connection?.addEventListener('change', check);
  setInterval(check, 8000);
  void check();
})();


(() => {
  'use strict';
  const body = document.getElementById('events-body');
  const table = document.getElementById('events-table');
  const status = document.getElementById('calendar-status');
  const retry = document.getElementById('calendar-retry');
  if (!body || !table || !status || !retry) return;

  const fmt = options => new Intl.DateTimeFormat('sq-AL', { timeZone: 'Europe/Tirane', ...options });
  const date = fmt({ day: 'numeric', month: 'long', year: 'numeric' });
  const weekday = fmt({ weekday: 'long' });
  const hour = fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  let active, timer, last = null;

  function message(text, failed = false) {
    last = null;
    body.replaceChildren();
    table.hidden = true;
    status.hidden = false;
    status.textContent = text;
    retry.hidden = !failed;
  }

  function element(tag, content) {
    const node = document.createElement(tag);
    node.textContent = content;
    return node;
  }

  function cell(label, ...values) {
    const node = document.createElement('td');
    node.setAttribute('data-label', label);
    node.append(...values);
    return node;
  }

  function row(event) {
    const start = new Date(event.starts_at);
    const time = element('time', hour.format(start));
    time.dateTime = start.toISOString();
    const tr = document.createElement('tr');
    tr.append(
      cell('Data', element('strong', date.format(start)), element('span', weekday.format(start))),
      cell('Ora', time),
      cell('Turneu', element('strong', event.title))
    );
    return tr;
  }

  function render(events) {
    if (!Array.isArray(events)) throw Error('Invalid calendar');
    if (!events.length) {
      message('Nuk ka turne të planifikuara për momentin.');
      return;
    }
    const key = JSON.stringify(events);
    if (key === last) return;
    body.replaceChildren(...events.map(row));
    last = key;
    retry.hidden = true;
    status.hidden = true;
    table.hidden = false;
  }

  function pause() {
    clearTimeout(timer);
    active?.abort();
    active = null;
  }

  async function refresh() {
    if (document.visibilityState === 'hidden' || active) return;
    clearTimeout(timer);
    const request = new AbortController();
    active = request;
    const timeout = setTimeout(() => request.abort(), 8000);
    retry.disabled = true;
    try {
      const config = window.APC_CONFIG;
      const response = await fetch(config.supabaseUrl + '/rest/v1/rpc/apc_public_tournament_calendar', {
        method: 'POST', credentials: 'omit', cache: 'no-store', signal: request.signal,
        headers: { apikey: config.supabasePublicKey, 'Content-Type': 'application/json' },
        body: '{}'
      });
      if (!response.ok) throw Error('Calendar unavailable');
      const events = await response.json();
      if (active === request) render(events);
    } catch {
      if (active === request) message('Kalendari nuk u ngarkua. Provo përsëri.', true);
    } finally {
      clearTimeout(timeout);
      if (active === request) {
        active = null;
        retry.disabled = false;
        timer = setTimeout(refresh, 30000);
      }
    }
  }

  retry.addEventListener('click', refresh);
  window.addEventListener('focus', refresh);
  window.addEventListener('online', refresh);
  window.addEventListener('offline', () => {
    pause();
    message('Nuk ka lidhje interneti. Kalendari do të rifreskohet kur të rilidhesh.', true);
    retry.disabled = false;
  });
  window.addEventListener('pagehide', pause);
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') pause();
    else void refresh();
  });
  void refresh();
})();
