// Fret numbering for wire runs that were found without fret numbers.
// Fret positions follow d(n)=1-2^(-n/12) of the scale length, and a straight
// neck seen through any camera maps d to the image by a 1D projective map.
// A run of evenly found wires alone cannot tell its fret numbers, because a
// geometric sequence looks the same after shifting it by a fret. The numbers
// come from a numbered view of the same neck or from the inlay dots.
import {overlayPoint} from './board.js'

const q=2**(-1/12)

// Least squares x=(a*g+b)/(c*g+1) for g=q^n, written x=a*g+b-c*g*x.
export function fitFrets(points){
 if(points.length<3)return null
 const M=[[0,0,0],[0,0,0],[0,0,0]],r=[0,0,0]
 for(const [n,x,w=1] of points){
  const g=q**n,row=[g,1,-g*x]
  for(let i=0;i<3;i++){r[i]+=w*row[i]*x;for(let j=0;j<3;j++)M[i][j]+=w*row[i]*row[j]}
 }
 for(let i=0;i<3;i++){
  let p=i
  for(let k=i+1;k<3;k++)if(Math.abs(M[k][i])>Math.abs(M[p][i]))p=k
  ;[M[i],M[p]]=[M[p],M[i]];[r[i],r[p]]=[r[p],r[i]]
  if(Math.abs(M[i][i])<1e-12)return null
  for(let k=i+1;k<3;k++){const f=M[k][i]/M[i][i];for(let j=i;j<3;j++)M[k][j]-=f*M[i][j];r[k]-=f*r[i]}
 }
 const s=[0,0,0]
 for(let i=2;i>=0;i--){let v=r[i];for(let j=i+1;j<3;j++)v-=M[i][j]*s[j];s[i]=v/M[i][i]}
 const at=n=>{const g=q**n;return (s[0]*g+s[1])/(s[2]*g+1)}
 const rms=Math.sqrt(points.reduce((v,[n,x])=>v+(at(n)-x)**2,0)/points.length)
 return {at,rms}
}

// Mean brightness across the middle of the board at each board x.
export function neckProfile(b,lum,flip=0){
 const P=new Float32Array(640).fill(NaN)
 for(let x=0;x<640;x++){
  let s=0,n=0
  for(let f=.2;f<=.81;f+=.1){
   let [u,v]=overlayPoint({...b,motion:null,flip:0},x,b.width*f)
   u=Math.round(u);v=Math.round(v)
   if(u<1||u>598||v<1||v>448)continue
   s+=lum[v*600+(flip?599-u:u)];n++
  }
  if(n>=5)P[x]=s/n
 }
 return P
}

const ridge=(P,x,r)=>P[x]-(P[x-r]+P[x+r])/2

// Fret number of wires[k] on a numbered map.
export function fretOf(b,k){
 return b.anchor!=null?11+k-b.anchor:k+1
}

// Give a run found without fret numbers the numbers of a numbered map of
// the same neck a moment earlier or later. Each wire of the run must sit on
// a wire of the numbered map, so a shift of one fret cannot pass.
export function labelRun(run,grid){
 const flat=b=>({...b,flip:0})
 const wires=[...run.wires].sort((a,b)=>b-a)
 const lines=grid.wires.map((x,k)=>({fret:fretOf(grid,k),a:overlayPoint(flat(grid),x,0),b:overlayPoint(flat(grid),x,grid.width)}))
 const votes=new Map()
 let inside=0
 for(let j=0;j<wires.length;j++){
  const lo=wires[Math.max(0,j-1)],hi=wires[Math.min(wires.length-1,j+1)]
  const gap=Math.abs(lo-hi)/((j>0&&j<wires.length-1)?2:1)
  const [px,py]=overlayPoint(flat(run),wires[j],run.width/2)
  let best=null
  for(const l of lines){
   const dx=l.b[0]-l.a[0],dy=l.b[1]-l.a[1],L=Math.hypot(dx,dy)
   if(!L)continue
   const along=((px-l.a[0])*dx+(py-l.a[1])*dy)/L/L
   if(along<-.3||along>1.3)continue
   const d=Math.abs((px-l.a[0])*dy-(py-l.a[1])*dx)/L
   if(!best||d<best.d)best={d,fret:l.fret}
  }
  if(!best)continue
  inside++
  if(best.d<gap/3){const k=best.fret-j;votes.set(k,(votes.get(k)||0)+1)}
 }
 let first=null,count=0
 for(const [k,v] of votes)if(v>count){count=v;first=k}
 if(count<4||count<inside*.6||first<1||first+wires.length-1>24)return null
 const {partial,glints,short,angled,limited,...rest}=run
 return {...run,wires,nut:wires[0],heel:wires.at(-1),anchor:11-first,numberedFrom:count}
}

// Carry fret numbers along each shot, one sample at a time, into runs
// that were found without them. Never across a transition.
export function propagateNumbers(maps,shots,mixed,times,reach=.55){
 const loose=b=>b?.wires?.length>=4&&!b.heldGrid&&!b.blend&&!b.motion&&!numberedSource(b)
 const numberedSource=b=>b?.wires?.length&&!b.outline&&(b.anchor!=null||b.inlays||!b.partial&&!b.glints&&!b.angled&&!b.short)
 const out=maps.slice()
 let carried=0
 for(const step of [1,-1]){
  for(let k=0;k<maps.length;k++){
   const i=step>0?k:maps.length-1-k
   if(!loose(out[i])||mixed.has(i))continue
   for(let j=i-step;j>=0&&j<maps.length&&Math.abs(times[j]-times[i])<=reach;j-=step){
    if(shots[j]!==shots[i]||mixed.has(j))break
    const g=out[j]
    if(!numberedSource(g)||g.heldGrid||g.blend)continue
    const labelled=labelRun(out[i],g)
    if(labelled){out[i]=labelled;carried++}
    break
   }
  }
 }
 return {maps:out,carried}
}

// Inlay positions on a standard neck: single dots, double at 12 and 24.
const DOTS=new Set([3,5,7,9,12,15,17,19,21,24])

function sampler(lum,flip){
 return (u,v)=>{
  u=Math.round(u);v=Math.round(v)
  if(u<0||u>599||v<0||v>449)return NaN
  return lum[v*600+(flip?599-u:u)]
 }
}

// Brightest (or darkest) spot in each cell between two wires, measured
// against the same row near both wires so strings cancel out.
export function cellContrast(b,lum,flip=0){
 const at=sampler(lum,flip),flat={...b,motion:null,flip:0}
 const wires=[...b.wires].sort((a,c)=>c-a),cells=[]
 for(let j=0;j+1<wires.length;j++){
  const a=wires[j],c=wires[j+1],cw=a-c,mid=(a+c)/2
  let hi=-Infinity,lo=Infinity,n=0
  for(let f=.12;f<=.881;f+=.04){
   const h=b.width*f
   const centre=(at(...overlayPoint(flat,mid-cw*.06,h))+at(...overlayPoint(flat,mid,h))+at(...overlayPoint(flat,mid+cw*.06,h)))/3
   const left=at(...overlayPoint(flat,mid+cw*.36,h)),right=at(...overlayPoint(flat,mid-cw*.36,h))
   const up=at(...overlayPoint(flat,mid,h-b.width*.17)),down=at(...overlayPoint(flat,mid,h+b.width*.17))
   // A dot is small: brighter (or darker) than the cell on all four sides.
   const b1=centre-Math.max((left+right)/2,(up+down)/2),d1=Math.min((left+right)/2,(up+down)/2)-centre
   if(b1!==b1||d1!==d1)continue
   n++;if(b1>hi)hi=b1;if(-d1<lo)lo=-d1
  }
  cells.push(n>=8?{bright:hi,dark:-lo}:null)
 }
 return cells
}

// Fret numbers of a run from the dot pattern in its cells. Cell j lies
// between wires[j] and wires[j+1], the space of fret first+j+1.
export function numberFromInlays(b,lum,flip=0,polarity=null){
 const wires=[...b.wires].sort((a,c)=>c-a)
 if(wires.length<6)return null
 const cells=cellContrast(b,lum,flip),results=[]
 for(const pol of polarity?[polarity]:['bright','dark']){
  const e=cells.map(c=>c?Math.max(0,c[pol]):null)
  for(let first=1;first+wires.length-1<=24;first++){
   const dot=[],plain=[]
   e.forEach((v,j)=>{if(v!=null)(DOTS.has(first+j+1)?dot:plain).push(v)})
   if(dot.length<2||plain.length<2)continue
   const m=x=>x.reduce((s,v)=>s+v,0)/x.length
   const sd=Math.sqrt((dot.reduce((s,v)=>s+(v-m(dot))**2,0)+plain.reduce((s,v)=>s+(v-m(plain))**2,0))/(dot.length+plain.length-2))||1
   // Every dotted cell must stand out, not only on average.
   const weakest=Math.min(...dot),strongest=Math.max(...plain)
   results.push({first,pol,t:(m(dot)-m(plain))/sd,clean:weakest>strongest,contrast:m(dot)-m(plain)})
  }
 }
 results.sort((a,c)=>c.t-a.t)
 const best=results[0],next=results.find(r=>r.first!==best?.first)
 if(!best||best.t<2.5||best.contrast<12||next&&best.t-next.t<1.2)return null
 return {first:best.first,polarity:best.pol,t:best.t,margin:best.t-(next?.t||0),clean:best.clean}
}

// A run with fret numbers in the anchored layout: wires[anchor] is wire 11.
export function withNumbers(run,first,how){
 const wires=[...run.wires].sort((a,c)=>c-a)
 return {...run,wires,nut:wires[0],heel:wires.at(-1),anchor:11-first,numberedBy:how}
}

// Grow a numbered run one wire at a time toward the nut while the next
// wire is actually seen where the local spacing predicts it. Each step
// extrapolates only one fret, so perspective error cannot build up.
export function extendRun(b,lum,flip=0){
 if(b.anchor==null)return b
 const wires=[...b.wires].sort((a,c)=>c-a)
 if(wires.length<5)return b
 const first=11-b.anchor
 const P=neckProfile(b,lum,flip),r=2
 const sign=Math.sign(wires.reduce((s,x)=>s+(ridge(P,Math.round(x),r)||0),0))||1
 const seen=wires.map(x=>sign*ridge(P,Math.round(x),r)).filter(v=>v===v).sort((a,c)=>a-c)
 const typical=seen[seen.length>>1]
 if(!(typical>3))return b
 const points=wires.map((x,j)=>[first+j,x])
 let fret=first,misses=0,added=0
 while(fret>1&&misses<2){
  const fit=fitFrets(points.slice(0,8))
  if(!fit)break
  const n=fret-1,x=fit.at(n),gap=Math.abs(x-fit.at(fret))
  if(!(x>2&&x<637)||!(P[Math.round(x)]===P[Math.round(x)]))break
  let best=null
  for(let y=Math.round(x-gap*.18);y<=Math.round(x+gap*.18);y++){
   // Under glare a wire can turn dark on a bright board: either polarity.
   const v=Math.abs(ridge(P,y,r))
   if(v===v&&(!best||v>best.v))best={y,v}
  }
  if(best&&best.v>Math.max(4,typical*.45)){points.unshift([n,best.y]);misses=0;added++}
  else{points.unshift([n,x]);misses++}
  fret=n
 }
 // Never keep unseen wires at the end of the extension.
 while(misses-->0)points.shift(),fret++
 if(!added)return b
 const out=points.map(p=>p[1])
 return {...b,wires:out,nut:out[0],anchor:11-fret,extended:added}
}
