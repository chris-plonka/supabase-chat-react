// public/sw.js
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Odbieranie powiadomienia Push w tle (gdy aplikacja jest zamknięta)
self.addEventListener("push", (event) => {
  if (!event.data) return;

  const payload = event.data.json();
  const title = payload.title || "Nowa wiadomość";
  const body = payload.body || "Masz nową wiadomość na czacie";
  const unreadCount = Number(payload.unreadCount) || 1;
  const targetUrl = payload.url || "/chat";

  // 1. Aktualizacja czerwonej kropki / licznika na ikonie aplikacji na telefonie i pulpicie
  const badgePromise =
    self.navigator && "setAppBadge" in self.navigator
      ? self.navigator.setAppBadge(unreadCount).catch(() => {})
      : Promise.resolve();

  // 2. Wyświetlenie powiadomienia systemowego (wymagane przez Androida i iOS)
  const notificationPromise = self.registration.showNotification(title, {
    body,
    icon: "/favicon/android-chrome-192x192.png",
    badge: "/favicon/favicon-32x32.png",
    tag: payload.roomId || "chat-message",
    renotify: true,
    data: { url: targetUrl },
  });

  event.waitUntil(Promise.all([badgePromise, notificationPromise]));
});

// Otwarcie aplikacji po kliknięciu w powiadomienie
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/chat";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url.includes(targetUrl) && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
