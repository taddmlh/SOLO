import * as ort from '../vendor/ort.webgpu.min.mjs'
import {prepareModelInput, standaloneMask, standaloneIspec} from '../vendor/processor.js'
const N=343980, step=257985, band=4*2048*336
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
const key=i=>new URL('../weights/kramp-0c850a0/'+i,import.meta.url).href
async function source(man,report,file){
 const cache=await caches.open('solo-model-0c850a0')
 const marker=key('ready')
 if(!(await cache.match(marker))){
  const res=file?new Response(file):await fetch(man.url,{referrerPolicy:'no-referrer'})
  if(!res.ok)throw Error('Model download failed. Select the pinned ONNX file instead.')
  const reader=res.body.getReader()
  let index=0,bytes=new Uint8Array(man.chunk),pos=0,total=0
  try{
   for(;;){
    const {done,value}=await reader.read()
    if(done)break
    let start=0
    while(start<value.length){
     const length=Math.min(value.length-start,bytes.length-pos)
     bytes.set(value.subarray(start,start+length),pos);pos+=length;start+=length;total+=length
     if(total>man.size)throw Error('Model size mismatch')
     if(pos===man.chunk||total===man.size){
      const chunk=bytes.subarray(0,pos)
      if(await sha(chunk)!==man.hashes[index])throw Error('Incorrect model or corrupt download')
      await cache.put(key(index++),new Response(chunk));pos=0
      report('Verifying model · '+Math.floor(total/man.size*100)+'%')
     }
    }
   }
   if(total!==man.size)throw Error('Incomplete model')
   await cache.put(marker,new Response('ok'))
  }finally{await reader.cancel()}
 }
 let last=-1,chunk
 return async function assemble(p){
  const bytes=new Uint8Array(p.bytes)
  let cursor=0
  for(let span of p.parts){
   if(typeof span==='string'){
    const s=atob(span)
    for(let i=0;i<s.length;i++)bytes[cursor++]=s.charCodeAt(i)
   }else{
    let [off,n]=span
    while(n){
     const index=Math.floor(off/man.chunk)
     if(index!==last){
      const hit=await cache.match(key(index))
      if(!hit){await cache.delete(marker);throw Error('Model cache incomplete. Retry to restore it.')}
      chunk=new Uint8Array(await hit.arrayBuffer());last=index
     }
     const at=off%man.chunk,len=Math.min(n,chunk.length-at)
     if(len<=0)throw Error('Model cache damaged. Clear model and retry.')
     bytes.set(chunk.subarray(at,at+len),cursor);cursor+=len;off+=len;n-=len
    }
   }
  }
  if(await sha(bytes)!==p.hash)throw Error('Stage integrity failed. Clear model and retry.')
  return bytes
 }
}
export async function separate({left,right,backend='wasm',file},report){
 const man=await (await fetch(new URL('../recipe.json',import.meta.url))).json()
 if(backend==='webgpu'&&!navigator.gpu)throw Error('WebGPU unavailable. Select CPU.')
 ort.env.wasm.numThreads=1
 ort.env.wasm.wasmPaths=new URL('../vendor/',import.meta.url).href
 const assemble=await source(man,report,file),finalUse={}
 man.pieces.forEach((p,i)=>p.inputs.forEach(k=>finalUse[k]=i))
 const length=left.length,L=new Float32Array(length),R=new Float32Array(length),weights=new Float32Array(length)
 const runs=1+Math.ceil(Math.max(0,length-N)/step)
 for(let s=0;s<runs;s++){
  const start=s*step,len=Math.min(N,length-start)
  const {waveform,magSpec}=prepareModelInput(left.subarray(start,start+len),right.subarray(start,start+len))
  const env={mix:new ort.Tensor('float32',waveform,[1,2,N]),[man.mag]:new ort.Tensor('float32',magSpec,[1,4,2048,336])}
  for(let i=0;i<man.pieces.length;i++){
   const p=man.pieces[i]
   report('Segment '+(s+1)+'/'+runs+' · stage '+(i+1)+'/'+man.pieces.length)
   const model=await assemble(p)
   const session=await ort.InferenceSession.create(model,{executionProviders:backend==='webgpu'?['webgpu','wasm']:['wasm'],graphOptimizationLevel:'all',enableCpuMemArena:false})
   try{
    const feeds=Object.fromEntries(p.inputs.map(k=>[k,env[k]]))
    Object.assign(env,await session.run(feeds))
    for(let k of p.inputs)if(finalUse[k]===i){env[k].dispose();delete env[k]}
   }finally{await session.release()}
  }
  const freq=env[man.freq],time=env[man.time]
  if(freq.data.length!==6*band||time.data.length!==6*2*N)throw Error('Unexpected stem layout')
  const guitar=standaloneIspec(standaloneMask(freq.data.subarray(4*band,5*band))[0],N)
  for(let i=0;i<len;i++){
   const w=Math.min(1,(i+1)/(N-step),(len-i)/(N-step))
   L[start+i]+=w*(time.data[8*N+i]+guitar.left[i])
   R[start+i]+=w*(time.data[9*N+i]+guitar.right[i])
   weights[start+i]+=w
  }
  freq.dispose();time.dispose()
 }
 for(let i=0;i<length;i++){
  L[i]/=weights[i];R[i]/=weights[i]
  if(!Number.isFinite(L[i]+R[i]))throw Error('Invalid audio output. Try the CPU backend.')
 }
 return {L,R}
}
