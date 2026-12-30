/* Network-only: do not cache the private course or authentication responses. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
  if(event.request.method==='GET' && new URL(event.request.url).origin===self.location.origin && event.request.mode==='navigate'){
    event.respondWith(fetch(event.request));
  }
});
