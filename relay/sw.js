/* The app's own page and code only. Nothing from the Mac is ever stored here. */
const shell = "hangar-shell-v1";
const assets = self.registration.scope?.endsWith("/go") ? ["/go", "/go/app.js", "/go/app.css", "/icons/icon-192.png"] : ["/mobile", "/app.js", "/app.css", "/icons/icon-192.png"];

self.addEventListener("install", event => event.waitUntil((async () => {
  const cache = await caches.open(shell);
  await Promise.allSettled(assets.map(path => cache.add(new Request(path, { cache: "reload" }))));
  await self.skipWaiting();
})()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin || !assets.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(shell);
    try {
      const fresh = await fetch(event.request, { signal: AbortSignal.timeout(6000) });
      if (fresh.ok && !fresh.redirected) event.waitUntil(cache.put(url.pathname, fresh.clone()));
      return fresh;
    } catch { return await cache.match(url.pathname) || Response.error(); }
  })());
});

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
