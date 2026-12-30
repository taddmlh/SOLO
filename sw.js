const shell='solo-shell-28.4'
const files=['./','./index.html','./manifest.webmanifest','./js/app.js','./js/block.js','./js/fusion.js','./js/trail.js','./js/frames.js','./js/board.js','./js/vision.js','./js/validate.js','./js/numbering.js','./js/plausible.js','./js/movement.js','./js/chords.js','./js/shapes.js','./js/phrases.js','./js/wide.js','./js/angled.js','./js/engine.js','./js/worker.js','./recipe.json','./icons/180.png','./icons/192.png','./icons/512.png',...['processor.js','fft.js','constants.js','ort.webgpu.min.mjs','ort-wasm-simd-threaded.asyncify.mjs','ort-wasm-simd-threaded.asyncify.wasm'].map(n=>'./vendor/'+n)]
self.addEventListener('install',e=>e.waitUntil(caches.open(shell).then(c=>c.addAll(files.map(url=>new Request(url,{cache:'reload'}))))))
self.addEventListener('message',e=>{if(e.data==='activate')self.skipWaiting()})
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('solo-shell-')&&key!==shell)await caches.delete(key)
 await clients.claim()
})()))
self.addEventListener('fetch',e=>{
 if(e.request.method==='GET'&&files.some(f=>new URL(f,self.location).href===e.request.url)){
  e.respondWith(caches.open(shell).then(async c=>(await c.match(e.request))||fetch(e.request)))
 }
})
