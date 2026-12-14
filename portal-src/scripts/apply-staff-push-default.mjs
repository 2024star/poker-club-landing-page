import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {startStaffQueuePush, staffQueueNotifications} from './staff-push-default.mjs';
const root = new URL('../../', import.meta.url);
const staff = new URL('stafi/index.html', root);
const html = await readFile(staff, 'utf8');
const asset = html.match(/src="(\/regjister\/assets\/index-[^"]+\.js)"/)[1];
const original = await readFile(new URL(asset.slice(1), root), 'utf8');
const start = original.indexOf('function ic(){let e=qs()');
const end = original.indexOf('var ac=', start);
if (start < 0 || end < start) throw Error('Production component changed; inspect before applying');
const component = staffQueueNotifications.toString().replace('function staffQueueNotifications()', 'function ic()');
const updated = original.slice(0, start) + startStaffQueuePush.toString() + '\n' + component + '\n' + original.slice(end);
const next = '/regjister/assets/index-' + createHash('sha256').update(updated).digest('hex').slice(0, 10) + '.js';
await writeFile(new URL(next.slice(1), root), updated);
for (const path of ['stafi/index.html', 'regjister/index.html']) {
  const file = new URL(path, root);
  const page = await readFile(file, 'utf8');
  if (!page.includes(asset)) throw Error('Portal entry points diverged');
  await writeFile(file, page.replace(asset, next));
}
console.log(next);
