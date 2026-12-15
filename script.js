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
