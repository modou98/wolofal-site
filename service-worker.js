// Service worker : rend le site installable (PWA) et lisible hors-ligne.
// Coquille (HTML/CSS/JS/icônes) ET texte des poèmes (data/poemes_content.json)
// sont gardés en cache pour la lecture hors-ligne ; les vidéos YouTube et les
// manuscrits externes demandent toujours une connexion.
//
// Strategie reseau-d'abord partout : les
// visiteurs en ligne ont toujours la derniere version, le cache ne sert que
// de repli hors-ligne. Pas besoin de bumper CACHE_NAME a chaque modif de
// script.js/style.css pour eviter une version perimee.
const CACHE_NAME = 'wolofal-shell-v3';
const SHELL_URLS = [
    '/',
    '/index.html',
    '/style.css?v=14',
    '/script.js?v=14',
    '/content.js?v=14',
    '/manifest.json',
    '/data/poemes_content.json',
    '/assets/logo_smj.png?v=1',
    '/assets/icons/icon-192.png',
    '/assets/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then((cache) => cache.addAll(SHELL_URLS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((names) =>
            Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return; // laisse passer Drive/YouTube/polices

    // Navigation (chargement direct ou F5 sur une URL propre type /auteur/poeme) :
    // reseau d'abord pour avoir la derniere version, repli sur la coquille en cache
    // si hors-ligne (le routeur cote client se charge alors d'afficher la bonne vue).
    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request).catch(() => caches.match('/index.html'))
        );
        return;
    }

    // Donnees (texte des poemes, JSON) : reseau d'abord (toujours la derniere
    // version en ligne), copie en cache pour la lecture hors-ligne. Le cache est
    // rafraichi a chaque reponse reseau reussie.
    if (url.pathname.startsWith('/data/')) {
        event.respondWith(
            fetch(request).then((response) => {
                if (response.ok) {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
                }
                return response;
            }).catch(() => caches.match(request, { ignoreSearch: true }))
        );
        return;
    }

    // Coquille (JS/CSS/icones) : reseau d'abord (pour ne jamais servir une
    // version perimee du site aux visiteurs en ligne), cache en repli si
    // hors-ligne. Le cache est quand meme mis a jour a chaque reponse reseau
    // reussie, donc la version hors-ligne progresse au fil des visites.
    event.respondWith(
        fetch(request).then((response) => {
            if (response.ok) {
                const clone = response.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
        }).catch(() => caches.match(request, { ignoreSearch: true }))
    );
});
