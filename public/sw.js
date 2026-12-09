const CACHE = "horizonte-vermelho-shell-v2";
// Os sons da TV ficam no cache desde a instalação: a oficina não depende de rede para tocar.
const AUDIO_FILES = [
  "/audio/amb_base.m4a",
  "/audio/amb_biohabitat.m4a",
  "/audio/amb_comms.m4a",
  "/audio/amb_contamination.m4a",
  "/audio/amb_energy.m4a",
  "/audio/amb_life_support.m4a",
  "/audio/electric_fail.m4a",
  "/audio/impact_external.m4a",
  "/audio/power_down.m4a",
  "/audio/precursor_wave.m4a",
  "/audio/quarantine_seal.m4a",
  "/audio/radar_loop.m4a",
  "/audio/reboot_partial.m4a",
  "/audio/shield_charge.m4a",
  "/audio/shield_hum.m4a",
  "/audio/storm_approach.m4a",
  "/audio/storm_wind.m4a",
];
const APP_SHELL = ["/", "/index.html", ...AUDIO_FILES];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then((response) => {
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put("/index.html", copy));
      return response;
    }).catch(() => caches.match("/index.html")));
    return;
  }

  event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
    if (response.ok) caches.open(CACHE).then((cache) => cache.put(request, response.clone()));
    return response;
  })));
});
