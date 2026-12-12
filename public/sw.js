const CACHE_NAME = "classehub-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((cacheName) => cacheName !== CACHE_NAME)
          .map((cacheName) => caches.delete(cacheName))
      )
    )
  );

  self.clients.claim();
});

self.addEventListener("fetch", () => {
  // MVP: no fem cache agressiva encara.
  // Deixem que la xarxa respongui normalment per evitar dades obsoletes.
});

self.addEventListener("push", (event) => {
  let data = {};

  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      data = {
        title: "ClasseHub",
        body: event.data.text(),
      };
    }
  }

  const title = data.title || "ClasseHub";
  const options = {
    body: data.body || "Tens una novetat a ClasseHub.",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    ...(typeof data.tag === "string" && { tag: data.tag }),
    data: {
      url: classNotificationUrl(data.url),
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

function classNotificationUrl(value) {
  if (typeof value !== "string") return null;

  try {
    const url = new URL(value, self.location.origin);
    if (url.origin === self.location.origin && /^\/classe\/[^/]+\/?$/.test(url.pathname)) {
      return url.href;
    }
  } catch {
    // Un enllaç invàlid es tracta com una notificació sense destinació.
  }

  return null;
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const url = classNotificationUrl(event.notification.data?.url) ||
    classNotificationUrl(self.registration.scope);

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });

    if (url) {
      const target = new URL(url);
      const sameClass = windows.find((client) =>
        new URL(client.url).pathname.replace(/\/$/, "") === target.pathname.replace(/\/$/, "")
      );
      if (sameClass) {
        const windowClient = sameClass.url === url ? sameClass : await sameClass.navigate(url);
        if (windowClient) return windowClient.focus();
      }
      return self.clients.openWindow(url);
    }

    // A legacy notification without a target must not focus another class.
    return self.clients.openWindow("/");
  })());
});
