// Presentation only: keep React's existing text nodes and all stored timestamps.
export function durationLabel(value) {
  const minutes = Math.max(0, Math.floor(value));
  return minutes >= 60 ? Math.floor(minutes / 60) + ' orë ' + minutes % 60 : String(minutes);
}
export function seatedClock(value) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return null;
  return new Date(value).toLocaleString('sq-AL', {
    timeZone: 'Europe/Tirane', day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
}
export function updateSeatedTimes(root) {
  for (const span of root.querySelectorAll('.seated-elapsed')) {
    const node = Array.from(span.childNodes).find(n => n.nodeType === 3 && /^\d+( min nga ulja)?$/.test(n.data));
    if (node?.nodeType !== 3) continue;
    const match = node.data.match(/^(\d+)( min nga ulja)?$/);
    if (!match) continue;
    const value = durationLabel(Number(match[1])) + (match[2] || '');
    if (value !== node.data) node.data = value;
  }
  for (const time of root.querySelectorAll('time.seated-time[datetime]')) {
    const node = Array.from(time.childNodes).find(n => n.nodeType === 3), value = seatedClock(time.getAttribute('datetime'));
    if (node?.nodeType === 3 && value && node.data !== value) node.data = value;
  }
}
if (typeof document !== 'undefined') {
  let queued = false;
  const refresh = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; updateSeatedTimes(document); });
  };
  new MutationObserver(refresh).observe(document.documentElement, {
    childList: true, subtree: true, characterData: true, attributes: true,
    attributeFilter: ['datetime']
  });
  refresh();
}
