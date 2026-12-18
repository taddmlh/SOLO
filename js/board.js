// Board coordinates are canonical (nut on the right). All samples in a
// consensus window must belong to one contiguous shot, excluding fades.
const median=a=>a.sort((x,y)=>x-y)[a.length>>1]
const mix=(a,b,t)=>a+(b-a)*t
function compatible(a,b){
 return a&&b&&a.perspective===b.perspective&&Math.abs(a.m-b.m)<.105&&
  Math.abs(a.width-b.width)<10&&Math.abs(a.nut-b.nut)<30&&
  Math.abs(a.heel-b.heel)<24&&Math.abs((a.c-b.c)+350*(a.m-b.m))<22
}
function between(a,b,t){
 const w={...a,heldGrid:true}
 for(const key of ['m','c','width','heel','nut','lean'])w[key]=mix(a[key],b[key],t)
 w.tip=w.nut
 w.wires=a.wires.slice(0,b.wires.length).map((x,i)=>mix(x,b.wires[i],t))
 return w
}
export function boardTrack(raw,shots,mixed){
 const boards=raw.map(()=>null)
 for(let i=0;i<raw.length;i++){
  if(mixed.has(i))continue
  const group=[]
  for(const sign of [-1,1])for(let step=1;step<=6;step++){
   const j=i+sign*step
   if(j<0||j>=raw.length||shots[j]!==shots[i]||mixed.has(j))break
   if(raw[j])group.push(raw[j])
  }
  const a=raw[i],near=group.filter(b=>compatible(a,b))
  if(!a||near.length<2)continue
  // Retain the current pose. Stabilise the dimensionless wire spacing
  // against the other views to avoid camera motion smearing the grid.
  // A cropped heel changes the denominator. Use one common set of
  // peers for every wire so the last two frets cannot swap order.
  const peers=[a,...near.filter(b=>b.wires.length===a.wires.length)]
  const wires=a.wires.map((x,k)=>{
   const ratios=peers.map(b=>(b.nut-b.wires[k])/(b.nut-b.heel))
   return mix(x,a.nut-median(ratios)*(a.nut-a.heel),.75)
  })
  const local=[a,...[raw[i-1],raw[i+1]].filter(b=>near.includes(b))]
  const m=median(local.map(b=>b.m)),width=median(local.map(b=>b.width))
  const centre=(a.nut+a.heel)/2
  const c=median(local.map(b=>b.c+centre*b.m))-centre*m
  boards[i]={...a,wires,support:near.length+1,m,c,width}
 }
 // Only interpolate short gaps that have compatible evidence on both sides.
 for(let i=0;i<boards.length;){
  if(boards[i]){i++;continue}
  let j=i+1
  while(j<boards.length&&!boards[j])j++
  if(i&&j-i<=5&&shots[i-1]===shots[j]&&compatible(boards[i-1],boards[j])&&
     !boards.slice(i,j).some((_,k)=>mixed.has(i+k)||shots[i+k]!==shots[j])){
   for(let k=i;k<j;k++)boards[k]=between(boards[i-1],boards[j],(k-i+1)/(j-i+1))
  }
  i=j
 }
 return boards
}

// Only this pass sees fingers. Project colour samples along the fret
// wires, separating the thumb above the bass edge from treble-side contact.
export function handOnBoard(px,flip,board){
 const {heel,nut,width,m,c,lean,wires}=board
 const skin=(x,h)=>{
  const u=Math.round(x+lean*h),y=Math.round(u*m+c-width/2+h)
  if(u<0||u>=600||y<0||y>=450)return false
  const i=4*(600*y+(flip?599-u:u)),r=px[i],g=px[i+1],b=px[i+2]
  return r>72&&r>g*1.22&&b>g*.67&&b>37
 }
 const profile=[]
 for(let x=Math.round(heel)+4;x<nut-2;x++){
  let thumb=0,fingers=0,palm=0
  for(let h=3;h<=width*.56;h+=2){
   if(skin(x,-h))thumb++
   if(skin(x,width+h))palm++
   if(skin(x,width*.94-h))fingers++
  }
  profile.push({x,thumb,fingers,palm})
 }
 const radius=Math.round(width*.56)
 let peak=0,center
 for(const p of profile){
  let t=0,f=0,b=0
  for(const q of profile)if(Math.abs(q.x-p.x)<=radius){
   t+=q.thumb;f+=q.fingers;b+=q.palm
  }
  const score=f+Math.min(b,f*2)+Math.min(t,f)
  if(b>width*.55&&f>width*.48&&score>peak){peak=score;center=p.x}
 }
 if(!center)return null
 const area=profile.filter(p=>Math.abs(p.x-center)<width*1.45)
 function quantile(key,q){
  const total=area.reduce((n,p)=>n+p[key],0)
  if(total<width*.45)return null
  let target=total*q
  return area.find(p=>(target-=p[key])<=0)?.x
 }
 const thumb=quantile('thumb',.5),edge=quantile('fingers',.90)
 if(edge==null)return null
 const contact=quantile('fingers',.5)
 const hand=contact+lean*width*.5
 const boundary=thumb!=null&&Math.abs(thumb-edge)<width*1.15?mix(edge,thumb,.38):edge
 // A fingertip can sit on the body side of the wire in projection.
 // Allow a small margin measured in local fret widths, not pixels.
 const slot=wires.findIndex((x,i)=>x<=boundary+.18*((wires[i-1]??nut)-x))
 if(slot<0)return null
 const index=Math.max(1,Math.min(19,slot+1))
 return {...board,hand,index,thumb,fingerEdge:edge}
}

// Keep only repeated instrument detections when a hand cannot be located.
// Partial or distant necks must never acquire synthetic fret numbers.
export function instrumentOnly(classic,other,shots,mixed,wire){
 return other.map((observation,i)=>{
  if(mixed.has(i))return null
  const adjacent=[]
  for(let j=i-2;j<=i+2;j++)if(j!==i&&shots[i]===shots[j]&&!mixed.has(j))adjacent.push(j)
  const before=other[i-1]?.glints,after=other[i+1]?.glints
  let g=observation.glints
  const same=j=>shots[j]===shots[i]&&!mixed.has(j)
  // Cropping changes the endpoints. Confirm the shared portion directly.
  const aligned=(a,b)=>a.wires.filter((x,k)=>!a.inferred?.includes(k)&&
    b.wires.some((y,l)=>!b.inferred?.includes(l)&&Math.abs(y-x)<2.6)).length>=7
  // Only bridge a single missed measurement with a near-static pose
  // on both sides. Never propagate through a cut or cross-fade.
  if(!g&&same(i-1)&&same(i+1)&&before?.edge&&after?.edge&&
     Math.abs(before.m-after.m)<.035&&aligned(before,after)&&
     Math.abs(before.c-after.c+350*(before.m-after.m))<5&&
     Math.abs(before.edge.slope-after.edge.slope)<.055){
   g={...before,heldGrid:true}
  }
  if(g&&adjacent.some(j=>{
   const b=other[j].glints
   return b&&Math.abs(g.m-b.m)<.09&&Math.abs(g.c-b.c+350*(g.m-b.m))<12&&
    Math.abs(g.heel-b.heel)<24&&Math.abs(g.width-b.width)<7
  })){
   if(!g.edge)return g
   const votes=[]
   for(const sign of [-1,1])for(let n=1;n<=4;n++){
    const j=i+sign*n
    if(!same(j)||!other[j])break
    const ref=other[j].glints
    if(ref?.twelve==null||Math.abs(ref.m-g.m)>.08||
       Math.abs(ref.c-g.c+350*(ref.m-g.m))>10)continue
    const drift=g.nut-ref.nut
    if(Math.abs(drift)>5&&!aligned(g,ref))continue
    const x=ref.wires[ref.twelve]+(Math.abs(drift)<=5?drift:0)
    const k=g.wires.findIndex(u=>Math.abs(u-x)<3.6)
    if(k>=0&&k+1<g.wires.length)votes.push(k)
   }
   const k=g.twelve??votes[0]
   if(k!=null&&votes.every(v=>v===k)&&(g.twelve!=null||votes.length>=2))
    return {...g,anchor:k}
   return g
  }
  const a=classic[i]
  if(a?.fit>=220&&a.score>=6&&a.D>=7&&adjacent.filter(j=>{
   const b=classic[j]
   return b?.fit>=220&&Math.abs(a.F-b.F)<18&&Math.abs(a.D-b.D)<1.4&&Math.abs(a.S-b.S)<.1&&Math.abs(a.Y-b.Y)<18
  }).length>=2){
   const {F,D,K,Y,S,nut}=a
   const width=4.35*D*(1-S*K)
   if(width>0){
    const x=f=>wire(F,D,nut,22-f)-19*K
    return {heel:x(22),nut:x(nut?0:10),width,lean:K/(1-S*K),m:S,c:Y-300*S+19*S*K+width/2,
     wires:Array.from({length:22},(_,k)=>x(k+1)).slice(nut?0:9),partial:!nut,limited:!nut}
   }
  }
  const short=observation.short
  if(short&&adjacent.some(j=>{
   const b=other[j].short
   return b&&Math.abs(b.m-short.m)<.13&&Math.abs(b.c-short.c+short.heel*(b.m-short.m))<16&&
    Math.min(b.nut,short.nut)-Math.max(b.heel,short.heel)>15
  }))return short
  for(const key of ['nut','angle','outline']){
   const b=observation[key]
   if(!b)continue
   if(adjacent.filter(j=>compatible(b,other[j][key])).length>=2)
    return {...b,partial:true}
  }
  return null
 })
}

// A cropped, light fretboard can still show the four single dots at
// 21/19/17/15, the octave gap and the next single dots at 9/7.
// Work in red-channel contrast so amber stage light preserves detail.
export function inlayGrid(px,flip=0){
 const red=(x,y)=>px[4*(600*Math.round(y)+(flip?599-Math.round(x):Math.round(x)))]
 const dots=[]
 for(let y=12;y<438;y++)for(let x=12;x<588;x++){
  const v=red(x,y)
  if(v>170||v<10||red(x,y-4)<v+54||red(x,y+4)<v+54)continue
  let n=0
  for(const [a,b] of [[4,0],[-4,0],[3,3],[-3,-3],[3,-3],[-3,3]])if(red(x+a,y+b)>v+54)n++
  if(n<5)continue
  if([-1,1].some(s=>[1,2,3,4].some(k=>red(x+s*k,y+s*5)<v+37)))continue
  const d=dots.find(d=>Math.abs(d.x-x)<5&&Math.abs(d.y-y)<5)
  if(!d)dots.push({x,y,v})
  else if(d.v>v)Object.assign(d,{x,y,v})
  if(dots.length>80)return null
 }
 let best=null,score=0
 for(const a of dots)for(const b of dots){
  const span=b.x-a.x,m=(b.y-a.y)/span
  if(span<49||span>200||Math.abs(m)>1.1)continue
  const c=a.y-m*a.x
  const near=x=>dots.find(p=>Math.abs(p.x-x)<4.5&&Math.abs(p.y-m*p.x-c)<7)
  for(let q=1.03;q<1.09;q+=.002){
   const x=f=>a.x+span*(q**(21-f)-1)/(q**6-1)
   if(!near(x(19))||!near(x(17)))continue
   const extra=[9,7,5,3].filter(f=>near(x(f)))
   if(!extra.length)continue
   const far=near(x(extra.at(-1)))
   // A small error in the line through the four body-side dots grows
   // across the hand. Refit the axis using the most distant visible dot.
   const slope=(far.y-a.y)/(far.x-a.x),intercept=a.y-slope*a.x
   const width=(x(20)-a.x)*4.6,lean=-slope/(1+slope*slope)
   const wires=Array.from({length:22},(_,i)=>x(i+1.5))
   const first=Math.max(1,extra.at(-1)-1)
   // Sample across the full length of each wire. A dark dot alone
   // cannot explain sustained contrast on both sides of the hand.
   let hits=0,quality=extra.length
   for(let f=first;f<=21;f++){
    if(f>10&&f<14)continue
    const u=wires[f-1]
    if(u<10||u>589)continue
    let peak=0,shift=0
    for(let dx=-3;dx<=3;dx++){
     let contrast=0,count=0
     for(let h=-.37*width;h<=.37*width;h+=3){
      const X=Math.round(u+dx+h*lean),Y=Math.round(slope*X+intercept+h)
      if(X<5||X>=595||Y<0||Y>=450)continue
      const l=(Y*600+(flip?599-X:X))*4
      const left=px[l-16]+px[l-15],right=px[l+16]+px[l+17]
      contrast+=Math.min(left,right)-px[l]-px[l+1]
      count++
     }
     const value=contrast/count-3*Math.abs(dx)
     if(count>=6&&value>peak){peak=value;shift=dx}
    }
    if(peak<26)continue
    if(f>=16)hits++
    quality+=Math.min(1,peak/55)*(1-.18*Math.abs(shift))
    wires[f-1]+=shift*.8
   }
   if(hits<4||quality<=score)continue
   score=quality
   best={heel:wires[21],nut:wires[first-1],m:slope,c:intercept,width,lean,wires,first,inlays:true,wireFit:4,q,origin:a.x,pitch:x(19)-a.x,flip}
  }
 }
 return best
}

// Compare the same fret across frames even when the crop changes.
export function stableInlays(grids,shots,mixed){
 return grids.map((a,i)=>{
  if(!a||mixed.has(i))return null
  const similar=j=>{
   const b=grids[j]
   return b&&shots[i]===shots[j]&&!mixed.has(j)&&Math.abs(a.m-b.m)<.105&&
    Math.abs(a.width-b.width)<8&&a.fromHeel===b.fromHeel&&Math.abs(a.wires[a.fromHeel?15:8]-b.wires[b.fromHeel?15:8])<22&&
    Math.abs(a.c-b.c+350*(a.m-b.m))<20
  }
  const peers=[i-1,i+1].filter(similar)
  if(!peers.length)return null
  if(a.hand!=null&&!peers.some(j=>Math.abs(grids[j].hand-a.hand)<a.width*.5&&Math.abs(grids[j].index-a.index)<=1)){
   const {hand,thumb,index,...geometry}=a
   return geometry
  }
  return a
 })
}

// On a brightly lit neck, the hand can cast a broad shadow across
// the strings even when skin and wood have nearly identical colour.
export function inlayHand(px,board){
 if(!board)return null
 const {width,m,c,lean,heel,nut,wires,flip}=board
 const light=(x,h)=>{
  const u=Math.round(x+lean*h),y=Math.round(m*u+c+h)
  if(u<0||u>=600||y<0||y>=450)return NaN
  const i=4*(600*y+(flip?599-u:u))
  return px[i]+px[i+1]
 }
 const contacts=[],thumbs=[]
 for(let x=Math.ceil(heel+width);x<Math.min(597,nut);x++){
  let shadow=0,palm=0,thumb=0
  for(let i=0;i<8;i++){
   if(light(x,width*(i-3)*.072)<199)shadow++
   if(light(x,width*(.68+i*.047))>287)palm++
   if(light(x,-width*(.62+i*.042))>287)thumb++
  }
  if(shadow>=4&&palm>=4)contacts.push(x)
  if(thumb>=4)thumbs.push(x)
 }
 if(contacts.length<width*.4)return board
 const hand=median(contacts)
 const fingers=contacts.filter(x=>Math.abs(x-hand)<width)
 const above=thumbs.filter(x=>Math.abs(x-hand)<width*1.12)
 if(fingers.length<width*.4)return board
 // In a cropped view the thumb can be outside the image. A local
 // shadow with palm below gives a weaker, unconfirmed hand region.
 if(above.length<width*.12||above.length>width*.75){
  const centre=wires.findIndex(x=>x<hand)+1
  if(contacts.length>1.55*width||centre<=board.first+1||centre>21)return board
  return {...board,shadow:centre-1.5}
 }
 const thumb=median(above),edge=fingers[Math.floor(.74*fingers.length)]
 const index=wires.findIndex(x=>x<edge)+1
 if(index<=board.first||index>19||Math.abs(thumb-edge)>width*.7)return board
 return {...board,hand,thumb:thumb+width*lean/2,index}
}

// Close-ups can lose every marker except 21 and 19. Check for the
// end of the wood beside the pickup, crossing wires and parallel strings.
export function heelGrid(px,flip=0,match=null){
 const at=(x,y)=>4*(Math.round(y)*600+(flip?599-Math.round(x):Math.round(x)))
 const dots=[]
 for(let y=14;y<436;y+=2)for(let x=70;x<545;x+=2){
  const i=at(x,y),v=px[i]
  if(v<35||v>158||px[i+1]>92)continue
  if(px[i-28]<v+65||px[i+28]<v+65||px[i+16800]<v+65||px[i-16800]<v+65)continue
  if([-1,1].some(s=>[1,2,3,4,5,6,7,8].some(k=>px[at(x+s*k,y+s*8)]<v+35)))continue
  let n=0,sx=0,sy=0
  for(let j=-6;j<=6;j++)for(let k=-6;k<=6;k++){
   if(px[at(x+k,y+j)]<v+38){n++;sx+=x+k;sy+=y+j}
  }
  if(n<32||n>132||dots.some(p=>Math.hypot(p.x-x,p.y-y)<6))continue
  dots.push({x:sx/n,y:sy/n})
  if(dots.length>50)return null
 }
 let best=null,score=0
 for(const a of dots)for(const b of dots){
  const span=b.x-a.x,m=(b.y-a.y)/span
  if(span<31||span>68||Math.abs(m)>.95)continue
  const c=a.y-m*a.x,lean=-m/(1+m*m),width=span*2.52
  const sample=(x,h)=>{
   const u=x+lean*h,y=m*u+c+h
   if(u<1||u>598||y<1||y>448)return -1
   return at(u,y)
  }
  // A distinct colour change must persist across the heel.
  let boundary=0,heel
  for(let x=a.x-span*1.12;x<a.x-span*.56;x++){
   let contrast=0
   for(let h=-.32*width;h<=width*.32;h+=4){
    const l=sample(x-5,h),r=sample(x+5,h)
    if(l>=0&&r>=0)contrast+=Math.min(px[l+1],px[sample(x-9,h)+1])-Math.max(px[r+1],px[sample(x+9,h)+1])
   }
   if(contrast>boundary){boundary=contrast;heel=x}
  }
  if(boundary<width*6)continue
  // String ridges remain parallel in the projected coordinate system.
  const profile=[]
  for(let h=-Math.round(width*.49);h<=width*.49;h++){
   let sum=0
   for(let x=a.x-span*.43;x<b.x+span*.34;x+=2)sum+=px[sample(x,h)+1]
   profile.push(sum/(span*.885))
  }
  let ridges=0
  for(let gap=width*.14;gap<width*.21;gap+=.5)for(let off=-5;off<=5;off++){
   let hits=0
   for(let s=0;s<6;s++){
    const k=Math.round(profile.length/2+off+(s-2.5)*gap)
    if(Math.abs(profile[k]-(profile[k-3]+profile[k+3])/2)>7)hits++
   }
   ridges=Math.max(ridges,hits)
  }
  if(ridges<4)continue
  const reference=match?.({origin:a.x,pitch:span,m,c,lean,flip})
  for(let q=1.04;q<=1.075;q+=.002){
   const wires=Array.from({length:22},(_,i)=>a.x+span*(q**(19.5-i)-1)/(q*q-1))
   let hits=0,weight=0
   for(let f=21;f>=11;f--){
    const u=wires[f-1]
    let peak=0,delta=0
    for(let dx=-3;dx<=3;dx++){
     let contrast=0,count=0
     for(let h=-.42*width;h<=.41*width;h+=3){
      const i=sample(u+dx,h)
      if(i<24||i>=px.length-24)continue
      contrast+=Math.min(px[i-20]+px[i-19],px[i+20]+px[i+21])-px[i]-px[i+1]
      count++
     }
     const value=contrast/count-4*Math.abs(dx)
     if(count>=9&&value>peak){peak=value;delta=dx}
    }
    if(peak<23)continue
    if(f>=18)hits++
    weight+=Math.min(1,peak/70)*(1-.15*Math.abs(delta))
    wires[f-1]+=delta*.7
   }
   const assisted=hits===3&&reference&&Math.abs(q-reference.q)<.012
   const quality=weight-.15*Math.abs(q-(assisted?reference.q:1.059))/.01
   if((hits<4&&!assisted)||quality<2.4)continue
   if(best&&(!!assisted===!!best.profileFit?quality<=score:assisted))continue
   score=quality
   const first=wires.findIndex(x=>x<595)+1
   best={heel,nut:wires[first-1],width,m,c,lean,wires,first,inlays:true,fromHeel:true,profileFit:assisted?reference.count:0,wireFit:4,q,origin:a.x,pitch:span,flip}
  }
 }
 // Clip the projection at horizontal letterboxing in screen recordings.
 if(best){
  let top=0
  for(;top<120;top++){
   let active=0
   for(let x=20;x<600;x+=12)if(px[at(x,top)]>32)active++
   if(active>=4)break
  }
  if(top<120)best.clipTop=top
 }
 return best
}

// Express the neck joint, wood and inlays in units of the 21–19 marker
// distance. Only measurements survive a camera change, never screen positions.
function neckSignature(px,{origin,pitch,m,c,lean,flip}){
 const values=[]
 for(const u of [-1.2,-.48,0,.5,1,1.45])for(const v of [-.58,0,.58]){
  let r=0,g=0,b=0
  for(const du of [-.08,0,.08])for(const dv of [-.08,0,.08]){
   const h=(v+dv)*pitch,x=origin+(u+du)*pitch+lean*h,y=m*x+c+h
   if(x<0||x>599||y<0||y>449)return null
   const i=4*(Math.round(y)*600+(flip?599-Math.round(x):Math.round(x)))
   r+=px[i];g+=px[i+1];b+=px[i+2]
  }
  values.push(r/9,g/9,b/9)
 }
 return values
}

export function guitarModel(){
 const library=[]
 let previous
 function remember(board,signature,shot){
  const last=previous
  previous=signature?{board,signature,shot}:null
  if(!previous||!last||last.shot!==shot||Math.abs(board.origin-last.board.origin)>24||
     Math.abs(board.m-last.board.m)>.1||Math.abs(board.pitch/last.board.pitch-1)>.18)return
  library.push(last)
  if(library.length>64)library.shift()
 }
 return {read(px,flip,shot){
  const match=pair=>{
   if(library.length<2)return null
   const sig=neckSignature(px,pair)
   if(!sig)return null
   const fits=library.filter(ref=>ref.board.flip===flip&&
    sig.reduce((sum,v,i)=>sum+Math.abs(v-ref.signature[i]),0)/sig.length<31)
   if(fits.length<2)return null
   const rates=fits.map(r=>r.board.q).sort((a,b)=>a-b)
   return {count:rates.length,q:rates[Math.floor(rates.length/2)]}
  }
  const board=inlayGrid(px,flip)??heelGrid(px,flip,match)
  // A recovery must never teach the next recovery.
  remember(board,board&&!board.profileFit?neckSignature(px,board):null,shot)
  return inlayHand(px,board)
 }}
}

// Inlay and heel detectors measure x at the neck centre. Older maple
// and outline grids use the top edge. Heights here start at the top.
// Fret numbers are known for full grids, inlay or heel fits and for
// glint grids anchored on the 12th fret double dots.
export function numberedBoard(b){
 if(!b?.wires?.length||b.outline)return false
 if(b.anchor!=null||b.inlays)return true
 return !b.partial&&!b.glints&&!b.angled&&!b.short
}

export function overlayPoint({inlays,width,lean,m,c,flip,edge,heel,motion},x,h){
 // Saved maple maps through 27.0 used a numeric edge for fingertip x.
 if(Number.isFinite(edge?.height)&&Number.isFinite(edge?.slope))h*= (edge.height+edge.slope*(x-heel))/(width*(1-edge.slope*lean))
 const u=x+(h-(inlays?width/2:0))*lean
 const v=m*u+c-width/2+h
 if(!motion)return [flip?599-u:u,v]
 const {a,b,tx,ty}=motion,X=a*u-b*v+tx
 return [flip?599-X:X,b*u+a*v+ty]
}

// At a grazing angle perspective can cancel most of the increase in
// fret spacing. Trace glints directly, without assigning fret numbers.
export function glintGrid(lum,Y,m){
 if(Math.abs(m)<.16)return null
 let best=null,score=0
 const axis=-m/(1+m*m)
 for(let k=-3;k<=3;k++){
  const lean=axis+k*.045,peaks=[]
  for(let x=145;x<570;x++){
   let sum=0
   for(let h=4;h<=32;h+=2){
    const u=Math.round(x+lean*h),y=Math.round(Y+m*(u-300)+h)
    if(y<24||y>=420)continue
    const i=y*600+u
    sum+=lum[i]-(lum[i-2]+lum[i+2])/2
   }
   if(sum<135)continue
   const last=peaks.at(-1)
   if(last&&x-last.x<6){
    if(sum>last.sum)peaks[peaks.length-1]={x,sum}
   }else peaks.push({x,sum})
  }
  for(let i=0;i+6<peaks.length;i++){
   const seed=peaks.slice(i,i+7)
   const gap=(seed[6].x-seed[0].x)/6
   if(gap<7||gap>16||seed.some((a,j)=>Math.abs(a.x-seed[0].x-gap*j)>1.6)||
      seed.filter(p=>p.sum>450).length<5)continue
   const extend=sign=>{
    let misses=0
    while(misses<3&&seed.length<22){
     const edge=sign>0?seed.at(-1):seed[0]
     const expected=edge.x+sign*(misses+1)*gap
     const p=peaks.find(p=>Math.abs(p.x-expected)<2+misses*.65)
     if(!p){misses++;continue}
     if(sign>0)seed.push(p);else seed.unshift(p)
     misses=0
    }
   }
   extend(-1);extend(1)
   const quality=seed.reduce((s,p)=>s+Math.min(900,p.sum),0)
   if(quality<=score)continue
   score=quality
   const width=Math.min(50,gap*5),wires=seed.map(p=>p.x).reverse()
   best={m,c:Y-300*m+width/2,width,lean,heel:wires.at(-1),nut:wires[0],
    partial:true,glints:true,wires}
  }
 }
 return best
}

// Work in screen columns relative to the measured bass edge. A projected
// straight treble edge has a linear offset from it, even under perspective.
export function fitEdges(board,px,flip){
 if(!board)return null
 const {m,c,width,heel,nut,lean,wires}=board
 const span=nut-heel,top=x=>m*x+c-width/2
 const at=(x,y)=>4*(600*Math.round(y)+(flip?599-Math.round(x):Math.round(x)))
 if(span<95)return board
 const samples=[]
 for(let x=Math.ceil(heel+span*.18);x<nut+width*lean;x+=2){
  if(x<2||x>=598)continue
  const t=(x-heel)/span
  let best=0,h=0
  for(let d=Math.round(width*(1.15-t*.42));d<=width*(1.96-.81*t);d++){
   const y=Math.round(top(x))+d
   if(y<6||y>=444)continue
   const i=at(x,y),inside=px[i-7200],outside=px[i+7200]
   if(inside<83||outside>100||px[i+12000]>110)continue
   const contrast=Math.min(inside,px[i-12000])-Math.max(outside,px[i+12000])
   const score=contrast+Math.min(55,px[i-2400]-px[i+2400])
   if(contrast>44&&score>best){best=score;h=y-top(x)}
  }
  if(best)samples.push({x,h})
 }
 let best=0,edge
 for(const a of samples)for(const b of samples){
  if(b.x-a.x<span*.37)continue
  const slope=(b.h-a.h)/(b.x-a.x),height=a.h-slope*(a.x-heel)
  if(slope>0||slope<-.33||height<width*1.04||height>width*2.15||
     height+slope*span<width*.64||height+slope*span>width*1.3)continue
  let left=0,right=0,quality=0
  for(const s of samples){
   const error=Math.abs(height+slope*(s.x-heel)-s.h)
   if(error>3)continue
   if(s.x<heel+span*.55)left++
   if(s.x>heel+span*.74)right++
   quality+=1-error/4
  }
  if(left>=4&&right>=4&&quality>best){edge={height,slope};best=quality}
 }
 // Fill only interior gaps bounded by measured wires. Use local spacing
 // on each side to avoid extrapolating into the headstock.
 const gaps=wires.slice(1).map((x,i)=>wires[i]-x)
 const projected=[wires[0]],inferred=[]
 for(let i=0;i<gaps.length;i++){
  const local=gaps.slice(Math.max(0,i-4),i+5).filter(g=>g>0&&g<width*.34)
  const n=Math.round(gaps[i]/median(local))
  if(i>0&&i<gaps.length-1&&local.length>=3&&n>=2&&n<=3&&
     Math.abs(gaps[i]/n-median(local))<1.55){
   for(let k=1;k<n;k++){
    inferred.push(projected.length)
    projected.push(wires[i]-gaps[i]*k/n)
   }
  }
  projected.push(wires[i+1])
 }
 const fit={...board,edge,wires:projected,inferred}
 if(!edge)return fit
 // Inlays sit between wires. Require two separate dark spots inside
 // the same cell plus another dot three frets away on the body side.
 const profiles=projected.slice(1).map((x,j)=>{
  const mid=(x+projected[j])/2
  return Array.from({length:41},(_,k)=>{
   const [u,y]=overlayPoint(fit,mid,width*k/40)
   if(u<2||u>597||y<0||y>449)return NaN
   const i=at(u,y)
   return (px[i-4]+px[i]+px[i+4])/3
  })
 })
 function dot(row,position){
  let contrast=0
  if(!row)return 0
  for(let k=position-2;k<=position+2;k++){
   const centre=(row[k-1]+2*row[k]+row[k+1])/4
   const wood=Math.min(row[k-6],row[k+6])
   if(wood>105&&centre<125)contrast=Math.max(contrast,wood-centre)
  }
  return contrast
 }
 const matches=[]
 for(let j=0;j+3<profiles.length;j++){
  const row=profiles[j]
  if(dot(row,10)>38&&dot(row,31)>25&&dot(profiles[j+3],21)>40&&
     row[20]>120&&!inferred.includes(j)&&!inferred.includes(j+1))matches.push(j)
 }
 if(matches.length===1)fit.twelve=matches[0]
 return fit
}
