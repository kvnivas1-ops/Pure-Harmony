// Between Us service worker: makes the app installable. It does not cache anything,
// so every open always loads the latest version from the network.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
