/* Ultraplan's service worker: the app opens offline and fast, without hoarding.
   - Only this site's own files are cached. Supabase, Strava, Garmin and /api answers go straight to the network and
     are never stored: they carry the runner's data and a login.
   - /assets/* have a content hash in the name and never change: cache first, so a slow network does not hold the
     app back. Only the newest ASSET_KEEP files are kept – every deploy adds new names, and the old cache grew forever.
   - Everything else (index.html, sw.js, the manifest, fonts, icons): network first, so a new version is seen at
     once, but after NET_WAIT ms a cached copy is used – a bad connection no longer leaves the runner at a white page.
   - A new cache name drops the old caches on activate. */
const CACHE = "ultraplan-v3";
const ASSET_KEEP = 60;
const NET_WAIT = 4000;
self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => clients.claim()));
});
const put = async (req, res) => {
  if (!res || !res.ok || res.type === "opaque") return;
  const c = await caches.open(CACHE);
  await c.put(req, res);
  const assets = (await c.keys()).filter((r) => new URL(r.url).pathname.startsWith("/assets/"));
  for (const r of assets.slice(0, Math.max(0, assets.length - ASSET_KEEP))) await c.delete(r); // oldest first
};
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return; // the network handles it, nothing is stored
  // The copy for the cache is taken in a handler attached before the page gets the response, and the worker is kept
  // alive with waitUntil from the start, so a late network answer is still stored.
  const fetchAndKeep = () => { const net = fetch(req); e.waitUntil(net.then((res) => put(req, res.clone())).catch(() => {})); return net; };
  if (url.pathname.startsWith("/assets/")) {
    e.respondWith(caches.match(req).then((hit) => hit || fetchAndKeep()));
    return;
  }
  e.respondWith((async () => {
    const net = fetchAndKeep();
    const late = new Promise((resolve) => setTimeout(resolve, NET_WAIT)).then(() => caches.match(req));
    try {
      const first = await Promise.race([net, late]);
      if (first) return first;
      return await net; // nothing cached yet: wait for the network
    } catch {
      return (await caches.match(req)) || (req.mode === "navigate" ? await caches.match("/") : undefined) || Response.error();
    }
  })());
});
