const prefix = 'nightfall-grove-';
const cacheName = prefix + '1.2.0';
const files = ['./','./manifest.webmanifest','./app/icon-180.png','./app/icon-192.png','./app/icon-512.png',
  ...['math','sculpt','body_kun','regalia','weapons','forest','animator','renderer','audio','game'].map(name=>'./src/'+name+'.js')];
self.addEventListener('install', event => event.waitUntil((async()=>{
  const cache = await caches.open(cacheName);
  await cache.addAll(files.map(path=>new Request(path,{cache:'reload'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith(prefix)&&key!==cacheName) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||!url.href.startsWith(self.registration.scope)) return;
  const path=url.pathname.slice(new URL(self.registration.scope).pathname.length);
  const key='./'+(path==='index.html'?'':path);
  if(files.includes(key)) event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(key))||fetch(event.request)));
});
