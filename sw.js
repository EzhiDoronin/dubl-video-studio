const cacheName='dubl-1'
self.oninstall=e=>e.waitUntil(caches.open(cacheName).then(c=>c.add('./')))
self.onfetch=e=>{if(e.request.mode==='navigate')e.respondWith(fetch(e.request).then(async r=>{if(r.ok)await (await caches.open(cacheName)).put('./',r.clone());return r}).catch(()=>caches.match('./')))}
