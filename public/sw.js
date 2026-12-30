// Online racing requires fresh HTML. Never cache accounts, game data or API responses.
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (
    request.method === "GET" &&
    request.mode === "navigate" &&
    new URL(request.url).origin === self.location.origin
  )
    event.respondWith(fetch(request, { cache: "no-store" }));
});
