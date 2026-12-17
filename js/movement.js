// 30 ms soundtrack bins. A pause lowers the cost of repositioning. A
// continuous pitch sweep only favours motion already supported by vision.
export function cues(frames,gate){
 const pitch=frames.map(([hz,p])=>hz>0&&p>gate?12*Math.log2(hz/440):null)
 const result=pitch.map(()=>({}))
 for(let i=0,j;i<pitch.length;i=j){
  j=i+1
  if(pitch[i]!=null)continue
  while(j<pitch.length&&pitch[j]==null)j++
  if(j-i>=5)for(let k=i;k<j;k++)result[k].rest=true
 }
 for(let i=3;i<pitch.length;i++){
  const p=pitch.slice(i-3,i+1)
  if(p.includes(null))continue
  const delta=p[3]-p[0],dir=Math.sign(delta)
  if(Math.abs(delta)<.4){result[i].steady=true;continue}
  if(Math.abs(delta)<2.4||p.slice(1).some((v,k)=>(v-p[k])*dir<.13||Math.abs(v-p[k])>2.6))continue
  // Avoid short excursions that immediately return (bend/release).
  if(pitch.slice(i+1,i+6).some(v=>v!=null&&Math.abs(v-p[0])<.55))continue
  for(let k=i-2;k<=i;k++)result[k].sweep=dir
 }
 return result
}

// Solve weighted position, velocity and acceleration errors together.
// The symmetric system has just two off-diagonals. LDL decomposition
// keeps each forward/backward solve linear in the length of the video.
export function trajectory(observations,signals){
 const n=observations.length
 if(!observations.some(Boolean))return Array(n).fill(null)
 const vec=()=>new Float64Array(n)
 let x=vec()
 for(let pass=0;pass<5;pass++){
  const d=vec(),a=vec(),b=vec(),y=vec()
  for(let i=0;i<n;i++){
   const o=observations[i],s=signals[i]||{}
   if(o){
    const err=pass?Math.abs(x[i]-o.fret):0
    const weight=o.weight/(1+(err/2.1)**2)
    d[i]+=weight;y[i]+=weight*o.fret
   }
   if(!i)continue
   const v=x[i]-x[i-1]
   const follows=s.sweep&&s.sweep*v>0
   const w=(s.rest ? .14 : follows ? .24 : s.steady ? 3 : 1.3)/Math.hypot(.55,v)
   d[i]+=w;d[i-1]+=w;a[i]-=w
   if(i>1){
    const z=(s.rest||signals[i-1]?.rest) ? .22 : follows ? .55 : 1.65
    d[i]+=z;d[i-1]+=4*z;d[i-2]+=z
    a[i]-=2*z;a[i-1]-=2*z;b[i]+=z
   }
  }
  for(let i=1;i<n;i++){
   if(i>1){
    const cross=b[i]*a[i-1]
    b[i]/=d[i-2];d[i]-=b[i]**2*d[i-2]
    a[i]-=cross;y[i]-=b[i]*y[i-2]
   }
   a[i]/=d[i-1];d[i]-=a[i]**2*d[i-1];y[i]-=a[i]*y[i-1]
  }
  for(let i=n-1;i>=0;i--)x[i]=y[i]/d[i]-(a[i+1]||0)*(x[i+1]||0)-(b[i+2]||0)*(x[i+2]||0)
 }
 return Array.from(x,v=>Math.max(1,Math.min(19,v)))
}

export function reconstruct(rows,frames,gate,samples,shots=[]){
 if(!samples.length||!rows.length)return
 const audio=cues(frames,gate),signals=[]
 const obs=samples.map(t=>{
  const k=Math.min(rows.length-1,Math.round(t/.03)),r=rows[k]
  const span=audio.slice(Math.max(0,k-4),k+1)
  signals.push({rest:span.some(s=>s.rest),sweep:span.find(s=>s.sweep)?.sweep,steady:span.filter(s=>s.steady).length>=3})
  if(r[11]==='fade')return null
  if(Number.isFinite(r[17]?.contact))return {fret:r[17].contact,weight:5}
  if(r[11]==='seen')return {fret:r[4],weight:18}
  const w=r[15],g=r[17]
  if(g?.hand!=null&&Number.isFinite(g.index)&&!g.heldGrid&&!g.motion)return {fret:g.index,weight:7}
  if(Number.isFinite(g?.shadow)&&!g.motion&&!g.heldGrid)return {fret:g.shadow,weight:4}
  if(Number.isFinite(w?.index)&&!w.heldGrid&&!w.age)return {fret:w.index,weight:w.maple||w.head?8:2}
  if(Number.isFinite(r[12])&&r[11]!=='position')return {fret:r[12],weight:1}
  return null
 })
 // Isolated excursions between agreeing neighbours are poor anchors.
 const clean=obs.map((o,i)=>{
  const l=obs[i-1],r=obs[i+1]
  if(o&&o.weight<=5){
   let support=0
   for(let k=Math.max(0,i-3);k<=Math.min(obs.length-1,i+3);k++)
    if(shots[i]===shots[k]&&obs[k]&&Math.abs(obs[k].fret-o.fret)<2)support++
   if(support<(o.weight===1?3:2))return null
  }
  return o&&l&&r&&Math.abs(l.fret-r.fret)<=1&&Math.abs(o.fret-l.fret)>3?null:o
 })
 // Strong anchors that agree on either side support a long hold.
 // A single weak observation only has local influence.
 const distance=Array(clean.length).fill(Infinity)
 let last
 for(let i=0;i<clean.length;i++)if(clean[i]?.weight>=5){
  if(last!=null&&Math.abs(clean[last].fret-clean[i].fret)<=1)distance.fill(0,last,i)
  last=i
 }
 for(const sign of [1,-1]){
  let ttl=-Infinity
  for(let k=0;k<clean.length;k++){
   const i=sign===1?k:clean.length-1-k
   if(clean[i])ttl=Math.max(ttl,k+(clean[i].weight>=5?40:9))
   distance[i]=Math.min(distance[i],k-ttl)
  }
 }
 const path=trajectory(clean,signals)
 let j=0,lo
 for(const [i,r] of rows.entries()){
  const t=i*.03
  while(j+1<samples.length&&samples[j+1]<=t)j++
  const u=Math.max(0,Math.min(1,(t-samples[j])/.15)),k=Math.min(samples.length-1,j+Number(u>=.5))
  if(distance[k]>0){
   r[18]={raw:obs[k]?.fret??null,position:null,cue:'',observed:false}
   r[2]=r[4]=r[5]=r[8]=null;r[6]=true;r[11]='audio';lo=null;continue
  }
  const pos=path[j]+u*((path[j+1]??path[j])-path[j])
  const observed=clean[k],confirmed=observed&&Math.abs(observed.fret-pos)<1.5
  const cue=audio[i]
  r[18]={raw:obs[k]?.fret??null,position:+pos.toFixed(2),cue:cue.sweep>0?'Rising sweep':cue.sweep<0?'Falling sweep':cue.rest?'Phrase gap':cue.steady?'Steady pitch':'',observed:!!confirmed}
  if(lo==null||Math.abs(lo-pos)>.64)lo=Math.round(pos)
  if(r[8]&&r[4]!==lo){
   const shift=(lo-r[4])*6,mask=r[8]
   r[8]=mask.map((_,n)=>mask[n+shift]??null)
  }
  if(!confirmed){r[8]=null;r[11]=r[11]==='fade'?'fade':'inferred'}
  else if(['audio','held','early'].includes(r[11]))r[11]='wide'
  r[2]=lo+1.5;r[4]=lo;r[5]=lo+3;r[6]=false
 }
}
