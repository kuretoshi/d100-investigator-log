const CACHE_PREFIX = 'd100-investigator-log:' + self.registration.scope;
const CACHE = CACHE_PREFIX + 'v23';
const ASSETS = ['./','./index.html','./guide.html','./styles.css','./guide.css','./app.js','./rules.mjs','./iachara.mjs','./roll-csv.mjs','./ccfolia.mjs','./zip-text.mjs','./import-data.mjs','./xlsx.mjs','./excel-rolls.mjs','./icon.svg','./apple-touch-icon.png','./manifest.webmanifest','./vendor/html2canvas-pro.min.js'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting()));});
self.addEventListener('activate', event => {
  const isRoot = new URL(self.registration.scope).pathname === '/';
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => (key.startsWith(CACHE_PREFIX) && /^v\d+$/.test(key.slice(CACHE_PREFIX.length)) && key !== CACHE)
      || (isRoot && /^d100-app-v\d+$/.test(key)))
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;
  event.respondWith(fetch(event.request).then(response=>{
    if(response.ok&&ASSETS.some(asset=>new URL(asset,self.registration.scope).href===event.request.url)){
      const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(event.request,copy)).catch(()=>{}));
    }
    return response;
  }).catch(async()=>{
    const cache = await caches.open(CACHE);
    const cached = await cache.match(event.request);
    if (cached) return cached;
    if (event.request.mode === 'navigate') {
      const page = new URL(event.request.url);
      page.search = '';
      return (await cache.match(page.href)) ?? Response.error();
    }
    return Response.error();
  }));
});
