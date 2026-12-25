/* Vista service worker: shows push notices and opens their page. No fetch handler, no caching,
   no API calls (plan 28c 6.6). Plain JavaScript: it is served as is from /sw.js. */

const FALLBACK_LINK = "/dashboard";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

function safeLink(link) {
  return typeof link === "string" &&
    link.startsWith("/") &&
    !link.startsWith("//") &&
    !/[\\\u0000-\u001f]/.test(link)
    ? link
    : FALLBACK_LINK;
}

/** Safari and other WebKit browsers must show a notice for every push, or they may cancel it. */
function isWebKit() {
  const ua = self.navigator.userAgent;
  return /AppleWebKit/.test(ua) && !/Chrome\/|Chromium\/|Edg\/|OPR\/|Firefox\//.test(ua);
}

function parse(event) {
  if (!event.data) return null;
  try {
    const message = event.data.json();
    if (!message || message.v !== 1 || typeof message.title !== "string") return null;
    return message;
  } catch {
    return null;
  }
}

self.addEventListener("push", (event) => {
  const message = parse(event);
  if (!message) return;
  event.waitUntil(
    (async () => {
      if (!isWebKit()) {
        const windows = await self.clients.matchAll({
          type: "window",
          includeUncontrolled: true,
        });
        // The in-app pop-up already shows it.
        if (windows.some((client) => client.focused)) return;
      }
      await self.registration.showNotification(message.title, {
        body: typeof message.body === "string" ? message.body : "",
        tag: typeof message.id === "string" ? message.id : undefined,
        icon: "/icons/icon-192.png",
        data: { link: safeLink(message.link) },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = safeLink(event.notification.data && event.notification.data.link);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const open = windows.find((client) => "focus" in client);
      if (open) {
        await open.focus();
        if ("navigate" in open) {
          try {
            await open.navigate(link);
            return;
          } catch {
            // An uncontrolled window cannot be navigated: ask the page to do it.
          }
        }
        open.postMessage({ type: "open", link });
        return;
      }
      await self.clients.openWindow(link);
    })(),
  );
});
