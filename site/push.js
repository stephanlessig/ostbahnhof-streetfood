// Zeigt Mitteilungen zum Bestellstatus, auch wenn die Seite geschlossen ist. Speichert nichts.
// Getrennt von sw.js, damit Mitteilungen nicht ungefragt die Nutzung ohne Netz einschalten.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('push', (e) => {
  const d = e.data?.json() ?? {};
  e.waitUntil(self.registration.showNotification(d.titel ?? 'Ostbahnhof Streetfood', { body: d.text, tag: d.tag, renotify: Boolean(d.tag), icon: 'logo/symbol-192.png', data: d.code }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  if (!/^[0-9a-f]{32}$/.test(e.notification.data ?? '')) return;
  const url = new URL(`./#/bestellung/${e.notification.data}`, self.location.href).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((alle) => {
    const offen = alle.find((c) => c.url === url);
    return offen ? offen.focus() : self.clients.openWindow(url);
  }));
});
