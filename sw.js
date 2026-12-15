const name='ezhi-studio-5'
const files=['./','./slides.js?v=5','./edit.js?v=5','./studio.css?v=5','./pdf.min.mjs','./pdf.worker.min.mjs']
self.oninstall=e=>e.waitUntil(caches.open(name).then(c=>c.addAll(files.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(self.clients.claim())
self.onfetch=e=>{
 const url=e.request.url
 if(!files.some(f=>new URL(f,self.registration.scope).href===url)&&!(e.request.mode==='navigate'&&url.startsWith(self.registration.scope)))return
 e.respondWith(fetch(e.request).then(async r=>{
  if(r.ok)await (await caches.open(name)).put(e.request.mode==='navigate'?'./':e.request,r.clone())
  return r
 }).catch(()=>caches.open(name).then(c=>c.match(e.request.mode==='navigate'?'./':e.request))))
}
