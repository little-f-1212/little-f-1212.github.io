// 消息提醒（2026-12-06）：房子推来 Ripple 在聊天里新发的消息，弹一条通知（iOS 规定每次推送都得弹）；点通知打开聊天页。
// 推来的是 {title: 名字, body: 消息, n: 几条, msgs: [{at, text}]}，房子那边是 推送.py。
// 2026-12-07：msgs 是这几条的全文（太长的不带）。存一份在 Cache API 的 chat/pushed（最多 20 条），开着的聊天页马上收到；
// 没开着的，点通知打开时聊天页从这里取，不用等 GitHub。不拦网络请求，所以新版装好就接手（skipWaiting）。
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(clients.claim()));
self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  const title = (d.title || 'Ripple') + (d.n > 1 ? `（${d.n} 条）` : '');
  e.waitUntil((async () => {
    await self.registration.showNotification(title, { body: d.body || '', tag: 'chat', renotify: true, icon: 'icon-180.png' });
    if (!d.msgs?.length) return;
    const c = await caches.open('chat'), old = await c.match('pushed').then((r) => (r ? r.json() : []));
    await c.put('pushed', new Response(JSON.stringify([...old, ...d.msgs].slice(-20))));
    for (const w of await clients.matchAll({ type: 'window', includeUncontrolled: true })) w.postMessage({ pushed: d.msgs });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((cs) => (cs.length ? cs[0].focus() : clients.openWindow('./'))));
});
