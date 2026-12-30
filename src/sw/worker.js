// The service worker (DESIGN.md §10.7): the site opens fast on a slow school
// network and works with no network at all. Built by the plugin in
// vite.config.ts, which writes the build's file lists into BUILD.
//
// - The app (index.html, scripts, styles) is stored when the worker installs.
//   Pages come from the network when it answers within 3 s (a new version
//   shows at once), else from the store.
// - Models and item pictures are stored the first time they're used and
//   served from the store after that. A new set of models or pictures (a
//   new hash) starts a new store.
// - A new version's worker waits until no tab has the old one open, so a
//   page never loses the files it was built with. Stores of old versions go
//   when it takes over.

const BUILD = __BUILD__;
const APP = `lg-app-${BUILD.app}`;
const MODELS = `lg-models-${BUILD.models}`;
const THUMBS = `lg-thumbs-${BUILD.thumbs}`;
const STORES = [APP, MODELS, THUMBS];
const SHELL = new Set(BUILD.shell);
const PAGE_WAIT_MS = 3000;

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(APP).then((c) => c.addAll(BUILD.shell.map((f) => new Request(f, { cache: "reload" })))),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith("lg-") && !STORES.includes(k)).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const scope = self.registration.scope;
  if (!req.url.startsWith(scope)) return;
  const file = req.url.slice(scope.length).split(/[?#]/)[0];
  if (req.mode === "navigate") e.respondWith(page(req));
  else if (file.startsWith("models/")) e.respondWith(stored(MODELS, req));
  else if (file.startsWith("thumbs/")) e.respondWith(stored(THUMBS, req));
  else if (SHELL.has(file)) e.respondWith(stored(APP, req));
});

/** The page from the network if it answers in time, else this version's stored page. */
async function page(req) {
  const fallback = () => caches.open(APP).then((c) => c.match("index.html", { ignoreVary: true }));
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, no) => setTimeout(() => no(new Error("slow")), PAGE_WAIT_MS)),
    ]);
    if (res.ok) return res;
    return (await fallback()) ?? res;
  } catch (err) {
    const hit = await fallback();
    if (hit) return hit;
    throw err;
  }
}

/**
 * From the store, else from the network (and stored). Vary is ignored: a
 * module script asks with an Origin header the stored copy was fetched
 * without, and these files don't differ by it.
 */
async function stored(name, req) {
  const store = await caches.open(name);
  const hit = await store.match(req, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await store.put(req, res.clone());
  return res;
}
