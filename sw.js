// 消息提醒（2026-12-06）：房子推来 Ripple 在聊天里新发的消息，弹一条通知（iOS 规定每次推送都得弹）；点通知打开聊天页。
// 推来的是 {title: 名字, body: 消息, n: 几条, msgs: [{at, text}]}，房子那边是 推送.py。
// msgs 是放得下的全文，太长时只有通知摘要。即使没有全文或缓存不可用，也通知页面同步。
// 没开着的，点通知打开时聊天页从这里取，不用等 GitHub。不拦网络请求，所以新版装好就接手（skipWaiting）。
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
const windows = () => clients.matchAll({ type: 'window', includeUncontrolled: true });
let saving = Promise.resolve();
function cachePush(msgs) {
  saving = saving.then(async () => {
    const c = await caches.open('chat');
    const old = await c.match('pushed').then(r => r ? r.json() : []);
    await c.put('pushed', new Response(JSON.stringify([...old, ...msgs].slice(-20))));
  }).catch(() => {});  // 缓存写不进去时，前台仍可直接取 GitHub
  return saving;
}
self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  const title = (d.title || 'Ripple') + (d.n > 1 ? `（${d.n} 条）` : '');
  const pushed = Array.isArray(d.msgs) ? d.msgs : [];
  const notice = self.registration.showNotification(title, { body: d.body || '', tag: 'chat', renotify: true, icon: 'icon-180.png' });
  const notifyPages = notice.finally(async () => {
    for (const w of await windows()) w.postMessage({ syncChat: true, pushed });
  });
  e.waitUntil(Promise.all([notifyPages, pushed.length ? cachePush(pushed) : null]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(windows().then(async cs => {
    if (!cs.length) return clients.openWindow('./');
    const page = cs.find(w => w.visibilityState === 'visible') || cs[0];
    await page.focus();
    page.postMessage({ syncChat: true, pushed: [] });
  }));
});
