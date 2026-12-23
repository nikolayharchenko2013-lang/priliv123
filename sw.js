const C='priliv-1',F=['./','index.html','app.css','app.js','manifest.webmanifest','icon-180.png','icon-512.png'];
self.oninstall=e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)));
self.onfetch=e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
e.respondWith(fetch(e.request).catch(()=>caches.match(e.request,{ignoreSearch:true})))};
