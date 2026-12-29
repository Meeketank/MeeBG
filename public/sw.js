// Lets MeeBG open and cut out photos with no connection after the first visit. Same-origin files only; nothing is ever sent anywhere.
// Hashed files (/assets, the bundled model in /imgly) are kept once fetched; pages try the network first so updates arrive, and fall back to the saved copy.
const CACHE = 'meebg-app-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('meebg-app-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url)
  if (r.method !== 'GET' || u.origin !== location.origin || r.headers.has('range')) return
  const keep = (res) => { if (res.ok && res.type === 'basic') { const c = res.clone(); caches.open(CACHE).then((x) => x.put(r, c)) } return res }
  if (/^\/(assets|imgly|matting|sam)\//.test(u.pathname)) e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then(keep)))
  else e.respondWith(fetch(r).then(keep).catch(() => caches.match(r).then((hit) => hit || caches.match('/'))))
})
