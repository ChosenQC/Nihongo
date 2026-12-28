'use strict';
// Only this site's public course files go into Cache Storage. No POST,
// link fragment, progress, or search parameter is used as a cache key.
const version='nihongo-static-3';
const base=self.registration.scope;
const home=new URL('./index.html',base).href;
const files=['index.html','sun.svg','style.css?v=3','course.js','meanings.js?v=2',
  'sync.js?v=3','app.js?v=3','coast.jpg','neko.jpg'].map(path=>new URL(path,base).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(version);
  await cache.addAll(files.map(path=>new Request(path,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const old=await caches.keys();
  await Promise.all(old.filter(k=>k.startsWith('nihongo-static-')&&k!==version).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||!request.url.startsWith(base))return;
  const url=new URL(request.url);
  const navigation=request.mode==='navigate'&&[base,home].includes(url.origin+url.pathname);
  if(!navigation&&!files.includes(request.url))return;
  event.respondWith((async()=>{
    const cache=await caches.open(version);
    const cached=await cache.match(navigation?home:request.url);
    if(!navigation&&cached)return cached;
    try{
      const res=await fetch(request);
      if(!res.ok&&cached)return cached;
      return res;
    }catch(error){
      if(cached)return cached;
      throw error;
    }
  })());
});
