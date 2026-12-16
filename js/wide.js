// Low-resolution fallback for visible necks without resolved fret wires.
// Work in the same 600 x 450 projection as the close-up tracker.
export function wideBoards(px,flip){
 return [bandFit(px,flip,false),bandFit(px,flip,true)]
}
export function wideNeck(px,flip,candidates=wideBoards(px,flip)){
 for(const board of candidates){
  const hand=board&&wideHand(px,flip,board)
  if(hand)return hand
 }
 return null
}
function bandFit(px,flip,small){
 const warm=(x,y)=>{
  const i=(y*600+(flip?599-x:x))*4,r=px[i],g=px[i+1],b=px[i+2]
  return r>56&&r>g*1.26&&r>b*1.42&&g>16
 }
 // Fit the longest narrow band of wood / skin colour in the neck half.
 const points=[],step=small?2:3
 for(let x=small?155:215;x<595;x+=step){
  for(let y=85;y<396;y++){
   if(!warm(x,y))continue
   const top=y
   while(y<405&&warm(x,y))y++
   if(y-top>=(small?3:5)&&y-top<=(small?11:22))points.push([x,(top+y)/2,y-top])
  }
 }
 if(points.length<(small?23:32)||points.length>450)return null
 let score=0,line
 for(let j=0;j<points.length;j+=Math.max(3,Math.ceil(points.length/50))){
  const [x,y]=points[j]
  for(let k=j+1;k<points.length;k+=4){
   const [u,v]=points[k]
   if(u-x<(small?62:108)||small&&u-x>165)continue
   const m=(v-y)/(u-x),c=y-m*x
   if(m<-1.35||m>.62)continue
   let n=0
   for(const [a,b] of points)if((!small||a>=x-35&&a<=u+35)&&Math.abs(m*a+c-b)<(small?3:5))n++
   if(n>score){score=n;line=[m,c,x,u]}
  }
 }
 if(score<(small?24:31))return null
 const [m,c,left,right]=line,Y=x=>Math.round(m*x+c)
 const band=points.filter(([x,y])=>(!small||x>=left-35&&x<=right+35)&&Math.abs(y-Y(x))<(small?3.5:6))
 const tip=band.at(-1)[0],span=tip-band[0][0]
 if(span<(small?75:135)||tip>=590||score*step<span*(small ? .58:.46))return null
 const width=band.map(p=>p[2]).sort((a,b)=>a-b)[Math.floor(band.length/2)]
 const base=band.find(([x],i)=>x>=tip-width*18&&band[i+4]?.[0]-x<=width*2)?.[0]
 return {m,c,tip,width,small,base}
}
function wideHand(px,flip,{m,c,tip,width,small,base}){
 const Y=x=>Math.round(m*x+c)
 const warm=(x,y)=>{
  const i=(y*600+(flip?599-x:x))*4,r=px[i],g=px[i+1],b=px[i+2]
  return r>56&&r>g*1.26&&r>b*1.42&&g>16
 }
 // Stop at the broad body, ignoring narrow edges on the picking arm.
 const arm=small?null:wristAxis(px,flip,tip,Y,width)
 const heel=arm?Math.max(0,Math.round(tip-20*width)):base
 const len=tip-heel
 if(!heel||len/width<9||len<(small?73:125)||small&&(len>143||width>9||warm(tip+5,Y(tip+5))))return null
 const nut=Math.round(tip-.26*len)
 // Look for a hand wrapping around the strip, measuring excess coverage
 // on both sides relative to the typical neck width.
 let votes=[]
 for(let x=heel+Math.round(len*.14);x<nut;x++){
  let top=0,bottom=0
  for(let i=Math.ceil(width*.58);i<width*1.65;i++){
   if(warm(x,Y(x)-i))top++
   if(warm(x,Y(x)+i))bottom++
  }
  votes.push([x,top,bottom])
 }
 let best=0,hand
 const radius=Math.round(width*.9)
 for(let j=0;j<votes.length;j++){
  let a=0,b=0
  for(let k=Math.max(0,j-radius);k<=Math.min(votes.length-1,j+radius);k++){
   a+=votes[k][1];b+=votes[k][2]
  }
  const q=(Math.min(a,b)*2+Math.max(a,b))/(width*(2*radius+1))
  const clear=side=>votes.slice(...side).filter(([,a,b])=>a+b<width*.35).length
  if(clear([Math.max(0,j-3*radius),Math.max(0,j-radius)])<radius*.65)continue
  if(clear([j+radius,j+3*radius])<radius*.4)continue
  if(q>best){best=q;hand=votes[j][0]}
 }
 if(arm){hand=arm.x;best=1}
 if(best<(small ? .28:.16))return null
 const fraction=(nut-hand)*.72/(nut-heel)
 const index=Math.max(1,Math.round(-12*Math.log2(1-fraction)-1))
 return {heel,tip,nut,hand,index,width,m,c,best,small,arm}
}

// Require several independent video observations in the same shot.
// A dissolve or missing observation never creates a new anchor.
export function stableNecks(raw,shots,mixed){
 return raw.map((r,i)=>{
  if(!r||mixed.has(i))return null
  const nearby=[],wrists=[]
  for(let j=i-3;j<=i+3;j++){
   const q=raw[j]
   if(!q||mixed.has(j)||shots[j]!==shots[i]||Math.abs(q.tip-r.tip)>36||
     Math.abs(q.hand-r.hand)>27||Math.abs(q.m-r.m)>.16||Math.abs(q.index-r.index)>2)continue
   if(!!r.outline!==!!q.outline||!!r.maple!==!!q.maple||!!r.head!==!!q.head||!!r.arm!==!!q.arm)continue
   if(q.arm)wrists.push(q.hand)
   nearby.push(q.index)
  }
  if(nearby.length<(r.head?2:r.outline?3:r.small?5:4))return null
  const hand=wrists.length?Math.round((r.hand+wrists.sort((a,b)=>a-b)[wrists.length>>1])/2):r.hand
  return {...r,hand,index:nearby.sort((a,b)=>a-b)[nearby.length>>1]}
 })
}

export function constrainWide(ms,rows,strings){
 for(let i=0,j;i<ms.length;i=j){
  const m=ms[i],w=rows[i][15]
  j=i+1
  if(!w||w.small||!m)continue
  while(ms[j]===m&&rows[j]?.[15]&&!rows[j][15].small&&Math.abs(rows[j][15].index-w.index)<=1)j++
  const fits=n=>strings.some(o=>n===o||n-o>=Math.max(1,w.index-2)&&n-o<=w.index+5)
  if(fits(m))continue
  // A competing band pitch is not evidence for jumping up the neck.
  // Only accept an octave correction with measured lower partials.
  let support=0
  for(let k=Math.max(0,i-2);k<Math.min(rows.length,j+2);k++){
   if(rows[k][14]?.some(p=>p[0]===m-12))support++
  }
  ms.fill(fits(m-12)&&support>=Math.max(2,(j-i)*.25)?m-12:0,i,j)
 }
}

// Only bridge short gaps bounded by consistent observations. Propagate
// the rough position, never synthetic pixels or an invented fret grid.
export function bridgeHints(wide,shots,mixed){
 const hints=wide.map(w=>w?.index??null)
 let prev=null
 for(let i=0;i<wide.length;i++){
  if(mixed.has(i)||shots[i]!==shots[i-1])prev=null
  const w=wide[i]
  if(!w)continue
  if(prev!=null&&i-prev<=10&&Math.abs(w.index-wide[prev].index)<=2&&
     Math.abs(w.m-wide[prev].m)<.35&&Math.abs(w.hand-wide[prev].hand)<65){
   for(let j=prev+1;j<i;j++)hints[j]=Math.round(wide[prev].index+(w.index-wide[prev].index)*(j-prev)/(i-prev))
  }
  prev=i
 }
 return hints
}

// Two compatible detections can inform phrase scoring even when they are
// too sparse for a visible overlay or to reject any detected pitch.
export function roughHints(raw,wide,shots,mixed){
 const hints=bridgeHints(wide,shots,mixed)
 return hints.map((v,i)=>{
  if(v!=null||mixed.has(i))return v
  const matches=[]
  for(let j=Math.max(0,i-5);j<Math.min(raw.length,i+6);j++){
   if(raw[j]&&shots[j]===shots[i]&&!mixed.has(j))matches.push(raw[j])
  }
  for(const r of matches){
   const similar=matches.filter(q=>Math.abs(q.tip-r.tip)<32&&Math.abs(q.hand-r.hand)<30&&
    Math.abs(q.index-r.index)<=2&&Math.abs(q.m-r.m)<.18&&Math.abs(q.width-r.width)<=4)
   if(similar.length>=(r.small?3:2))return Math.round(similar.reduce((sum,w)=>sum+w.index,0)/similar.length)
  }
  return null
 })
}

// Follow a contrasting wrist back toward the underside of the neck.
// Sample in coordinates parallel to the strings. Require both flanks
// to stay visible so a shirt edge alone cannot look like a forearm.
function wristAxis(px,flip,tip,Y,width){
 const light=(x,d)=>{
  x=Math.round(x)
  const i=(600*(Y(x)+Math.round(d))+(flip?599-x:x))*4
  return (px[i]+2*px[i+1]+px[i+2])/4
 }
 let winner=null,score=0
 for(let x=Math.max(120,Math.round(tip-16*width));x<tip-5*width;x+=2){
  for(const slope of [-.45,-.25,0,.25,.45,.65,.85,1]){
   let total=0,visible=0
   for(let j=0;j<7;j++){
    const d=width*(1.45+j*.43),u=x+slope*(d-width)
    const center=(light(u,d)+light(u-.42*width,d)+light(u+.42*width,d))/3
    const flank=side=>(light(u+side*width*1.65,d)+light(u+side*width*2.1,d))/2
    const l=flank(-1),r=flank(1)
    const contrast=Math.min(l,r)-center
    if(contrast>33)visible++
    total+=Math.max(-50,Math.min(130,contrast))
   }
   if(visible>=5&&total>score&&total>360){
    score=total;winner={x,slope}
   }
  }
 }
 return winner
}

// Track textured patches on both sides of the palm independently.
// Estimate camera motion from the guitar, then measure residual palm
// motion along the strings. Keep only the previous video sample.
function matchPatch(a,b,x,y,flip){
 x=Math.round(x);y=Math.round(y)
 const at=(x,y)=>4*(600*y+(flip?599-x:x))
 if(x<14||y<14||x>585||y>435)return
 const ref=[]
 let low=255,high=0
 for(let v=-12;v<=12;v+=3)for(let u=-12;u<=12;u+=3){
  const p=at(x+u,y+v),l=a[p]+a[p+1]
  ref.push(l);low=Math.min(low,l);high=Math.max(high,l)
 }
 if(high-low<75)return
 let best=Infinity,dx=0,dy=0
 function search(cx,cy,r,step){
  for(let j=cy-r;j<=cy+r;j+=step)for(let i=cx-r;i<=cx+r;i+=step){
   if(x+i<13||x+i>586||y+j<13||y+j>436)continue
   let error=.85*(i*i+j*j),k=0
   for(let v=-12;v<=12&&error<best;v+=3)for(let u=-12;u<=12;u+=3){
    const p=at(x+i+u,y+j+v)
    error+=Math.abs(b[p]+b[p+1]-ref[k++])
   }
   if(error<best){best=error;dx=i;dy=j}
  }
 }
 search(0,0,24,3);search(dx,dy,2,1)
 if(best<81*54)return {dx,dy}
}
export function followWrist(prev,px,w,raw,flip){
 if(!w?.arm||!prev||w.small||(w.age||0)>=40)return raw
 const {m,c,hand:x,width}=w,y=m*x+c
 const palm=matchPatch(prev,px,x,y+width*.68,flip)
 if(!palm)return raw
 const links=[]
 for(const mult of [-6,-4,4,6,8]){
  const u=Math.round(width*mult)
  const p=matchPatch(prev,px,x+u,y+m*u,flip)
  if(p)links.push({u,...p})
 }
 const fits=[]
 for(const l of links)for(const r of links){
  if(l.u>=0||r.u<=0)continue
  const sx=(r.dx-l.dx)/(r.u-l.u),sy=(r.dy-l.dy)/(r.u-l.u)
  if(Math.abs(sx)>.12||Math.abs(sy)>.14)continue
  const dx=l.dx-l.u*sx,dy=l.dy-l.u*sy
  const error=Math.abs(palm.dy-dy-(m+sy)*(palm.dx-dx))
  if(error>width*.7)continue
  const count=links.filter(p=>Math.hypot(p.dx-dx-p.u*sx,p.dy-dy-p.u*sy)<3).length
  fits.push({dx,dy,sx,sy,score:count-.1*error})
 }
 if(!fits.length&&links.length>=2){
  const aligned=links.filter(p=>Math.hypot(p.dx-palm.dx,p.dy-palm.dy)<6)
  if(aligned.length>=2)fits.push({...palm,sx:0,sy:0})
 }
 if(!fits.length)return raw
 const {dx,dy,sx,sy}=fits.sort((a,b)=>b.score-a.score)[0]
 const move=u=>u+dx+(u-x)*sx
 let hand=x+palm.dx,heel=move(w.heel),nut=move(w.nut),tip=move(w.tip)
 const slope=(m+sy)/(1+sx),size=width*(1+sx)
 if(raw?.arm&&Math.abs(raw.hand-hand)<size*1.8)hand=.65*hand+.35*raw.hand
 const intercept=y+dy-slope*(x+dx)
 // Reject drift onto sleeves or stationary background.
 let wood=0
 for(let j=-6;j<=7;j++){
  const u=Math.round(hand+j*size)
  if(u<0||u>=600||Math.abs(j)<2)continue
  for(const offset of [-.4,0,.4]){
   const v=Math.round(u*slope+intercept+offset*size)
   const p=4*(v*600+(flip?599-u:u))
   if(px[p]>50&&px[p]>1.2*px[p+1]&&px[p]>1.32*px[p+2]){wood++;break}
  }
 }
 if(wood<4||hand<heel||hand>nut||size<6||size>40)return raw
 const index=Math.max(1,Math.min(19,Math.round(-12*Math.log2(1-.72*(nut-hand)/(nut-heel))-1)))
 const travel=(palm.dx-dx)/size
 if(raw?.arm&&Math.abs(raw.hand-hand)<width*1.5&&Math.abs(raw.m-slope)<.16)
  return {...raw,travel}
 return {...w,hand,heel,nut,tip,index,width:size,m:slope,c:intercept,age:(w.age||0)+1,arm:{...w.arm,x:hand},travel}
}

// A shrinking visible neck can masquerade as a run towards the nut.
// Calibrate from multiple complete views. Only carry the calibration
// through a zoom while wrist and neck motion remain consistent.
export function calibrateMotion(raw,shots,mixed){
 let last=-1,lock=null,run=[],travel=0
 return raw.map((r,i)=>{
  if(mixed.has(i)||shots[i]!==shots[i-1]){last=-1;lock=null;run=[];travel=0}
  if(!r?.arm||mixed.has(i))return r
  const p=raw[last]
  if(!p||i-last>5||Math.abs(r.m-p.m)>.2||Math.abs(r.hand-p.hand)>3*r.width||
    Math.abs((r.m*r.hand+r.c)-(p.m*p.hand+p.c))>3*r.width){
   lock=null;run=[];travel=0
  }
  last=i
  if(Math.abs(r.travel||0)>.18)travel+=r.travel
  if(Math.abs(travel)>1.35){
   if(lock)lock.index=Math.max(1,Math.min(19,lock.index-Math.round(1.35*travel)))
   run=[];travel=0
  }
  if(lock&&i-lock.i<=60&&r.width>lock.width*1.08&&r.index<lock.index-1){
   return {...r,index:lock.index,zoom:true}
  }
  if(!r.age){
   run.push({i,index:r.index,width:r.width})
   run=run.filter(a=>i-a.i<=7)
   if(run.length>=4&&Math.max(...run.map(a=>a.index))-Math.min(...run.map(a=>a.index))<=2){
    const median=k=>run.map(a=>a[k]).sort((a,b)=>a-b)[run.length>>1]
    lock={i,width:median('width'),index:median('index')};travel=0
   }
  }
  return r
 })
}
