const CACHE_NAME = 'rezepte-pwa-v1'; 

// Liste aller Dateien, die gecached werden sollen
const urlsToCache = [
    './',
    'index.html',
    'manifest.json',
    'src/css/style.css', // Fügen wir gleich hinzu
    'src/js/app.js',
    'src/js/modules/db.js',
    'src/js/modules/generator.js',
    'src/js/modules/exportImport.js',
    // Hier müssten auch die Dexie.js CDN URL und die Icons gecached werden
    // Für diesen einfachen Test lassen wir das Dexie CDN aber unberührt.
    'src/img/icon-192.png'
];

// Installation: Cache alle Ressourcen
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('Service Worker: Cache geöffnet');
        return cache.addAll(urlsToCache);
      })
  );
});

// Fetching: Gibt gecachte Ressourcen zurück, falls verfügbar
self.addEventListener('fetch', event => {
  event.respondWith(
    caches.match(event.request)
      .then(response => {
        // Cache-Hit - gebe die Antwort zurück
        if (response) {
          return response;
        }
        // Kein Cache-Hit - gehe zum Netzwerk
        return fetch(event.request);
      })
  );
});

// Aktivierung: Löscht alte Caches
self.addEventListener('activate', event => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
});