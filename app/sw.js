/*
  Affiche: opens from what this device already has, then looks for something newer.
  The app's own files belong together: a new version (VERSION, stamped by the robot) is fetched whole before it is used.
  The lists (data, coming, starters) are shown at once and refreshed behind it. TMDB posters are kept too, so they are there
  the next time. Nothing else from other sites is stored: no sign-in, no profile, no key.
*/
"use strict";
const VERSION = "affiche-shell-20", LISTS = "affiche-lists", PICTURES = "affiche-pictures", MOST = 700;
const SHELL = ["./", "app.css", "brand.css", "covers.js", "brand.js", "live.js", "sync.js", "lang.js", "picks.js", "app.js", "types.js", "tarot.js", "qr.js",
  "fonts/familjen.woff2", "fonts/familjen-ext.woff2", "fonts/archivo.woff2", "manifest.webmanifest", "favicon.svg", "icon-192.png", "icon-512.png"];
const DATA = ["data.js", "coming.js", "starters.js"];
const OURS = /\.(css|js|webmanifest|png|jpg|webp|svg|ico|woff2)$/;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const shell = await caches.open(VERSION), lists = await caches.open(LISTS);
    await Promise.all(SHELL.map(f => shell.add(new Request(f, { cache: "no-cache" })))); // all of it or nothing: half a new version is worse than the old one
    await Promise.all(DATA.map(async f => { if (!await lists.match(f)) await lists.add(new Request(f, { cache: "no-cache" })).catch(() => {}); }));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const n of await caches.keys()) if (n.startsWith("affiche-shell-") && n !== VERSION) await caches.delete(n);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url); if (request.method !== "GET") return;
  if (url.hostname === "image.tmdb.org" && url.pathname.startsWith("/t/p/w")) return event.respondWith(picture(event, url.href));
  if (url.origin !== self.location.origin) return;
  const name = url.pathname.split("/").pop();
  if (request.mode === "navigate") return event.respondWith(shell("./", request));
  if (DATA.includes(name) || /^(library|atlas)\.js$|\.(stories|library)\.js$/.test(name)) return event.respondWith(list(event, DATA.includes(name) || /^(library|atlas)/.test(name) ? name : "lang/" + name));
  if (!url.search && OURS.test(url.pathname) && name !== "sw.js") event.respondWith(shell(request, request));
});

async function shell(key, request) {
  const cache = await caches.open(VERSION), kept = await cache.match(key); if (kept) return kept;
  const answer = await fetch(request); if (answer.ok && answer.type === "basic") cache.put(key, answer.clone()).catch(() => {}); return answer;
}
async function list(event, name) {
  const cache = await caches.open(LISTS), kept = await cache.match(name);
  const fresh = fetch(name, { cache: "no-cache" }).then(async answer => {
    if (!answer.ok) throw 0; const text = kept && await answer.clone().text(), old = kept && await kept.clone().text(); await cache.put(name, answer.clone());
    if (kept && name === "data.js" && text !== old) for (const c of await self.clients.matchAll()) c.postMessage("new-lists"); return answer;
  });
  if (!kept) return fresh; event.waitUntil(fresh.catch(() => {})); return kept.clone();
}
let puts = 0;
async function picture(event, href) {
  const cache = await caches.open(PICTURES), kept = await cache.match(href); if (kept) return kept;
  let answer; try { answer = await fetch(href, { mode: "cors", credentials: "omit" }); } catch { return fetch(event.request); }
  if (answer.ok) event.waitUntil(cache.put(href, answer.clone()).then(async () => {
    if (++puts % 40) return; const all = await cache.keys(); await Promise.all(all.slice(0, Math.max(0, all.length - MOST)).map(k => cache.delete(k))); // the oldest go first
  }).catch(() => {}));
  return answer;
}
