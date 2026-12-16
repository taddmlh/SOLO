// Raking view of a light wooden neck under dark stage lighting.
// Fit the upper edge, then confirm it with dark, oblique fret wires.
export function angledBoard(px,flip){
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
 return {heel,tip:nut,nut,width,m,c:c+width*.5,lean,wires,angled:true}
}
export function angled(px,flip,board=angledBoard(px,flip)){
 if(!board)return null
 const {heel,nut,width,m,c,wires}=board,span=nut-heel,top=x=>x*m+c-width*.5
 const warm=(x,y)=>{
  const i=4*(600*Math.round(y)+(flip?599-x:x))
  return px[i]>60&&px[i]>px[i+1]*1.24&&px[i]>px[i+2]*1.28&&px[i+1]>16
 }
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
 // The headstock may be clipped. Estimate only a four-fret region.
 const last=wires.at(-1)
 const end=last>hand+width&&last>nut-width*2?last:nut
 const fraction=.72*(end-hand)/(end-heel)
 const index=Math.max(1,Math.min(19,Math.round(-12*Math.log2(1-fraction)-1)))
 return {...board,hand,index}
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

// A tight crop can show only a handful of frets. Look for the widening
// headstock and a separate thumb silhouette above a long wooden edge.
export function nutBoard(px,flip){
 const at=(x,y)=>4*(600*Math.round(y)+(flip?599-x:x))
 const wood=(x,y)=>{
  const p=at(x,y)
  return px[p]>58&&px[p+1]>14&&px[p]>1.23*px[p+1]&&px[p]>1.27*px[p+2]
 }
 const pts=[]
 for(let x=10;x<565;x+=5){
  for(let y=48;y<328;y+=2){
   if(!wood(x,y))continue
   let n=0
   for(let h=0;h<84;h+=4)if(wood(x,y+h))n++
   if(n>=16){pts.push([x,y]);break}
  }
 }
 if(pts.length<58)return null
 let m,c,best=0
 for(let i=0;i<pts.length;i+=3){
  const [x,y]=pts[i]
  for(let j=i+1;j<pts.length;j+=3){
   const [u,v]=pts[j],s=(v-y)/(u-x)
   if(u-x<230||Math.abs(s)>.63)continue
   let score=0
   for(const [a,b] of pts)if(Math.abs(b-y-s*(a-x))<4)score++
   if(score>best){m=s;c=y-m*x;best=score}
  }
 }
 if(best<32)return null
 const top=x=>m*x+c
 const runs=edgeRuns(px,at,top)
 const head=runs.find(r=>r.x>300&&r.end-r.x<170&&r.end-r.x>=39)
 if(!head)return null
 const nut=head.x-4
 const widths=[]
 for(let x=10;x<nut*.37;x+=5){
  let h=70
  while(h<155&&(wood(x,top(x)+h)||wood(x,top(x)+h+4)))h+=2
  widths.push(h)
 }
 const width=widths.sort((a,b)=>a-b)[widths.length>>1]
 if(!(width>78&&width<154))return null
 // Score dark fret lines with bright flanks under a common perspective.
 let lean,wires,step,quality=0
 for(let k=-1;k<=1.21;k+=.1){
  const strength=new Float32Array(nut+1)
  for(let x=8;x<nut;x++){
   let v=0
   for(let h=5;h<width*.65;h+=3){
    const a=Math.round(x+k*h)
    if(a<7||a>592)continue
    const light=u=>px[at(u,top(u)+h)]
    v+=Math.max(-20,Math.min(50,(light(a-6)+light(a+6))*.5-light(a)))
   }
   strength[x]=v*3/(width*.65-5)
  }
  for(let d=Math.max(46,Math.round(width*.5));d<=Math.min(112,width);d++){
   let score=0,found=[]
   for(let x=nut-d;x>=12;x-=d){
    let peak=x
    for(let a=x-11;a<=x+11;a++)if(strength[a]>strength[peak])peak=a
    if(strength[peak]>13){score+=Math.min(32,strength[peak]);found.push(peak)}
   }
   if(found.length>=3&&found.length>=Math.floor(nut/d)*.6&&score>quality){
    quality=score;lean=k;wires=found;step=d
   }
  }
 }
 if(quality<62)return null
 return {heel:10,tip:nut,nut,width,m,c:c+width/2,lean,wires,step,head:true}
}
function edgeRuns(px,at,top){
 const runs=[]
 for(let x=10;x<590;x+=3){
  if(px[at(x,top(x)-10)]<46||px[at(x,top(x)-17)]<46)continue
  const r=runs.at(-1)
  if(r&&x-r.end<=24)r.end=x
  else runs.push({x,end:x})
 }
 return runs
}
export function nutView(px,flip,board=nutBoard(px,flip)){
 if(!board)return null
 const {nut,width,m,c,step,lean}=board
 const at=(x,y)=>4*(600*Math.round(y)+(flip?599-x:x))
 const runs=edgeRuns(px,at,x=>m*x+c-width/2)
 const thumb=runs.filter(r=>r.x>45&&r.end-r.x>=26&&r.end-r.x<155&&r.end<nut-21).at(-1)
 if(!thumb)return null
 const hand=(thumb.x+thumb.end)/2
 if(nut-hand>step*4.6)return null
 const index=Math.max(1,Math.round((nut-hand)/step-1.5))
 return {...board,hand:hand+lean*width/2,index}
}

// Keep the physical limit through brief occlusions without copying the
// overlay into frames where its coordinates were never measured.
export function nutPositions(wide,shots,mixed){
 return wide.map((w,i)=>{
  if(w)return w.head||w.outline?w.index:null
  if(mixed.has(i))return null
  let left,right
  for(let k=1;k<=7;k++){
   if(!left)left=mixed.has(i-k)||shots[i-k]!==shots[i]?{}:wide[i-k]
   if(!right)right=mixed.has(i+k)||shots[i+k]!==shots[i]?{}:wide[i+k]
  }
  if((left?.head&&right?.head||left?.outline&&right?.outline)&&Math.abs(left.index-right.index)<=1)return left.index
  return null
 })
}

// A strong partial is not a reason to leave a confirmed low position.
// Test the 2nd, 3rd and 4th harmonics against repeated measured peaks.
export function constrainNut(ms,rows,strings){
 for(let i=0,j;i<ms.length;i=j){
  j=i+1
  const m=ms[i],r=rows[i]
  if(!['nut','outline','position'].includes(r[11])||!m)continue
  const fits=n=>strings.some(o=>n-o>=r[4]&&n-o<=r[5])
  if(fits(m))continue
  while(ms[j]===m&&rows[j]?.[11]===r[11]&&rows[j][4]===r[4])j++
  let winner=0,best=0
  for(const n of [m-12,m-19,m-24]){
   if(!fits(n))continue
   let count=0,score=0
   for(let k=i;k<j;k++){
    const peak=rows[k][14]?.find(p=>p[0]===n)
    if(!peak||peak[1]<90)continue
    count++;score+=Math.min(600,peak[1])*(peak[2]?1.25:1)
   }
   if(count>=Math.max(2,(j-i)*.25)&&score>best){best=score;winner=n}
  }
  ms.fill(winner,i,j)
 }
}

// Front-facing maple neck. Fit the two edges independently of the
// brightness of the strings, then match fret contrasts to a scale length.
export function mapleBoard(px,flip){
 const at=(x,y)=>4*(600*Math.round(y)+(flip?599-x:x))
 const amber=(x,y)=>{
  const p=at(x,y),r=px[p],g=px[p+1],b=px[p+2]
  return r>85&&r>1.2*g&&g>1.31*b&&g>48
 }
 const points=[]
 for(let x=80;x<580;x+=4)for(let y=66;y<355;y+=2){
  if(!amber(x,y))continue
  const start=y
  while(y<400&&(amber(x,y)||amber(x,y+2)))y+=2
  if(y-start>=16&&y-start<=66)points.push([x,start,y-start])
 }
 if(points.length<30||points.length>190)return null
 let best=0,m,c,width
 for(let i=0;i<points.length;i+=2){
  const [x,y,h]=points[i]
  for(let j=i+1;j<points.length;j+=2){
   const [u,v,k]=points[j],s=(v-y)/(u-x)
   if(u-x<120||Math.abs(s)>.65||Math.abs(k-h)>10)continue
   let score=0
   for(const [a,b,w] of points)if(Math.abs(b-y-s*(a-x))<4&&Math.abs(w-h)<8)score++
   if(score>best){best=score;m=s;c=y-s*x;width=(k+h)/2}
  }
 }
 if(best<26)return null
 const top=x=>m*x+c
 const band=points.filter(([x,y,w])=>Math.abs(y-top(x))<4&&Math.abs(w-width)<8)
 const dense=band.filter(([x])=>band.filter(([u])=>Math.abs(x-u)<=16).length>=3)
 if(dense.length<24)return null
 let start=dense[0][0]
 let end=dense.at(-1)[0]
 for(let i=20;i<dense.length;i++)if(dense[i][0]-dense[i-1][0]>28&&i>=dense.length*.78){end=dense[i-1][0];break}
 // In foreshortened views the hand can hide the entire heel.
 // Find the pale pickguard on the continuation of the fitted neck.
 let guard
 if(width>=39){
  for(let x=end-245;x>Math.max(10,end-410);x-=2){
   let white=0;for(let u=x-10;u<=x;u++)for(let h=8;h<40;h+=5){const p=at(u,top(u)+h);if(px[p]>180&&px[p+1]>157&&px[p+2]>95)white++}
   if(white>=30){guard=x+3;break}
  }
  if(guard&&end-guard>245&&guard<=start+12)start=guard
 }
 if(end-start<140)return null
 // Dark inlays are compact spots rather than long transverse lines.
 // Test both the single markers and the paired octave markers.
 const spots=new Float32Array(600),pair=new Float32Array(600)
 const light=(x,h)=>px[at(x,top(x)+h)+1]||0
 for(let x=start;x<=end;x++){
  const spot=h=>{
   const d=Math.max(3,Math.round(width*.14))
   return Math.max(0,Math.min(65,(light(x-d,h)+light(x+d,h))/2-light(x,h),
    (light(x,h-d)+light(x,h+d))/2-light(x,h)))
  }
  for(let j=-2;j<=2;j++){
   spots[x]=Math.max(spots[x],spot(Math.round(width*.5)+j))
   pair[x]=Math.max(pair[x],Math.min(spot(Math.round(width*.24)+j),spot(Math.round(width*.76)+j)))
  }
 }
 const markers=(wires,lean)=>{
  let score=0
  for(const f of [3,5,7,9,12,15,17,19,21]){
   if(!wires[f-1])break
   const x=Math.round((wires[f-2]+wires[f-1]+lean*width)/2)
   const field=f===12?pair:spots
   score+=(f===12?1.4:.36)*Math.max(field[x-1]||0,field[x]||0,field[x+1]||0)
  }
  return score
 }
 if(width>=39&&guard===start&&end-start>245){
  // Fit perspective by comparing each projected wire to its neighbours.
  // A curved spacing model accounts for the nut being nearer the lens.
  let fit,quality=0
  const profile=new Float32Array(600)
  for(let x=start;x<Math.min(585,end+12);x++){
   for(let h=5;h<width-3;h+=3){
    const u=x-Math.round(h*.14),light=a=>px[at(a,top(a)+h)+1]
    profile[x]+=Math.abs(light(u)-(light(u-3)+light(u+3))/2)*3/(width-8)
   }
  }
  for(let nut=end-12;nut<Math.min(580,end+10);nut+=2){
   for(let k=.32;k<.75;k+=.04){
    const wires=[]
    let score=0,hits=0
    for(let f=1;f<=22;f++){
     const t=(1-2**(-f/12))/(1-2**(-22/12))
     const x=Math.round(nut-(nut-start)*t*(1+k)/(1+k*t))
     wires.push(x)
     const v=Math.max(profile[x-1],profile[x],profile[x+1])
     if(v>9){hits++;score+=Math.min(26,v)}
    }
    if(hits<8)continue
    score+=markers(wires,-.14)
    if(score<=quality)continue
    quality=score
    fit={heel:start,tip:nut,nut,width,m,c:c+width/2,lean:-.14,wires,head:true,maple:true,perspective:true}
   }
  }
  if(fit)return fit
 }
 // Never interpret a cropped, foreshortened board as a short flat neck.
 if(width>=39)return null
 let result=null,quality=0
 for(const lean of [0,-.16,.16,-.32,.32]){
  const contrast=new Float32Array(600)
  for(let x=start-6;x<Math.min(end+28,575);x++){
   for(let h=3;h<width-2;h+=2){
    const a=x+Math.round(lean*h),light=u=>px[at(u,top(u)+h)+1]
    contrast[x]+=(light(a)-(light(a-3)+light(a+3))/2)*2/(width-5)
   }
  }
  for(let nut=end-18;nut<Math.min(end+24,570);nut++){
   if(contrast[nut]<.8*Math.max(...contrast.subarray(end-22,end+24))||contrast[nut]<26)continue
   for(let scale=(nut-start)*1.23;scale<(nut-start)*1.75;scale+=2){
    const wires=[]
    let hits=0,score=contrast[nut]*1.5
    for(let f=1;f<=22;f++){
     const x=Math.round(nut-scale*(1-2**(-f/12)))
     if(x<start-8)break
     wires.push(x)
     const val=Math.max(...[x-1,x,x+1].map(a=>-contrast[a]))
     if(val>=10){hits++;score+=Math.min(28,val)*(f<=6?3:1)}
    }
    if(hits<9||hits<wires.length*.52)continue
    score+=markers(wires,lean)
    if(score<=quality)continue
    quality=score
    result={heel:wires.at(-1),tip:nut,nut,width,m,c:c+width/2,lean,wires,head:true,maple:true}
   }
  }
 }
 return result
}

// Dark neck against a light background. A saturated blue headstock is
// only a seed. Require a sustained straight silhouette and skin crossing
// the neck before returning a position.
export function outlineBoard(px,flip){
 const at=(x,y)=>4*(600*Math.round(y)+(flip?599-x:x))
 const blue=[]
 for(let x=200;x<580;x+=3)for(let y=60;y<310;y+=3){
  const p=at(x,y),b=px[p+2]
  if(b>px[p]+19&&b>px[p+1]+7&&b<146&&px[p+1]>47)blue.push([x,y])
 }
 if(blue.length<22||blue.length>400)return null
 let tip,y,count=0
 for(let i=0;i<blue.length;i+=4){
  const [x0,y0]=blue[i]
  let n=0,s=0,h=0
  for(const [x,y] of blue)if(Math.abs(x-x0)<18&&Math.abs(y-y0)<18){n++;s+=x;h+=y}
  if(n>count){tip=Math.round(s/n);y=h/n;count=n}
 }
 if(count<22)return null
 let quality=0,m,width,c
 for(let slope=-1.24;slope<.2;slope+=.04){
  for(let w=20;w<=40;w+=4){
   const center=y-tip*slope
   let hits=0
   for(let x=tip-35;x>tip-145;x-=2){
    const edge=slope*x+center-w/2
    const outside=px[at(x,edge-5)+1],inside=px[at(x,edge+5)+1]
    if(outside>115&&inside<110&&outside-inside>36)hits++
   }
   if(hits>quality){quality=hits;m=slope;width=w;c=center}
  }
 }
 if(quality<22)return null
 // A warm patch across the treble edge leads back to the wrist.
 const norm=Math.hypot(1,m),nut=Math.round(tip-19/norm)

 let span=Math.max(130,Math.min(161,18*Math.sqrt(count)))/norm
 // A visible metal neck pickup gives a stronger scale reference when
 // the picking hand lifts away, exposing the full length of the neck.
 let pickup=false
 for(let d=125;d<=190;d+=2){
  let gold=0
  for(let h=-11;h<=11;h+=2)for(let k=0;k<7;k+=2){
   const x=nut-(d+k)/norm
   const p=at(Math.round(x-m*h/norm),x*m+c+h/norm)
   if(px[p]>112&&px[p+1]>90&&px[p]>px[p+2]*1.25&&px[p+1]<px[p]*.97)gold++
  }
  if(gold>=32){span=d/norm;pickup=true;break}
 }
 const heel=Math.round(nut-span)
 return {heel,nut,tip,m,c,width,outline:true,span,pickup}
}
export function silhouette(px,flip,board=outlineBoard(px,flip)){
 if(!board)return null
 const {heel,nut,m,c,width,span,pickup}=board,norm=Math.hypot(1,m)
 const at=(x,y)=>4*(600*Math.round(y)+(flip?599-x:x))
 let weight=0,hand
 // Project both sides of the hand onto the neck axis.
 for(let x=nut-2;x>nut-span*(pickup ? .96 : .83);x--){
  let above=0,below=0
  for(let u=x-8;u<=x+8;u+=2)for(let h=-26;h<=26;h+=2){
   const a=Math.round(u-m*h/norm)
   const p=at(a,u*m+c+h/norm),r=px[p],g=px[p+1],b=px[p+2]
   if(r<49||r<g*1.35||g<b*.85||g>104)continue
   if(h<-7)above++
   if(h>0)below++
  }
  const score=above*2+below-(pickup?0:360)*Math.max(0,(nut-x)/span-.65)
  if(score>weight&&below>9){weight=score;hand=x}
 }
 if(!hand||weight<35||!pickup&&hand<=nut-span*.8)return null
 const fraction=.72*(nut-hand)/(nut-heel)
 const index=Math.max(1,Math.min(19,Math.round(-12*Math.log2(1-fraction)-1)))
 return {...board,hand,index}
}
