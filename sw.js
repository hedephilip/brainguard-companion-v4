/* BrainGuard Companion — offline shell.
 *
 * Cache-first for the application itself. There are no cross-origin requests in
 * this build, so nothing else is fetched, proxied or cached. No analytics, no
 * telemetry, no remote configuration.
 *
 * The asset list is asserted against the filesystem by tests/sw-manifest.test.mjs,
 * so a renamed module fails the build rather than 404ing for a user offline.
 */

const VERSION = "5.6.0";
const CACHE = `brainguard-${VERSION}`;

const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./src/assets/icon.svg",
  "./src/assets/icon-maskable.svg",
  "./src/styles/tokens.css",
  "./src/styles/app.css",
  "./src/styles/skin-reference.css",
  "./src/styles/print.css",
  "./src/core/crypto.js",
  "./src/core/storage.js",
  "./src/core/version.js",
  "./src/domain/scoring.js",
  "./src/domain/insights.js",
  "./src/domain/plan.js",
  "./src/domain/triage.js",
  "./src/domain/firstaid.js",
  "./src/domain/gamify.js",
  "./src/domain/pictogram.js",
  "./src/domain/care.js",
  "./src/domain/capture.js",
  "./src/domain/consent.js",
  "./src/report/pdf.js",
  "./src/sensors/index.js",
  "./src/ui/i18n.js",
  "./src/ui/components.js",
  "./src/ui/views-core.js",
  "./src/ui/views-check.js",
  "./src/ui/views-clinic.js",
  "./src/ui/views-more.js",
  "./src/ui/views-share.js",
  "./src/ui/views-settings.js",
  "./src/ui/views-tapcheck.js",
  "./src/ui/views-care.js",
  "./src/ui/views-capture.js",
  "./src/ui/camera.js",
  "./src/ui/app.js",
  "./src/ui/theme.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Same-origin only. Anything else is left to the browser (and there is nothing else).
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request, { cache: "no-store" })
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((hit) => hit || caches.match("./index.html"))
      )
  );
});

/* Reminder notifications are raised from the page while it is open; the service
 * worker only renders them. There is no push subscription and no server. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) return client.focus();
      }
      return self.clients.openWindow("./");
    })
  );
});
