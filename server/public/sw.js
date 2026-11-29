self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    try {
      const data = event.data ? event.data.json() : {};

      await self.registration.showNotification("NEXUS", {
        body: "You have a new message",
        icon: "/icon.svg",
        badge: "/icon.svg",
        tag: data.conversationId
          ? `nexus-${data.conversationId}`
          : "nexus-message",
        renotify: true,
        data: {
          conversationId: data.conversationId || null
        }
      });

      await self.registration.active.postMessage({
        type: "NEXUS_PUSH_RECEIVED"
      });
    } catch (error) {
      console.error("NEXUS push event error:", error);
    }
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const conversationId = event.notification.data?.conversationId;
  const targetUrl = new URL("/", self.location.origin);

  if (conversationId) {
    targetUrl.searchParams.set("conversation", conversationId);
  }

  event.waitUntil(
    clients.matchAll({
      type: "window",
      includeUncontrolled: true
    }).then(async (windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin)) {
          await client.navigate(targetUrl.href);
          return client.focus();
        }
      }

      return clients.openWindow(targetUrl.href);
    })
  );
});
