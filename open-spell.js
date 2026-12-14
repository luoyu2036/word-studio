"use strict";

// Older offline versions serve the cached home page even for a new query string.
// Arriving on this new path gives the replacement worker time to take control.
async function prepareDictation() {
  if (!navigator.serviceWorker?.controller || !navigator.onLine) return;
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration || await caches.match("./task-2026-12-15.html")) return;
  await registration.update();
  const worker = registration.installing || registration.waiting || registration.active;
  if (!worker) return;
  await new Promise(resolve => {
    function check() {
      if (worker.state === "activated" || worker.state === "redundant") resolve();
    }
    worker.addEventListener("statechange",check);
    check();
  });
}

const timeout = new Promise(resolve => setTimeout(resolve,15000));
Promise.race([prepareDictation(),timeout]).then(openWorkbook,openWorkbook);

function openWorkbook() {
  location.replace(document.querySelector("main a").href);
}
