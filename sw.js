"use strict";
const prefix = "word-studio-";
const cacheName = prefix + "public-19";
const offlineAssets = ["./","./index.html","./app.css","./app.js","./study.js","./home-sync.js","./manifest.webmanifest","./icon-192.png","./icon-512.png","./icon-maskable.png"];
offlineAssets.push("./spell.html","./open-spell.js","./task-2026-12-15.html","./task-2026-12-16.html","./open-task.js");
offlineAssets.push("./reader.html","./reader.js");
offlineAssets.push("./course.js","./course.css","./foundation.js","./topics.js","./practice.js","./dec19.js","./day-five.js","./course-audio.js?v=19");
async function installWorkbook() {
  const cache = await caches.open(cacheName);
  // Each course recording now comes from the same versioned speech bundle.
  const requests = offlineAssets.map(path => new Request(path,{
    cache:path.includes("course-audio.js?") ? "force-cache" : "reload"
  }));
  await cache.addAll(requests);
  await self.skipWaiting();
}
self.addEventListener("install",event => event.waitUntil(installWorkbook()));
self.addEventListener("activate",event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request,{ignoreSearch:true});
    if (cached) return cached;
    try {
      return await fetch(request);
    } catch (error) {
      if (request.mode === "navigate") return (await cache.match("./spell.html")) || Response.error();
      throw error;
    }
  })());
});
