// Every video uses the same image-only pipeline. Coordinates are
// canonical 600 x 450, with the nut on the right.
import {fitEdges,glintGrid,overlayPoint,guitarModel,stableInlays,instrumentOnly,boardTrack,numberedBoard} from './board.js'
import {outlineBoard,angledBoard,nutBoard,mapleBoard} from './angled.js'
import {videoTimeline} from './frames.js'
import {octaveBlock,blockHand,steadyBlocks,fixedGraphics} from './block.js'
import {wideBoards} from './wide.js'
import {supported} from './plausible.js'
import {propagateNumbers,numberFromInlays,withNumbers,extendRun,labelRun} from './numbering.js'
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x))
export function wire(F,D,nut,k){
 let base=F+D*(1.052**k-1)/.052
 return nut?base+(nut-F-D*(1.052**22-1)/.052)*(k/22)**3:base
}
function locate(px,flip,prev,observed){
 const W=600,H=450,lum=new Uint8Array(W*H),skin=new Uint8Array(W*H)
 for(let y=24;y<420;y++)for(let x=90;x<600;x++){
 let i=4*(600*y+(flip?599-x:x)),j=y*600+x,r=px[i],g=px[i+1],b=px[i+2]
 lum[j]=(r+g*2+b)>>2
 skin[j]=r>146&&r-g>15&&r-g<91&&g-b>5&&b>48&&g>85?1:0
 }
 // Search for the long bright edge of the bass string against the background.
 let best=0,Y=0,S=0
 for(let m=-60;m<=36;m+=2)for(let y=98;y<315;y+=2){
 let sum=0,s=m*.01
 for(let x=165;x<570;x+=5){
 let i=600*Math.round(y+s*(x-300))+x
 if(lum[i]>181)sum+=Math.max(0,Math.min(110,lum[i]-lum[i-2400]))
 }
 if(sum>best){best=sum;Y=y;S=s}
 }
 if(observed&&best>=900)observed.glints=fitEdges(glintGrid(lum,Y,S),px,flip)
 if(observed&&!observed.glints)observed.short=shortWires(lum)
 if(best<1300)return null
 // Find the nut where the bright string bed ends at a darker headstock.
 let profile=new Float32Array(600),nut=0,quality=0
 for(let x=320;x<599;x++){
 let top=Math.round(Y+S*(x-300)),sum=0
 for(let r=4;r<=18;r+=2)sum+=lum[(top+r)*600+x]||0
 profile[x]=sum/8
 }
 for(let x=366;x<589;x++){
 let pre=0,post=0,dark=0
 for(let j=0;j<10;j++){pre+=profile[x-3-j];post+=profile[x+1+j]}
 for(let j=x+5;j<Math.min(x+58,600);j++)if(profile[j]<138)dark++
 let q=(pre-post)/10
 if(pre>1940&&post<1910&&dark>=3&&q>57&&q>quality){nut=x;quality=q}
 }
 if(prev&&(Math.abs(S-prev.S)>.1||Math.abs(Y-prev.Y)>32||nut&&prev.nut&&Math.abs(nut-prev.nut)>35))prev=null
 // Integrate contrast along projected fret wires, then fit their increasing spacing.
 let fit=0,F,D,K,score
 for(let slope=-S-.04;slope<=-S+.32;slope+=.06){
 let c=new Float32Array(600)
 for(let x=130;x<567;x++){
 let val=0
 for(let dy=-14;dy<=15;dy+=2){
 let xx=Math.round(x+dy*slope),i=600*Math.round(Y+S*(x-300)+19+dy)+xx
 if(!skin[i])val+=Math.min(130,lum[i]-(lum[i-3]+lum[i+3])/2)||0
 }
 c[x]=Math.max(0,val/15)
 }
 for(let x=132;x<332;x++){
 if(c[x]<6)continue
 for(let d=5.25;d<=14.25;d+=.25){
 let q=x,gap=d,total=0,hits=0
 for(let k=0;k<13;k++){
 let u=Math.round(q),v=Math.max(c[u],c[u-1]*.8,c[u+1]*.8)
 if(v>12)hits++
 total+=Math.min(65,v)*(k<5?1:.72)
 q+=gap;gap*=1.052
 }
 if(hits<5)continue
 let gapDark=0
 for(let r=-10;r<=10;r+=5){
 let ix=Math.round(x-d*1.1+r*slope),iy=Math.round(Y+S*(x-300)+19+r)
 if(lum[iy*600+ix]<70)gapDark++
 }
 // Require the pickup gap on the body side of the first physical wire.
 let dark=0
 for(let u=1;u<=1.45;u+=.1){
 let hit=0
 for(let r=-9;r<=9;r+=3){
 let j=Math.round(Y+S*(x-300)+19+r)*600+Math.round(x-d*u+r*slope)
 if(lum[j]<100&&lum[j-Math.round(d*.8)]>125)hit++
 }
 dark=Math.max(dark,hit)
 }
 total+=dark*48+gapDark*8
 if(c[x]<18||c[Math.round(x+d)]<9)total-=92
 // Test isolated bright inlays between the wires on frets 21, 19, 17 and 15.
 for(let j of [1.5,3.5,5.5,7.5]){
 let cx=x+d*(1.052**j-1)/.052,cy=Y+S*(cx-300)+19,dot=0
 for(let r=-6;r<=9;r+=2){
 let ix=Math.round(cx+r*slope),iy=Math.round(cy+r),i=iy*600+ix
 let contrast=lum[i]-(lum[i-3002]+lum[i+3002])/2
 if(contrast>dot)dot=contrast
 }
 total+=Math.min(36,dot*.4)
 }
 // A row of evenly spaced frets must terminate at the pickup, not continue into it.
 total-=Math.min(60,c[Math.round(x-d/1.052)]||0)*1.3
 if(prev&&d<prev.D*.81&&Math.abs(x-prev.F)>prev.D*3)total-=280
 if(prev)total-=Math.min(65,Math.abs(x-prev.F)*2+Math.abs(d-prev.D)*12)
 if(nut){
 let projected=(nut-x)/d
 total+=clamp(90-22*Math.abs(projected-37),-160,90)
 }
 if(total>fit){fit=total;F=x;D=d;K=slope;score=hits}
 }
 }
 }
 if(fit<95)return null
 if(nut&&((nut-F)/D<31||(nut-F)/D>44))nut=0
 return {F,D,K,Y,S,nut,fit,score}
}
function signature(px){
 let a=[],hist=new Float32Array(64)
 for(let y=62;y<394;y+=16)for(let x=10;x<600;x+=20){
 let k=(y*600+x)*4,r=px[k],g=px[k+1],b=px[k+2]
 hist[(r>>6)*16+(g>>6)*4+(b>>6)]++
 a.push((r+2*g+b)/4)
 }
 return {a,hist}
}
function changedScene(x,y){
 if(!x)return false
 let distance=0,area=0
 for(let i=0;i<x.a.length;i++){
 let diff=Math.abs(x.a[i]-y.a[i]);distance+=diff
 if(diff>35)area++
 }
 let hist=x.hist.reduce((s,n,k)=>s+Math.abs(n-y.hist[k]),0)/2/x.a.length
 return distance/x.a.length>42||area/x.a.length>.38||hist>.39&&distance/x.a.length>12
}
function fades(scenes,shots,times){
 // Test dissolves over a fixed interval, even on high frame rate footage.
 const stride=times.length>1?Math.max(1,Math.round(.15*(times.length-1)/(times.at(-1)-times[0]))):1
 let mixed=new Set()
 for(let i=0;i+6*stride<scenes.length;i++){
 let a=scenes[i].a,b=scenes[i+6*stride].a,n=0,energy=0
 let dots=[0,0,0,0,0],errors=[0,0,0,0,0]
 for(let k=0;k<a.length;k++){
 let diff=b[k]-a[k];if(Math.abs(diff)<23)continue
 n++;energy+=diff*diff
 for(let l=0;l<5;l++){
 let q=scenes[i+(l+1)*stride].a[k]-a[k]
 dots[l]+=diff*q;errors[l]+=q*q
 }
 }
 if(n<a.length*.17)continue
 let weights=dots.map(x=>x/energy)
 let err=errors.reduce((s,x,l)=>s+x/energy-weights[l]**2,0)/5
 if(err>.105||weights.filter(x=>x>.1&&x<.9).length<3||weights.some((x,l)=>x<(weights[l-1]||0)-.06))continue
 for(let l=0;l<5;l++)if(weights[l]>.08&&weights[l]<.92)mixed.add(i+(1+l)*stride)
 }
 let ids=[],id=0
 for(let i=0;i<shots.length;i++){
 if(i&&(mixed.has(i)!==mixed.has(i-1)||!mixed.has(i)&&shots[i]!==shots[i-1]))id++
 ids.push(id)
 }
 return {ids,mixed}
}

export async function scanVideo(duration,dir,sample,progress=()=>{},timeline=videoTimeline(null,duration),portrait=false){
 const guitar=guitarModel(),boards=[],classic=[],samples=[],other=[],scenes=[],cuts=[]
 const mask=portrait&&dir!==2?await fixedGraphics(timeline,sample):null
 const read=async t=>mask?mask(await sample(t)):sample(t)
 let shot=0
 if(dir!==2)for(const t of timeline){
  const pixels=await read(t),scene=signature(pixels)
  samples.push(t)
  const cut=changedScene(scenes.at(-1),scene)
  scenes.push(scene)
  const block=portrait&&octaveBlock(pixels,dir,cut?null:other.at(-1)?.block)
  if(block){
   if(cut)shot++
   cuts.push(shot);classic.push(null);boards.push(null)
   other.push({block:blockHand(block,pixels,dir),bands:[]})
   progress('Mapping octave markers',t/duration)
   continue
  }
  const prior=cut?null:classic.at(-1),observed={},fit=locate(pixels,dir,prior,observed)
  if(cut||prior&&fit&&(Math.abs(fit.S-prior.S)>.14||Math.abs(fit.Y-prior.Y)>46))shot++
  cuts.push(shot)
  classic.push(fit)
  boards.push(mapleBoard(pixels,dir))
  other.push({...observed,inlays:guitar.read(pixels,dir,shot),nut:nutBoard(pixels,dir),
   angle:angledBoard(pixels,dir),outline:outlineBoard(pixels,dir),bands:wideBoards(pixels,dir)})
  progress('Scanning shots and necks',t/duration)
 }
 const {ids:shots,mixed}=fades(scenes,cuts,samples)
 const grids=boardTrack(boards,shots,mixed)
 // A dissolve can still leave multiple measured inlays clearly visible.
 // Keep geometry verified inside the same segment, never transfer pose
 // or finger evidence through a blend or a physical camera cut.
 const cropped=stableInlays(other.map(x=>x.inlays),shots.map((s,i)=>s+'-'+cuts[i]),new Set())
 const fallback=instrumentOnly(classic,other,shots,mixed,wire)
 const maps=steadyBlocks(samples.map((_,i)=>{
  const block=other[i].block
  if(block&&!mixed.has(i)){
   const nearby=other.slice(Math.max(0,i-6),i+7).filter((o,k)=>{
    const j=Math.max(0,i-6)+k
    return j!==i&&shots[j]===shots[i]&&!mixed.has(j)&&o.block&&
     Math.abs(o.block.wires[11]-block.wires[11])<30&&Math.abs(o.block.m-block.m)<.06
   })
   if(nearby.length){
    const widths=[block.width,...nearby.map(o=>o.block.width)].sort((a,b)=>a-b)
    const width=widths[Math.floor(widths.length*.70)]
    return {...block,width,c:block.c+.4*(width-block.width)}
   }
  }
  if(!mixed.has(i))return grids[i]??cropped[i]??fallback[i]
  if(!cropped[i]||cropped[i].profileFit)return null
  const {hand,index,thumb,shadow,...geometry}=cropped[i]
  return {...geometry,blend:true}
 }),samples,shots)
 {
  const carried=propagateNumbers(maps,shots,mixed,samples)
  for(let i=0;i<maps.length;i++)maps[i]=carried.maps[i]
 }
 const refs=[]
 // Choose a strong calibration view per shot and per stretch of a long
 // shot. Do not learn from interpolated maps or from hand coordinates.
 for(let i=0,j;i<shots.length;i=j){
  let rank=0,index
  for(j=i;j<shots.length&&shots[j]===shots[i]&&samples[j]-samples[i]<1.2;j++){
   const b=maps[j]
   if(b?.block||!b?.wires?.length||b.blend||b.heldGrid||b.profileFit||b.limited||b.nut-b.heel<(b.short?45:80))continue
   const quality=(numberedBoard(b)?10:0)+(b.twelve!=null?6:0)+(b.partial?0:5)+Math.min(8,b.support||0)+
     Math.min(22,b.wires.length-(b.inferred?.length||0))+(b.edge?2:0)
   if(quality>rank){rank=quality;index=j}
  }
  if(index!=null)refs.push({index,rank,shot:shots[index]})
 }
 for(const [k,ref] of refs.entries()){
  const b=maps[ref.index],pixels=await read(samples[ref.index])
  // A grid that does not sit on real wires must never be copied.
  ref.points=supported(b,pixels,dir)?landmarks(b,pixels,dir):[]
  progress('Calibrating necks',(k+1)/refs.length)
 }
 const valid=refs.filter(r=>r.points.length>=6)
 const groups=new Map()
 for(const r of valid){
  if(!groups.has(r.shot))groups.set(r.shot,[])
  groups.get(r.shot).push(r)
 }
 const candidates=samples.map((_,i)=>{
  if(mixed.has(i))return []
  // Wires found without fret numbers can take their numbers from a
  // numbered view of the same neck, if that view lines up with them.
  const loose=maps[i]?.wires?.length&&!maps[i].heldGrid
  if(loose&&numberedBoard(maps[i]))return []
  const usable=r=>!loose||numberedBoard(maps[r.index])
  const own=(groups.get(shots[i])||[]).filter(usable)
  const near=[own.findLast(r=>r.index<i),own.find(r=>r.index>i)].filter(Boolean)
  // A recurring camera can propose a template. Its coordinates are never
  // copied unless the current frame independently matches the landmarks.
  let recurring=null,best=14
  for(const r of valid){
   if(r.shot===shots[i]||!usable(r))continue
   const a=scenes[i].a,b=scenes[r.index].a
   let sum=0
   for(let j=0;j<a.length;j+=5)sum+=Math.abs(a[j]-b[j])
   const distance=sum*5/a.length
   if(distance<best){recurring=r;best=distance}
  }
  if(recurring)near.push(recurring)
  return near
 })
 const sources=maps.slice()
 function track(i,pixels){
  let light=null
  // Drop a grid of this frame that does not sit on real wires.
  if(maps[i]?.wires?.length&&!maps[i].motion&&!supported(maps[i],pixels,dir))maps[i]=null
  if(candidates[i].length)light=grey(pixels,dir),follow(i,light,pixels)
  // Still without fret numbers: read them from the inlay dots.
  const run=maps[i]
  if(run?.wires?.length>=6&&!run.heldGrid&&!run.blend&&!run.motion&&!numberedBoard(run)){
   const found=numberFromInlays(run,light||grey(pixels,dir),0)
   if(found)maps[i]=withNumbers(run,found.first,{inlays:found.polarity,t:+found.t.toFixed(1)})
  }
  const grown=maps[i]
  if(grown?.anchor!=null&&!grown.motion&&!grown.heldGrid&&!grown.blend)maps[i]=extendRun(grown,light||grey(pixels,dir),0)
 }
 function follow(i,light,pixels){
  let best=null
  for(const ref of candidates[i]){
   const motion=register(ref.points,light,ref.shot!==shots[i])
   if(!motion||best&&motion.score<=best.motion.score)continue
   const {hand,index,thumb,shadow,heldGrid,...shape}=sources[ref.index]
   best={...shape,motion,reference:samples[ref.index],recurring:ref.shot!==shots[i]}
  }
  if(!best)return
  const own=maps[i]
  if(own?.wires?.length&&!own.heldGrid){
   const agree=labelRun(own,best)
   if(!agree)return
   best.confirmed=agree.numberedFrom
  }
  if(!supported(best,pixels,dir))return
  maps[i]=best
 }
 // After every frame was read: keep the dot polarity most frames agree
 // on, then carry the numbers into runs that still have none.
 function finish(){
  const votes={bright:0,dark:0}
  for(const b of maps)if(b?.numberedBy?.inlays)votes[b.numberedBy.inlays]++
  const keep=votes.bright>=votes.dark?'bright':'dark'
  for(let i=0;i<maps.length;i++){
   const b=maps[i]
   if(!b?.numberedBy?.inlays||b.numberedBy.inlays===keep)continue
   const {anchor,numberedBy,...run}=b
   maps[i]=run
  }
  const carried=propagateNumbers(maps,shots,mixed,samples)
  for(let i=0;i<maps.length;i++)maps[i]=carried.maps[i]
  return votes
 }
 return {read,samples,shots,mixed,classic,other,grids,maps,track,finish,references:valid.length}
}

// Only one greyscale frame plus small, contrast-normalised patches are
// needed at a time. All tracking is measured against a direct reference.
function grey(px,flip){
 const g=new Uint8Array(600*450)
 for(let y=0;y<450;y++)for(let x=0;x<600;x++){
  const i=4*(600*y+(flip?599-x:x))
  g[600*y+x]=(px[i]+2*px[i+1]+px[i+2])>>2
 }
 return g
}
const offsets=[]
for(let y=-9;y<=9;y+=3)for(let x=-9;x<=9;x+=3)offsets.push(y*600+x)
export function landmarks(board,px,flip){
 const g=grey(px,flip),points=[]
 const wires=board.wires.filter((x,i)=>x>15&&x<585&&i>=(board.first||1)-1&&!board.inferred?.includes(i))
 for(let j=0;j<Math.min(9,wires.length);j++){
  const x=wires[Math.round(j*(wires.length-1)/Math.max(1,Math.min(9,wires.length)-1))]
  for(const h of [.14,.84]){
   const [u,v]=overlayPoint({...board,flip:false},x,h*board.width).map(Math.round)
   if(u<11||u>588||v<11||v>438)continue
   const values=offsets.map(o=>g[600*v+u+o])
   const mean=values.reduce((a,b)=>a+b)/values.length
   const norm=Math.sqrt(values.reduce((s,x)=>s+(x-mean)**2,0))
   if(norm>95)points.push({u,v,p:values.map(x=>(x-mean)/norm)})
  }
 }
 return points
}
function match({u,v,p},g){
 let best=.79,x,y
 function test(dx,dy){
  if(u+dx<10||u+dx>=590||v+dy<10||v+dy>=440)return
  const start=600*(v+dy)+u+dx
  let sum=0,sq=0,cross=0
  for(let i=0;i<offsets.length;i++){
   const n=g[start+offsets[i]]
   sum+=n;sq+=n*n;cross+=p[i]*n
  }
  const variance=sq-sum*sum/p.length
  if(variance<4900)return
  const q=cross/Math.sqrt(variance)-.0015*(Math.abs(dx)+Math.abs(dy))
  if(q>best){best=q;x=dx;y=dy}
 }
 for(let dx=-24;dx<=24;dx+=3)for(let dy=-21;dy<=21;dy+=3)test(dx,dy)
 if(x==null)return null
 const a=x,b=y
 for(let dx=a-2;dx<=a+2;dx++)for(let dy=b-2;dy<=b+2;dy++)test(dx,dy)
 return {u,v,x:u+x,y:v+y,q:best}
}
export function register(points,light,recurring=false){
 const hits=points.map(p=>match(p,light)).filter(Boolean)
 const minimum=Math.max(recurring?7:5,Math.ceil(points.length*(recurring?.55:.38)))
 if(hits.length<minimum)return null
 const span=Math.max(...points.map(p=>p.u))-Math.min(...points.map(p=>p.u))
 let best
 // Fit translation, rotation and uniform zoom. Widely separated matches
 // must agree, so motion of fingers alone cannot carry a grid.
 for(const l of hits)for(const r of hits){
  const u=r.u-l.u,v=r.v-l.v,x=r.x-l.x,y=r.y-l.y
  if(u<Math.max(55,.48*span))continue
  const d=u*u+v*v,a=(u*x+v*y)/d,b=(u*y-v*x)/d
  if(Math.abs(a-1)>.15||Math.abs(b)>.14)continue
  const tx=l.x-a*l.u+b*l.v,ty=l.y-b*l.u-a*l.v
  let count=0,score=0
  for(const p of hits){
   const err=Math.hypot(a*p.u-b*p.v+tx-p.x,b*p.u+a*p.v+ty-p.y)
   if(err>2.8)continue
   count++;score+=p.q-.05*err
  }
  if(count>=minimum&&score/count>.81&&(!best||score>best.score))best={a,b,tx,ty,count,score}
 }
 return best
}

export function gridSource(row){
 if(row?.[7])return 'Direct'
 const g=row?.[15]?.maple?row[15]:row?.[17]??row?.[15]
 if(!g?.wires?.length)return 'Unmapped'
 return g.motion?'Tracked':g.heldGrid?'Inferred':g.numberedBy||g.numberedFrom?'Numbers inferred':'Direct'
}

// On a cropped board with a verified octave, look for skin continuing
// beyond the treble edge. Require a cluster, not a single bright pixel.
export function edgeContact(g,px,flip){
 if(g?.anchor==null||!g.edge||g.heldGrid||g.motion)return null
 const votes=[],below=[]
 for(let i=0;i+1<g.wires.length;i++){
  const fret=12+i-g.anchor
  if(fret<1||fret>21)continue
  let count=0,under=0
  for(const f of [.25,.5,.75])for(const h of [-.12,-.22,-.32,-.42,1.06,1.17,1.3,1.43]){
   const [u,v]=overlayPoint(g,g.wires[i]*f+g.wires[i+1]*(1-f),h*g.width).map(Math.round)
   if(u<0||u>=600||v<0||v>=450)continue
   const k=4*(v*600+(flip?599-u:u)),r=px[k],a=px[k+1],b=px[k+2]
   if(r>64&&r>a*1.2&&a>b*.92&&b>27&&r-b>25&&r-b<154){if(h<0)count++;else under++}
  }
  if(count>=6)votes.push(fret)
  if(under>=6)below.push(fret)
 }
 // Fingers below and the wrist or thumb above must corroborate one
 // region. Skin at the picking end alone is never a position anchor.
 let best=0,centre
 for(const v of votes){
  const run=votes.filter(x=>Math.abs(x-v)<=2)
  const fingers=below.filter(x=>Math.abs(x-v)<=2)
  if(run.length<2||fingers.length<2)continue
  const score=run.length+fingers.length
  if(score>best){centre=v;best=score}
 }
 if(centre==null||votes.length>10||below.length>11)return null
 return clamp(centre-1,1,19)
}

// Short, bright metal ridges on a dark neck. Accumulate support along
// candidate wires and look for a regularly spaced run across the neck.
// This supplies relative geometry only, never a fret number.
export function shortWires(lum){
 const pts=[]
 for(let y=48;y<397;y+=2)for(let x=109;x<581;x++){
  const i=600*y+x,p=lum[i]
  if(p<62||p>218||p<lum[i-1]||p<=lum[i+1]||p*2-lum[i-2]-lum[i+2]<38)continue
  pts.push(i)
 }
 if(pts.length<40||pts.length>8000)return null
 let best=0,result
 const bins=new Map()
 for(let k=-4;k<=12;k++){
  const tilt=k*.1,den=1+tilt*tilt
  bins.clear()
  const steps=[]
  for(let h=-8;h<=8;h+=2)steps.push(h*600+Math.round(tilt*h))
  for(const p of pts){
   let q=0
   for(const offset of steps){
    const i=p+offset
    q+=Math.min(110,2*lum[i]-lum[i-2]-lum[i+2])
   }
   if(q<288)continue
   const x=p%600,y=Math.floor(p/600),c=y+tilt*x
   const bin=Math.round(c/6),u=x-tilt*c/den
   for(const id of [bin,bin+1]){
    if(!bins.has(id))bins.set(id,[])
    bins.get(id).push({u,c,q})
   }
  }
  for(const [id,group] of bins){
   if(group.length<10)continue
   group.sort((a,b)=>a.u-b.u)
   const peaks=[]
   for(const p of group){
    const last=peaks.at(-1)
    if(!last||p.u-last.u>2.4)peaks.push(p)
    else if(p.q>last.q)peaks[peaks.length-1]=p
   }
   for(let i=0;i+5<peaks.length;i++){
    const run=peaks.slice(i,i+6)
    const gap=(run.at(-1).u-run[0].u)/5
    if(gap<3.5||gap>16||run.some((p,j)=>Math.abs(p.u-run[0].u-gap*j)>1.45))continue
    for(let j=i+6;j<peaks.length&&run.length<22;j++){
     const d=peaks[j].u-run.at(-1).u
     if(d>gap*1.8)break
     if(d>gap*.72)run.push(peaks[j])
    }
    const score=run.reduce((v,p)=>v+p.q,0)
    if(score<=best||score<2850)continue
    best=score
    const c=(id-.5)*6,width=Math.min(30,Math.max(15,gap*3.6))*Math.sqrt(den)
    const wires=run.map(p=>p.u+tilt*(c-width/2)/den).reverse()
    result={partial:true,glints:true,short:true,wires,m:-tilt,c,width,lean:tilt/den,heel:wires.at(-1),nut:wires[0]}
   }
  }
 }
 return result
}
