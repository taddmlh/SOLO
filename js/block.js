// Portrait close-ups with a contrasting wood block spanning the octave.
// Work in the same 600 x 450 coordinates as overlayPoint.
export function octaveBlock(px,flip=0,prior=null){
 const rgb=(x,y)=>4*(600*Math.round(y)+(flip?599-Math.round(x):Math.round(x)))
 const light=(x,y)=>px[rgb(x,y)+1]||0
 const patches=[]
 // Find a narrow, warm patch flanked by dark fingerboard on both sides.
 for(let x=95;x<489;x+=2){
  let start=0,last=0,count=0
  for(let y=32;y<423;y++){
   const i=rgb(x,y),r=px[i],g=px[i+1],b=px[i+2]
   if(g>=46&&r>g*1.19&&r<g*2.15&&g>b*1.37&&r>88){
    if(y-last>4){start=y;count=0}
    last=y;count++
   }else if(count&&y-last===5){
    const h=last-start+1
    if(h<17||h>65||count<.55*h)continue
    let q=count
    for(let j=start;j<=last;j+=2){
     for(const side of [-1,1])q+=light(x+side*h*.65,j)<43?1:-2
    }
    if(q>=22)patches.push({X:x,Y:(start+last)/2,H:h,q})
   }
  }
 }
 const tried=[]
 for(const patch of patches.sort((a,b)=>b.q-a.q)){
  if(tried.some(p=>Math.abs(p.X-patch.X)<15&&Math.abs(p.Y-patch.Y)<15))continue
  tried.push(patch)
  const board=fitBlock(patch)
  if(board)return board
  if(tried.length===4)break
 }
 if(prior?.block&&(prior.age||0)<60){
  const X=Math.round((prior.wires[10]+prior.wires[11])/2)
  return fitBlock({X,Y:Math.round(prior.m*X+prior.c),H:prior.width-1},true)
 }
 return null
 function fitBlock({X,Y,H},follow=false){
 // Fit the bass string as a continuous ridge across the block.
 let m,top,best=0
 for(let slope=-.15;slope<=.21;slope+=.005)for(let j=-6;j<=8;j++){
  const y=Y-H/2+j
  let score=0
  for(let u=-95;u<130;u+=2){
   const v=y+slope*u
   score+=Math.min(100,light(X+u,v)-(light(X+u,v-2)+light(X+u,v+2))/2)
  }
  if(score>best){best=score;m=slope;top=y}
 }
 if(best<(follow?1600:2700))return null
 const width=follow?prior.width:H+1,c=top+width*.40-m*X
 // Follow bright transverse metal ridges. Solve for wire lean separately
 // from the string slope because the portrait image has unequal scales.
 let fit=null
 const offsets=Array.from({length:23},(_,i)=>(1-2**((11-i)/12))/(1-2**(-1/12)))
 for(let lean=-.72;lean<=.31;lean+=.08){
  const ridge=new Float32Array(600)
  for(let x=Math.max(4,X-185);x<598;x++){
   let s=0,hits=0
   for(let h=-.39*width;h<.42*width;h+=2){
    const u=x+lean*h,y=m*u+c+h
    const contrast=light(u,y)-(light(u-3,y)+light(u+3,y))/2
    if(contrast>12)hits++
    s+=Math.min(75,contrast)
   }
   ridge[x]=hits>=width*.12?Math.max(0,s*2/width):0
  }
  const peaks=[]
  for(let x=4;x<598;x++)if(ridge[x]>9&&ridge[x]>=ridge[x-1]&&ridge[x]>ridge[x+1])peaks.push(x)
  // Fit a perspective projection of equal-tempered spacing to both
  // sides of the marker. No finger or pitch evidence enters this fit.
  const starts=follow?Array.from({length:17},(_,i)=>prior.wires[11]+i-8):peaks.filter(x=>x<X&&x>X-width*.65)
  if(follow&&Math.abs(lean-prior.lean)>.18)continue
  for(const a of starts){
   for(let d=width*.4;d<width*.94;d+=.35){
    if(follow?Math.abs(d-prior.pitchStep)>1.25:Math.abs(a+d*.54-X)>width*.28)continue
    for(let k=.005;k<.081;k+=.0025){
     if(follow&&Math.abs(k-prior.warp)>.009)continue
     let score=0,l=0,r=0
     for(let i=2;i<23;i++){
      const x=Math.round(a-d*offsets[i]/(1+k*offsets[i]))
      if(x<3||x>596)continue
      const value=Math.max(ridge[x],ridge[x-1]*.82,ridge[x+1]*.82)
      if(value>9){if(i>11)l++;if(i<11)r++}
      score+=Math.min(30,value)
     }
     if(follow)score-=Math.abs(a-prior.wires[11])*3
     if((follow?l>=4&&r>=3&&l+r>=10:l>=7&&r>=2&&l+r>=13)&&score>(fit?.score||0))fit={a,d,k,lean,score,l,r}
    }
   }
  }
 }
 if(!fit)return null
 const {a,d,k,lean}=fit
 const wires=offsets.map(z=>a-d*z/(1+k*z))
 const first=wires.findIndex(x=>x<599)+1
 if(!first||first>9||wires.at(-1)<5)return null
 return {m,c,width,lean,wires,first,heel:wires.at(-1),nut:wires[first-1],inlays:true,block:true,flip,support:fit.l+fit.r,pitchStep:d,warp:k,...(follow?{age:(prior.age||0)+1,numberedBy:{tracked:true}}:{})}
}
}

// Estimate the nut-side finger from skin crossing the strings. Ignore
// forearm above the bass edge and the picking hand beyond the last fret.
export function blockHand(board,px,flip=0){
 const {m,c,lean,width,wires,heel}=board
 const hits=[]
 for(let x=Math.ceil(heel+width*.45);x<598;x+=2){
  let fingers=0,below=0
  for(let h=0;h<width*1.03;h++){
   const u=Math.round(x+h*lean),v=Math.round(m*u+c+h)
   if(u<0||u>=600||v<0||v>=450)continue
   const i=4*(600*v+(flip?599-u:u)),r=px[i],g=px[i+1],b=px[i+2]
   if(r>85&&r>g*1.13&&b>43&&b>g*.65&&r-b>18){
    if(h<width*.52)fingers++
    else below++
   }
  }
  if(fingers>=width*.06&&below>=width*.08)hits.push(x)
 }
 // Isolated metal reflections repeat at wire intervals. Require a dense
 // patch before grouping adjacent fingertips across small gaps.
 const clusters=[]
 for(let i=0;i<hits.length;i++){
  const x=hits[i]
  if(hits.slice(Math.max(0,i-4),i+5).filter(y=>Math.abs(x-y)<=8).length<4)continue
  if(!clusters.length||x-clusters.at(-1).at(-1)>width*.72)clusters.push([])
  clusters.at(-1).push(x)
 }
 const contacts=clusters.sort((a,b)=>b.length-a.length)[0]||[]
 if(contacts.length<5)return board
 const hand=contacts[Math.floor(contacts.length*.5)]
 const edge=contacts[Math.floor(contacts.length*.9)]
 if(edge-hand>width*3)return board
 const slot=wires.findIndex((x,i)=>x<=edge+.08*((wires[i-1]??x)-x))
 if(slot<0||slot>18)return board
 return {...board,hand,index:slot+1}
}

// Resolve competing peaks only where a confirmed marker provides a
// playing range. Require a measured fundamental AND a higher partial.
export function alignedPitch(frames,rows,strings,tune,low){
 const level=frames.map(f=>f[4]?.[0]?.[1]||0).sort((a,b)=>a-b)
 const floor=level[Math.floor(level.length*.9)]*.32
 const pitch=f=>Math.round(69+12*Math.log2(f/440)-tune)
 const picks=frames.map((frame,i)=>{
  const row=rows[i],peaks=frame[4]
  if(!row?.[17]?.block||row[4]==null||!peaks?.length)return null
  const playable=m=>strings.some(s=>m-s>=row[4]&&m-s<=row[5])
  const current=frame[0]&&playable(pitch(frame[0]))
  let best=0,hz
  for(const [f,a] of peaks){
   if(f<low||!playable(pitch(f))||a<floor*.25)continue
   let score=a,partials=0
   for(let n=2;n<=5;n++){
    const peak=peaks.find(([g])=>Math.abs(g-n*f)<Math.max(9,g*.013))
    if(!peak||peak[1]<a*.1)continue
    score+=Math.min(2*a,peak[1]);partials++
   }
   if(!partials)continue
   score*=Math.min(1,f/280)**2
   if(score>best){best=score;hz=f}
  }
  if(best<floor*1.35||!hz)return null
  if(current){
   const octave=Math.abs(frame[0]/hz-2)<.035
   const root=peaks.find(([f])=>f===hz)
   const upper=peaks.find(([f])=>Math.abs(f-frame[0])<9)
   if(!(octave&&upper&&root[1]>upper[1]*.55)&&(frame[0]>235||hz<frame[0]*1.4))return null
  }
  return hz
 })
 picks.forEach((hz,i)=>{
  if(!rows[i]?.[17]?.block)return
  const nearby=picks.slice(Math.max(0,i-2),i+3)
  // At the edge of a correction, a short return to the louder octave
  // must still have a measured root in this frame.
  const votes=f=>nearby.filter(g=>g&&Math.abs(12*Math.log2(g/f))<.7).length
  if(!hz||votes(hz)<3){
   const current=frames[i][0]
   const root=frames[i][4]?.find(([f,a])=>a>floor*.25&&Math.abs(current/f-2)<.04&&
    f>=low&&strings.some(s=>pitch(f)-s>=rows[i][4]&&pitch(f)-s<=rows[i][5])&&votes(f)>=2)
   if(!root)return
   hz=root[0]
  }
  frames[i][0]=hz
  frames[i].sustain='harmonic'
 })
}

// A fingertip near a wire can flicker between adjacent cells as the grip
// changes. Vote in media time, with a shorter window for large moves.
export function steadyBlocks(maps,times,shots){
 let last=null,at=-Infinity
 return maps.map((b,i)=>{
  if(!b?.block||shots[i]!==shots[i-1]||times[i]-at>.25)last=null
  if(!b?.block||b.index==null)return b
  const span=last!=null&&Math.abs(last-b.index)>1?.075:.17
  const votes=[]
  for(let k=i;k>=0&&shots[k]===shots[i]&&times[i]-times[k]<=span;k--)
   if(maps[k]?.block&&maps[k].index!=null)votes.push(maps[k].index)
  for(let k=i+1;k<times.length&&shots[k]===shots[i]&&times[k]-times[i]<=span;k++)
   if(maps[k]?.block&&maps[k].index!=null)votes.push(maps[k].index)
  votes.sort((a,b)=>a-b)
  const mid=votes[Math.floor(votes.length/2)]
  if(last==null||Math.abs(last-mid)>1||votes.filter(x=>x===last).length<.33*votes.length)last=mid
  at=times[i]
  return {...b,rawIndex:b.index,index:last}
 })
}

// Screen-space captions and controls stay bright and neutral at the same
// pixels while the instrument moves. Preserve the gaps between glyphs.
export async function fixedGraphics(times,sample){
 if(times.length<15)return null
 const votes=new Uint8Array(600*450)
 for(let k=0;k<9;k++){
  const frame=await sample(times[Math.floor((times.length-1)*(k+.5)/9)])
  for(let j=0;j<votes.length;j++){
   const i=j*4,r=frame[i],g=frame[i+1],b=frame[i+2]
   if(g>164&&Math.max(r,g,b)-Math.min(r,g,b)<34)votes[j]++
  }
 }
 const excluded=new Set()
 for(let i=601;i<votes.length-601;i++){
  if(votes[i]<8)continue
  if(votes[i-1]<7&&votes[i+1]<7&&votes[i-600]<7&&votes[i+600]<7)continue
  for(let y=-1;y<=1;y++)for(let x=-1;x<=1;x++)excluded.add(4*(i+600*y+x))
 }
 if(excluded.size<60||excluded.size>votes.length*.18)return null
 const indices=Array.from(excluded)
 return frame=>{
  // Never mutate decoder buffers or the image used for playback.
  const clean=new Uint8ClampedArray(frame)
  for(const j of indices)clean[j]=clean[j+1]=clean[j+2]=32
  return clean
 }
}
