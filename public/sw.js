// QuickShare Service Worker for OS Notification Delivery & Deep-Linking

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const data = (notification && notification.data) || {};
  const transferId = data.transferId ? String(data.transferId) : '';
  notification.close();

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.postMessage({
              type: 'quickshare:open-received',
              transferId,
            });
            return client.focus();
          }
        }
        const targetUrl = transferId
          ? `/?received=${encodeURIComponent(transferId)}`
          : '/?received=latest';
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
