// The published portal contains newer features than portal-src/src. Apply this
// bounded component update to the current production bundle without rebuilding
// the older portal source. Keep lifecycle logic independently testable.
export function startStaffQueuePush(d) {
  if (!d.supported()) return () => {};
  let stopped = false, busy = false, active = false, asked = false, context;
  const status = text => { if (!stopped) d.status(text); };
  async function enable(permission) {
    if (stopped || busy || active) return;
    busy = true;
    try {
      const allowed = await permission;
      if (stopped) return;
      if (allowed !== 'granted') {
        status(allowed === 'denied' ? 'Telefoni i ka bllokuar njoftimet. Lejoji te cilësimet e telefonit për MERKUR Stafi.' : 'Njoftimet janë aktive si parazgjedhje. Telefoni kërkon lejen e parë.');
        return;
      }
      status('Duke lidhur njoftimet…');
      context ||= await d.prepare();
      if (stopped) return;
      const subscription = await context.reg.pushManager.getSubscription() ||
        await context.reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: d.key(context.key)});
      if (stopped) return;
      await d.bind(context.reg, context.owner);
      if (stopped) return;
      await d.register(subscription.toJSON());
      if (stopped) return;
      active = true;
      status('Njoftimet e radhës janë aktive automatikisht në këtë pajisje.');
    } catch {
      status('Njoftimet nuk u lidhën. Aplikacioni do të provojë përsëri kur të kthehesh.');
    } finally { busy = false; }
  }
  function refresh() {
    if (stopped) return;
    if (d.permission() === 'granted') void enable('granted');
    else {
      active = false;
      status(d.permission() === 'denied' ? 'Telefoni i ka bllokuar njoftimet. Lejoji te cilësimet e telefonit për MERKUR Stafi.' : 'Njoftimet janë aktive si parazgjedhje. Telefoni kërkon lejen e parë.');
    }
  }
  function gesture(event) {
    if (!event.isTrusted || stopped || busy || active) return;
    if (d.permission() === 'granted') { void enable('granted'); return; }
    if (d.permission() !== 'default' || asked || d.asked()) return;
    asked = true;
    d.markAsked();
    // Invoke synchronously inside a trusted gesture; do not lose user activation
    // to asynchronous registration/config fetches before the native prompt.
    try { void enable(d.requestPermission()); } catch { refresh(); }
  }
  d.document.addEventListener('click', gesture, true);
  d.document.addEventListener('keydown', gesture, true);
  d.window.addEventListener('focus', refresh);
  const visible = () => { if (d.document.visibilityState === 'visible') refresh(); };
  d.document.addEventListener('visibilitychange', visible);
  refresh();
  return () => {
    stopped = true;
    d.document.removeEventListener('click', gesture, true);
    d.document.removeEventListener('keydown', gesture, true);
    d.window.removeEventListener('focus', refresh);
    d.document.removeEventListener('visibilitychange', visible);
  };
}

export function staffQueueNotifications() {
  const supported = qs();
  const [status, setStatus] = T.useState('Duke lidhur njoftimet…');
  T.useEffect(() => startStaffQueuePush({
    supported: qs, permission: () => Notification.permission,
    requestPermission: () => Notification.requestPermission(),
    asked: () => { try { return sessionStorage.getItem('merkur-staff-push-permission-asked') === '1'; } catch { return false; } },
    markAsked: () => { try { sessionStorage.setItem('merkur-staff-push-permission-asked', '1'); } catch {} },
    prepare: async () => {
      const [config, reg] = await Promise.all([Gs('config'), Js()]);
      return {...config, reg};
    },
    key: Qs, bind: Ys, register: subscription => Gs('register', subscription),
    document, window, status: setStatus
  }), [supported]);
  return G.jsxs('section', {className: 'panel staff-queue-notifications', children: [
    G.jsx('h3', {children: 'Njoftimet e radhës'}),
    G.jsx('p', {className: 'form-note', children: 'Njoftim automatik me emrin e çdo lojtari që shtohet në pritje.'}),
    G.jsx('p', {className: 'form-note', role: 'status', children: supported ? status : 'Në iPhone hape MERKUR Stafi nga Home Screen. Kjo pajisje duhet të mbështesë njoftimet push.'})
  ]});
}
