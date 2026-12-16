export async function movieIndex(file){
 const four=(v,p)=>String.fromCharCode(...new Uint8Array(v.buffer,v.byteOffset+p,4))
 const read64=(v,p)=>v.getUint32(p)*4294967296+v.getUint32(p+4)
 function atom(v,p,limit){
 let n=v.getUint32(p),tag=four(v,p+4),h=n===1?16:8
 n=n===1?read64(v,p+8):n||limit-p
 if(n<h||n>limit-p)throw Error('Invalid media container')
 return {tag,p,h,end:p+n,b:p+h}
 }
 for(let pos=0;pos+8<=file.size;){
 let header=new DataView(await file.slice(pos,pos+16).arrayBuffer()),top=atom(header,0,file.size-pos),start=pos
 pos+=top.end
 if(top.tag!=='moov')continue
 if(top.end>32000000)throw Error('Large movie index')
 let bytes=new Uint8Array(await file.slice(start,pos).arrayBuffer()),v=new DataView(bytes.buffer)
 function children(box){
 let list=[]
 for(let p=box.b;p+8<=box.end;){let a=atom(v,p,box.end);list.push(a);p=a.end}
 return list
 }
 let find=(box,t)=>children(box).find(a=>a.tag===t),u=p=>v.getUint32(p)
 const tracks=children(top).filter(a=>a.tag==='trak')
 const track=kind=>tracks.find(t=>four(v,find(find(t,'mdia'),'hdlr').b+8)===kind)
 return {track,tracks,top,bytes,v,children,find,u,read64}
 }
 throw Error('No movie index')
}

// Decode order can differ from display order. Combine sample durations,
// composition offsets and the presentation edit before sorting timestamps.
export function frameTimes({track,top,bytes,v,find,u,read64}){
 const video=track('vide'),media=find(video,'mdia')
 const table=find(find(media,'minf'),'stbl')
 const scale=box=>u(box.b+(bytes[box.b]?20:12))
 const rate=scale(find(media,'mdhd'))
 const sizes=find(table,'stsz'),count=u(sizes.b+8)
 if(!rate||!count||count>2000000)return null
 const times=new Float64Array(count)
 function expand(box,apply){
  let i=0
  const runs=u(box.b+4)
  if(box.b+8+runs*8>box.end)throw Error('Invalid timing table')
  for(let j=0;j<runs;j++){
   const p=box.b+8+j*8,n=u(p)
   // QuickTime also writes signed composition offsets in version 0.
   const value=box.tag==="ctts"?v.getInt32(p+4):u(p+4)
   if(i+n>count)throw Error('Invalid frame count')
   for(let k=0;k<n;k++)apply(i++,value)
  }
  if(i!==count)throw Error('Incomplete timing table')
 }
 let tick=0
 expand(find(table,'stts'),(i,d)=>{times[i]=tick;tick+=d})
 const offsets=find(table,'ctts')
 if(offsets)expand(offsets,(i,d)=>{times[i]+=d})
 times.sort()
 let shift=0
 const edits=find(video,'edts'),list=edits&&find(edits,'elst')
 if(list){
  const wide=bytes[list.b]===1,n=u(list.b+4)
  if(n>2)return null
  for(let i=0;i<n;i++){
   const p=list.b+8+i*(wide?20:12)
   const start=wide?Number(v.getBigInt64(p+8)):v.getInt32(p+4)
   if(start===-1)shift+=(wide?read64(v,p):u(p))/scale(find(top,'mvhd'))
   else if(i===n-1&&u(p+(wide?16:8))===65536)shift-=start/rate
   else return null
  }
 }
 let used=0
 for(const time of times){
  const t=time/rate+shift
  if(t>=0&&Number.isFinite(t)&&(!used||t>times[used-1]))times[used++]=t
 }
 return used?times.subarray(0,used):null
}

export function frameTarget(times,t,direction,duration){
 if(!times)return Math.max(0,Math.min(duration,t+direction/30))
 let lo=0,hi=times.length
 while(lo<hi){
  const mid=(lo+hi)>>>1
  if(times[mid]<=t+.000001)lo=mid+1
  else hi=mid
 }
 const i=Math.max(0,Math.min(times.length-1,lo-1+direction))
 // Seek just inside the frame to avoid rounding into its predecessor.
 const start=times[i],end=Math.min(duration,times[i+1]??duration)
 return Math.min(duration,start+Math.max(0,Math.min(.001,(end-start)/2)))
}
