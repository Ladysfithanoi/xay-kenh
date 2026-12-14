// Service worker: nhận thông báo đẩy (nhắc giờ họp, thông báo của admin) và mở đúng trang khi bấm
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "Xây kênh · Ladysfit", {
    body: d.body || "",
    icon: "assets/icon-192.png",
    badge: "assets/badge-96.png",
    tag: d.tag,
    renotify: !!d.tag,
    requireInteraction: !!d.sticky,
    vibrate: [200, 100, 200],
    data: { url: d.url || "./" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || "./", self.registration.scope).href;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope)) {
        try { await c.navigate(url); } catch { /* trang chưa do SW quản lý */ }
        return c.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
