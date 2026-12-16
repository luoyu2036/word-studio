"use strict";
const prefix = "word-studio-";
const cacheName = prefix + "public-17";
const offlineAssets = ["./","./index.html","./app.css","./app.js","./study.js","./home-sync.js","./manifest.webmanifest","./icon-192.png","./icon-512.png","./icon-maskable.png"];
offlineAssets.push("./spell.html","./open-spell.js","./task-2026-12-15.html","./task-2026-12-16.html","./open-task.js");
offlineAssets.push("./reader.html","./reader.js");
offlineAssets.push("./course.js","./course.css","./foundation.js","./topics.js","./practice.js","./course-audio.js");
const lessonWords = ["use","open","stop","check","help","need","work","start","make","change","try","fix","machine"];
offlineAssets.push(...lessonWords.flatMap(word => ["","-slow","-example","-example-slow"].map(suffix => "./audio/" + word + suffix + ".wav")));
const contextWords = ["adjust","again","ask","broken","check","clean","close","come","connect","door","drink","eat","filter","find","give","go","hot","install","keep","light","look","machine","on","power","read","remove","replace","reset","say","sensor","sleep","then","wait"];
for (const word of contextWords) {
  if (!lessonWords.includes(word)) offlineAssets.push("./audio/" + word + ".wav");
  offlineAssets.push("./audio/" + word + "-context.wav");
}
async function installWorkbook() {
  const cache = await caches.open(cacheName);
  const previous = (await caches.keys()).find(name => name === prefix+"public-16" || name === prefix+"public-15");
  const missing = [];
  for (const path of offlineAssets) {
    const audio = previous && path.endsWith(".wav") && await caches.match(path,{cacheName:previous});
    if (audio) await cache.put(path,audio);
    else missing.push(new Request(path,{cache:"reload"}));
  }
  await cache.addAll(missing);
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
    if (cached && request.headers.has("Range") && new URL(request.url).pathname.endsWith(".wav")) {
      const content = await cached.arrayBuffer();
      const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("Range"));
      const length = content.byteLength;
      if (match && (match[1] || match[2])) {
        const start = match[1] ? Number(match[1]) : Math.max(0,length-Number(match[2]));
        const end = match[1] && match[2] ? Math.min(length,Number(match[2])+1) : length;
        if (start < end) return new Response(content.slice(start,end),{status:206,headers:{
          "Content-Type":"audio/wav","Accept-Ranges":"bytes","Content-Length":String(end-start),
          "Content-Range":"bytes " + start + "-" + (end-1) + "/" + length
        }});
      }
      return new Response(null,{status:416,headers:{"Content-Range":"bytes */" + length}});
    }
    if (cached) return cached;
    try {
      return await fetch(request);
    } catch (error) {
      if (request.mode === "navigate") return (await cache.match("./spell.html")) || Response.error();
      throw error;
    }
  })());
});

