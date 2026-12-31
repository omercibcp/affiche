/*
  Affiche: keeps the app's own files so that it opens without a connection.
  It never touches requests to other sites (TMDB, OMDb, pictures), so no answer and no key is ever stored here.
  An address with a "?" is never stored either.
  Raise VERSION when a file is renamed or removed. Changed files are picked up by themselves.
*/
"use strict";
const VERSION = "affiche-shell-11";
const SHELL = ["./", "index.html", "app.css", "brand.css", "covers.js", "data.js", "coming.js", "starters.js", "brand.js", "live.js", "app.js", "qr.js",
  "manifest.webmanifest", "favicon.svg", "cast.jpg", "icon-192.png", "icon-512.png"];
const SHELL_FILE = /\.(html|css|js|webmanifest|png|jpg|svg|ico|woff2)$/;

self.addEventListener("install", event => {
  // One missing file must not stop the others from being kept.
  event.waitUntil(caches.open(VERSION)
    .then(cache => Promise.all(SHELL.map(file => cache.add(new Request(file, { cache: "reload" })).catch(() => {}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(n => n.startsWith("affiche-shell-") && n !== VERSION).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const page = request.mode === "navigate";
  if (!page && (url.search || !SHELL_FILE.test(url.pathname))) return;
  event.respondWith(fresh(request, page, url));
});

// The newest version if it comes within three seconds, otherwise the kept one.
async function fresh(request, page, url) {
  const cache = await caches.open(VERSION);
  const network = fetch(request, { cache: 'no-cache' }).then(answer => {
    if (answer.ok && answer.type === "basic" && !url.search) cache.put(request, answer.clone()).catch(() => {});
    return answer;
  });
  network.catch(() => {});
  const kept = await cache.match(request, { ignoreSearch: page }) || (page ? await cache.match("./") || await cache.match("index.html") : undefined);
  if (!kept) return network;
  const slow = new Promise(resolve => setTimeout(resolve, /(data|coming|starters)\.js$/.test(url.pathname) ? 8000 : 3000, kept));
  return Promise.race([network.catch(() => kept), slow]);
}
