// 消息提醒（2026-12-06）：房子推来 Ripple 在聊天里新发的消息，弹一条通知（iOS 规定每次推送都得弹）；点通知打开聊天页。
// 推来的是 {title: 名字, body: 消息, n: 几条}，房子那边是 推送.py。
self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  const title = (d.title || 'Ripple') + (d.n > 1 ? `（${d.n} 条）` : '');
  e.waitUntil(self.registration.showNotification(title, { body: d.body || '', tag: 'chat', renotify: true, icon: 'icon-180.png' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((cs) => (cs.length ? cs[0].focus() : clients.openWindow('./'))));
});
