import {fft,getHannWindow} from '../vendor/fft.js'
const labels='C C♯ D E♭ E F F♯ G A♭ A B♭ B'.split(' ')
const N=4096, rate=12000, hop=1500
const states=[null]
for(let root=0;root<12;root++){
 for(const [quality,third,seventh] of [['',4],['m',3],['7',4,10],['m7',3,10],['maj7',4,11]]){
  states.push({root,third:(root+third)%12,fifth:(root+7)%12,
    extra:seventh?(root+seventh)%12:-1,label:labels[root]+quality})
 }
}
function scores(p,b){
 const sum=p.reduce((a,x)=>a+x,0),low=b.reduce((a,x)=>a+x,0)
 const values=new Float32Array(states.length).fill(-2)
 values[0]=0
 if(!sum)return values
 for(let i=1;i<states.length;i++){
  const {root,third,fifth,extra}=states[i]
  const r=p[root]/sum,t=p[third]/sum,f=p[fifth]/sum
  if(Math.min(r,t,f)<.045)continue
  const bass=low?b[root]/low:0
  const triad=r+t+f
  const support=Math.min(r,t,f)
  let score=triad+1.35*support+.23*bass-.68
  if(extra>=0)score+=p[extra]/sum-.15
  values[i]=score
 }
 return values
}
// Weighted pitch classes from the untouched 12 kHz mix. Preserve bass
// evidence separately so a sustained high solo note need not be the root.
export async function chords(samples,tuning=0,progress=()=>{}){
 const win=getHannWindow(N),x=new Float32Array(N),re=x.slice(),im=x.slice(),mag=x.slice()
 const frames=[]
 let max=0
 for(let start=0;start<samples.length;start+=hop){
  const offset=start+hop/2-N/2
  for(let i=0;i<N;i++)x[i]=(samples[offset+i]||0)*win[i]
  fft(re,im,x,N)
  let peak=0
  for(let i=10;i<=410;i++)peak=Math.max(peak,mag[i]=Math.hypot(re[i],im[i]))
  max=Math.max(max,peak)
  const p=new Float32Array(12),b=p.slice(),partials=[]
  for(let i=11;i<410;i++){
   const m=mag[i]
   if(m<peak*.045||m<=mag[i-1]||m<mag[i+1])continue
   const hz=(i+.5*(mag[i-1]-mag[i+1])/(mag[i-1]-2*m+mag[i+1]))*rate/N
   const pitch=69+12*Math.log2(hz/440)-tuning,note=Math.round(pitch),pc=note%12
   let weight=Math.sqrt(m)*(1-2.8*(pitch-note)**2)
   if(hz<165)b[pc]+=m
   for(const [base,amp] of partials){
    const k=Math.round(hz/base)
    if(k>1&&k<=6&&Math.abs(hz-base*k)<Math.max(2,hz*.009)&&amp>m*1.4){weight*=.22;break}
   }
   partials.push([hz,m])
   p[pc]+=weight*(hz>500?.55:1)
  }
  frames.push({p,b,peak})
  if(frames.length%100===0){progress(Math.floor(start/samples.length*100));await new Promise(r=>setTimeout(r,0))}
 }
 // Penalise chord changes across adjacent frames. Silence resets the path.
 let prev=new Float64Array(states.length)
 const back=[],evidence=[]
 for(let i=0;i<frames.length;i++){
  const p=new Float32Array(12),b=p.slice()
  for(let j=Math.max(0,i-2);j<=Math.min(frames.length-1,i+2);j++){
   const w=3-Math.abs(j-i)
   for(let k=0;k<12;k++){p[k]+=frames[j].p[k]*w;b[k]+=frames[j].b[k]*w}
  }
  const silent=frames[i].peak<Math.max(.01,max*.011)
  if(silent)p.fill(0)
  const local=scores(p,b),best=prev.indexOf(Math.max(...prev))
  const next=new Float64Array(states.length),links=new Uint8Array(states.length)
  for(let k=0;k<states.length;k++){
   const change=prev[best]-(silent?0:.85)
   links[k]=prev[k]>=change?k:best
   next[k]=Math.max(prev[k],change)+local[k]
  }
  back.push(links);evidence.push(local);prev=next
 }
 let last=prev.indexOf(Math.max(...prev))
 const path=[]
 for(let i=back.length-1;i>=0;i--){path[i]=last;last=back[i][last]}
 const out=[]
 for(let i=0;i<path.length;){
  let j=i,margin=0
  const id=path[i]
  while(j<path.length&&path[j]===id){
   const row=evidence[j++]
   let alt=0
   for(let k=1;k<states.length;k++)if(states[k].root!==states[id]?.root||states[k].third!==states[id]?.third)alt=Math.max(alt,row[k])
   margin+=row[id]-alt
  }
  out.push({start:i*hop/rate,end:Math.min(j*hop,samples.length)/rate,
   label:states[id]?.label||'',uncertain:!!id&&margin/(j-i)<.09})
  i=j
 }
 return out
}
