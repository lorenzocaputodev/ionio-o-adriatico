// --- Vecchio indirizzo: il service worker si cancella e porta al nuovo ---

const NEW = 'https://ionioadriatico.pages.dev';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      for (const client of await self.clients.matchAll({ type: 'window' })) {
        const url = new URL(client.url);
        client.navigate(NEW + url.pathname + url.search);
      }
    })(),
  );
});
