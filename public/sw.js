/*
 * LabLedger service worker: notifications only.
 * It has no fetch handler and caches nothing, so it can never serve a stale page.
 * Clicking a notification focuses an open LabLedger tab (or opens one) at its link.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/student", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const same = tabs.find((t) => new URL(t.url).origin === self.location.origin);
      if (same) {
        await same.focus();
        return same.navigate(url);
      }
      return self.clients.openWindow(url);
    })(),
  );
});
