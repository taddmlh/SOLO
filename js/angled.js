// Raking view of a light wooden neck under dark stage lighting.
// Fit the upper edge, then confirm it with dark, oblique fret wires.
export function angled(px,flip){
 const at=(x,y)=>4*(600*Math.round(y)+(flip?599-x:x))
 const warm=(x,y)=>{
  const i=at(x,y)
  return px[i]>60&&px[i]>px[i+1]*1.24&&px[i]>px[i+2]*1.28&&px[i+1]>16
 }
 const edge=[]
 for(let x=146;x<592;x+=3)for(let y=65;y<365;y++){
  if(!warm(x,y))continue
  const start=y
  while(y<409&&warm(x,y))y++
  if(y-start>=21&&y-start<=61)edge.push([x,start,y-start])
 }
 if(edge.length<36)return null
 let score=0,m,c
 for(let i=0;i<edge.length;i+=3){
  const [x,y]=edge[i]
  for(let j=i+1;j<edge.length;j+=4){
   const [u,v]=edge[j]
   if(u-x<138)continue
   const slope=(v-y)/(u-x)
   if(Math.abs(slope)>.85)continue
   let hits=0
   for(const [a,b] of edge)if(Math.abs(b-y-slope*(a-x))<4)hits++
   if(hits>score){score=hits;m=slope;c=y-m*x}
  }
 }
 if(score<34)return null
 const top=x=>x*m+c
 const band=edge.filter(([x,y])=>Math.abs(y-top(x))<5)
 const width=band.map(a=>a[2]).sort((a,b)=>a-b)[band.length>>1]
 const heel=band[0][0],nut=band.at(-1)[0],span=nut-heel
 if(span<170||span>width*13||width<24)return null
 let hand,weight=0
 for(let x=Math.round(heel+.25*span);x<nut-8;x+=2){
  let above=0,below=0
  for(let u=x-10;u<=x+10;u+=2)for(let h=6;h<width;h+=3){
   if(warm(u,top(u)-h))above++
   if([u-20,u,u+20,u+40].some(a=>a<598&&warm(a,top(a)+width+h)))below++
  }
  if(above>width*.55&&below>width*.75&&2*above+below>weight){weight=2*above+below;hand=x}
 }
 if(!hand)return null
 let wires=[],lean=0,quality=0
 for(let k=-1;k<=1.01;k+=.1){
  const peaks=[]
  for(let x=heel;x<nut;x++){
   let val=0,n=0
   for(let h=4;h<width*.8;h+=2){
    const u=Math.round(x+k*h)
    if(u<4||u>595)continue
    const p=at(u,top(u)+h)
    val+=(px[p-12]+px[p+12])*.5-px[p];n++
   }
   // Glints along the bass edge repeat at the ends of the wires.
   // Compare each tip with its neighbours along the sloping edge.
   let glint=0
   for(let h=-2;h<=5;h++){
    const u=x+Math.round(h*k)
    const light=a=>px[at(a,top(a)+h)+1]||0
    glint=Math.max(glint,light(u)-(light(u-3)+light(u+3))*.5)
   }
   if(n>=7&&val/n>7&&val/n+Math.min(9,glint*.25)>12){
    val+=n*Math.min(9,glint*.25)
    const last=peaks.at(-1)
    if(last&&x-last.x<7){if(last.v<val/n){last.x=x;last.v=val/n}}
    else peaks.push({x,v:val/n})
   }
  }
  const good=peaks.filter((p,i)=>i&&p.x-peaks[i-1].x<width*.85)
  const q=good.reduce((v,p)=>v+Math.min(35,p.v),0)
  if(good.length>=7&&q>quality){quality=q;lean=k;wires=peaks.map(p=>p.x)}
 }
 // Reject isolated reflections and irregular clusters. Allow a finger
 // to hide one wire, but require a continuous run of expanding gaps.
 let longest=0,count=0
 for(let i=2;i<wires.length;i++){
  const a=wires[i-1]-wires[i-2],b=wires[i]-wires[i-1]
  count=Math.abs(b-1.05*a)<3?count+1:0
  longest=Math.max(longest,count)
 }
 if(longest<7)return null
 // The headstock may be clipped. Estimate only a four-fret region.
 const last=wires.at(-1)
 const end=last>hand+width&&last>nut-width*2?last:nut
 const fraction=.72*(end-hand)/(end-heel)
 const index=Math.max(1,Math.min(19,Math.round(-12*Math.log2(1-fraction)-1)))
 return {heel,tip:nut,nut,hand,width,m,c:c+width*.5,index,lean,wires,angled:true}
}

// Retain treble evidence before stereo rejection or removal of bass harmonics.
export function upperLines(peaks,offset){
 const out=[]
 for(const [hz,v] of peaks){
  const n=69+12*Math.log2(hz/440)-offset,m=Math.round(n)
  if(m<60||m>76||Math.abs(n-m)>.4)continue
  const upper=Math.max(0,...peaks.filter(([f])=>Math.abs(f-2*hz)<16).map(p=>p[1]))
  out.push([m,Math.round(v*100),Math.round(upper*100)])
 }
 return out
}
// A drone can win the monophonic path while other strings are picked.
// Require matching treble fundamentals and upper partials across frames,
// plus at least two different supported notes in the same visible run.
export function recoverRun(ms,rows){
 const eligible=ms.map((m,i)=>!m||m<60&&ms.slice(Math.max(0,i-5),i+6).filter(n=>n===m).length>=5)
 const choices=rows.map((r,i)=>{
  if(!r[15]?.angled||!r[16]?.length||!eligible[i])return 0
  const lo=r[15].index
  let winner=0,best=0
  for(const [m] of r[16]){
   if(![64,59,55].some(o=>m-o>=lo-1&&m-o<=lo+4))continue
   let score=0,hits=0
   for(let j=i-2;j<=i+2;j++){
    const q=rows[j]?.[16]?.find(p=>p[0]===m)
    if(!q||q[1]<15||q[2]<10)continue
    hits++
    score+=Math.sqrt(q[1]*q[2])*(3-Math.abs(i-j))
   }
   if(hits>=2&&score>best){winner=m;best=score}
  }
  return winner
 })
 for(let i=1;i<choices.length-1;i++){
  if(choices[i-1]===choices[i+1]&&rows[i][15]?.angled&&eligible[i])choices[i]=choices[i-1]
 }
 const runs=[]
 for(let i=0,j;i<choices.length;i=j){
  j=i+1
  while(j<choices.length&&choices[j]===choices[i])j++
  if(choices[i]&&j-i>=3)runs.push({i,j,m:choices[i]})
 }
 const recovered=new Set()
 for(const [k,a] of runs.entries()){
  const left=runs[k-1],right=runs[k+1]
  if(!(left&&left.m!==a.m&&a.i-left.j<=9||right&&right.m!==a.m&&right.i-a.j<=9))continue
  for(let i=a.i;i<a.j;i++){
   ms[i]=a.m
   recovered.add(i)
  }
 }
 return recovered
}
