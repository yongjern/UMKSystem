const CACHE_NAME = "my-umk-v3";
const APP_SHELL = ["/", "/dashboard", "/planner", "/countdown", "/logo.svg", "/manifest.webmanifest"];

self.addEventListener("push", (event) => {
  const reminder = event.data?.json();
  event.waitUntil(self.registration.showNotification(reminder?.title || "Countdown", {
    body: "Open your UMK countdown",
    icon: "/logo.svg",
    tag: `countdown-${reminder?.id}`,
    data: { url: "/countdown" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  if (event.notification.data?.url !== "/countdown") return;
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const url = new URL("/countdown", self.location.origin).href;
    const existing = windows.find((client) => client.url === url);
    return existing ? existing.focus() : self.clients.openWindow(url);
  }));
});

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== self.location.origin) return;
  if (new URL(event.request.url).pathname.startsWith("/api/")) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(event.request, response.clone()));
        return response;
      })
      .catch(() => caches.match(event.request).then((response) => response || caches.match("/dashboard"))),
  );
});
