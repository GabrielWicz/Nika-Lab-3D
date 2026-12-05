const prefix = 'nika-gestao-';
const cacheName = prefix + '10';
const assets = ['/', '/index.html', '/style.css?v=10', '/app.mjs?v=10', '/modelo.mjs', '/dados.mjs',
  '/relatorios.mjs', '/firebase.mjs', '/manifest.webmanifest', '/icone.png?v=4', '/icone-grande.png?v=4',
  '/calculadora.html?integrada=1', '/identidade.css', '/nika-lab-logo.png', '/favicon-sol.png',
  '/importar-pedidos.mjs', '/modelo-pedidos.csv'];
const allowed = new Set(assets);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(
    names.filter(name => name.startsWith(prefix) && name !== cacheName).map(name => caches.delete(name))
  )));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin ||
      !allowed.has(url.pathname + url.search)) return;
  event.respondWith(fetch(event.request, { cache: 'no-cache' }).catch(async () => {
    if (event.request.mode === 'navigate' && url.pathname !== '/calculadora.html') {
      return new Response('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nika Lab 3D</title><h1>Sem conexão</h1><p>Conecte-se à internet para acessar o sistema e registrar pedidos.</p><a href="/">Tentar novamente</a></html>',
        { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    return (await caches.open(cacheName)).match(event.request);
  }));
});
