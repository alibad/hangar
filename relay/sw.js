self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  let notice;
  try { notice = event.data.json(); } catch {}
  event.waitUntil(self.registration.showNotification(notice?.title || "Hangar", {
    body: notice?.body || "Open Hangar to check Activity.",
    icon: "/icons/icon-192.png",
    tag: notice?.tag,
    data: { page: notice?.page === "reels" ? "reels" : "activity" },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const reels = event.notification.data?.page === "reels";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const path = self.registration.scope ? new URL(self.registration.scope).pathname : "/mobile";
    const mobile = windows.find(w => new URL(w.url).pathname === path);
    if (!mobile) return self.clients.openWindow(path + (reels ? "#reels" : ""));
    await mobile.focus();
    mobile.postMessage(reels ? "hangar-reels" : "hangar-activity");
  })());
});
