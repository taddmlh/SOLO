// Standard tuning, high E first. MIDI pitches remain distinct from fret numbers.
const open=[64,59,55,50,45,40]
const roots='C C♯ D E♭ E F F♯ G A♭ A B♭ B'.split(' ')
const forms=[['maj7',4,7,11],['7',4,7,10],['m7',3,7,10],['',4,7],['m',3,7],['dim',3,6],['sus2',2,7],['sus4',5,7]]
function identify(notes,context){
 const pcs=new Set(notes.map(n=>n%12))
 if(pcs.size<3)return ''
 const possible=[]
 for(const [suffix,...degrees] of forms)for(const root of pcs){
  if(degrees.length+1===pcs.size&&degrees.every(d=>pcs.has((root+d)%12)))possible.push(roots[root]+suffix)
 }
 return possible.includes(context)?context:possible[0]||''
}
// Record compact independent spectral lines before the single-lead path
// suppresses alternate pitches. Avoid counting overtones as extra fingers.
export function lines(peaks,tune=0){
 const ordered=peaks.filter(([hz])=>hz>=80&&hz<1210).sort((a,b)=>a[0]-b[0])
 const max=ordered.reduce((v,p)=>Math.max(v,p[1]),0),out=[]
 for(const [hz,a] of ordered){
  if(a<max*.135||!a)continue
  const pitch=69+12*Math.log2(hz/440)-tune,m=Math.round(pitch)
  if(m<40||m>86||Math.abs(m-pitch)>.32)continue
  if(ordered.some(([g,w])=>{
   const n=Math.round(hz/g)
   return n>=2&&n<=7&&Math.abs(hz-n*g)<Math.max(5,hz*.012)&&w>a*.32
  }))continue
  const harmonic=peaks.some(([g,w])=>w>a*.065&&[2,3].some(n=>Math.abs(g-n*hz)<Math.max(6,g*.009)))
  out.push([m,Math.round(a*100),harmonic])
 }
 return out.sort((a,b)=>b[1]-a[1]).slice(0,6)
}
function coattacks(e,rows,chord){
 const i=Math.round(e.t/.03),end=Math.min(Math.round(e.end/.03),i+8)
 const stem=rows[i]?.[13]==='stem',min=stem?3:4
 if(end-i<min||e.fixed)return []
 const votes=new Map()
 for(let k=i;k<end;k++){
  const tones=rows[k]?.[14]||[],lead=tones.find(p=>p[0]===e.m)
  if(!lead)continue
  for(const [m,a,h] of tones){
   const span=Math.abs(m-e.m)
   if(span<2||span>20||span===12||span===19||a<lead[1]*(stem ? .19:.32))continue
   const v=votes.get(m)||{m,n:0,h:0,first:k,peak:0}
   v.n++;v.h+=+h;v.peak=Math.max(v.peak,a);votes.set(m,v)
  }
 }
 const candidates=[]
 for(const v of [...votes.values()].sort((a,b)=>b.n-a.n||b.peak-a.peak)){
  if(v.first>i+2||v.n<Math.max(min,(end-i)*.57))continue
  if(!stem&&v.h<2&&!chord)continue
  // Exclude a backing note or open string already ringing before this attack.
  if(rows.slice(Math.max(0,i-5),Math.max(0,i-1)).some(d=>d[14]?.some(([m,a])=>m===v.m&&a>v.peak*.5)))continue
  const group=[e.m,v.m]
  if(!stem&&v.h<2&&!forms.some(([s,...d])=>roots.some((r,k)=>r+s===chord&&group.every(m=>[0,...d].includes((m-k)%12)))))continue
  candidates.push(v.m)
 }
 return candidates.slice(0,6)
}
function combinations(a,n){
 if(!n)return [[]]
 return a.flatMap((v,i)=>combinations(a.slice(i+1),n-1).map(t=>[v,...t]))
}
// Enumerate physical voicings rather than assuming root position. A string
// may carry only one pitch and fretted notes must fit a four-fret window.
export function grips(notes,lo=0,hi=22){
 const out=[]
 function add(j,used,min,max,placed){
  if(j===notes.length){
   const span=Math.max(...placed.map(p=>p.s))-Math.min(...placed.map(p=>p.s))
   const width=Math.max(0,max-min)
   out.push({placed,lo:Math.max(1,Math.min(19,Math.round((min+max-3)/2))),cost:.19*width+.48*Math.max(0,span+1-notes.length)})
   return
  }
  for(let s=0;s<6;s++){
   const f=notes[j]-open[s]
   if(used&(1<<s)||f<lo||f>hi)continue
   const a=f?Math.min(min,f):min,b=Math.max(max,f)
   if(b-a>3)continue
   add(j+1,used|(1<<s),a,b,[...placed,{m:notes[j],s,f}])
  }
 }
 add(0,0,23,0,[])
 return out
}
export function shapeHints(seq,rows,chordAt,expressive){
 for(const e of seq){
  e.extra=[];e.shape='';e.grips=[];e.phrase=null;e.window=null
  const chord=chordAt(e.t)?.label
  if(e.fixed||expressive(e))continue
  const candidates=coattacks(e,rows,chord)
  search:for(let n=Math.min(3,candidates.length);n>0;n--)for(const more of combinations(candidates,n)){
   const pitches=[e.m,...more]
   if(n>1&&!identify(pitches,chord))continue
   const fits=grips(pitches,e.lo,e.hi).filter(g=>g.placed.every(p=>{
    const row=rows[Math.round(e.t/.03)]
    return !row?.[8]||(row[8][(p.f-row[4])*6+p.s]??0)>-55
   }))
   if(fits.length){
    e.grips=fits
    e.shape=more.length===1?'Double stop':identify(pitches,chord)+(more.length===2?' triad':' chord')
    break search
   }
  }
 }
 // A broken chord is a run of distinct attacks. Its notes keep their times.
 for(let i=0;i+2<seq.length;i++){
  const part=seq.slice(i,i+3)
  if(part.some(e=>e.fixed||e.grips.length||expressive(e))||part[2].t-part[0].t>1.35||part.some((e,j)=>j&&e.t-part[j-1].end>.36))continue
  const notes=part.map(e=>e.m),chord=chordAt(part[1].t)?.label,label=identify(notes,chord)
  if(!label||label.includes("sus")&&chord&&label!==chord)continue
  const fits=grips(notes,Math.max(...part.map(e=>e.lo)),Math.min(...part.map(e=>e.hi)))
  if(!fits.length)continue
  for(const [j,e] of part.entries()){
   if(e.phrase)continue
   e.phrase={label,group:part,slot:j}
   e.shape=label+' arpeggio'
   e.grips=fits.map(g=>({...g,placed:[g.placed[j],...g.placed.filter((_,k)=>k!==j)]}))
  }
 }
 planWindows(seq,rows)
}
export function scoreGrip(e,s,f,rows){
 if(!e.grips?.length)return {cost:0}
 const start=Math.round(e.t/.03)
 const weak=rows[start]?.[12]
 let best=null
 for(const g of e.grips){
  if(g.placed[0].s!==s)continue
  let cost=g.cost
  if(e.planned!=null)cost+=.45*Math.abs(g.lo-e.planned)
  if(weak!=null)cost+=.45*Math.abs(g.lo-weak)
  if(!best||cost<best.cost)best={cost,grip:g}
 }
 return best||{cost:6}
}
export function chooseGrip(e,c){
 if(e.planned!=null&&c.f>=e.planned&&c.f<=e.planned+3)e.window=e.planned
 if(!c.grip){e.shape='';return}
 if(!e.phrase)e.extra=c.grip.placed.slice(1)
 if(e.lo===0&&e.hi===22&&c.grip.placed.every(p=>p.f))e.window=e.window!=null&&c.grip.placed.every(p=>p.f>=e.window&&p.f<=e.window+3)?e.window:c.grip.lo
}

// Trace the cheapest four-fret position through the phrase in both directions.
// A poor fit can break a run. Visual constraints are still enforced by infer.
function planWindows(seq,rows){
 const path=[]
 for(const [i,e] of seq.entries()){
  const hint=rows[Math.round(e.t/.03)]?.[12]
  const gap=i?Math.max(0,e.t-seq[i-1].end):Infinity
  const frets=e.fixed?[e.f]:open.map(o=>e.m-o).filter(f=>f>=e.lo&&f<=e.hi)
  const outside=(f,k)=>f?Math.max(k-f,f-k-3,0):0
  path.push(Array.from({length:19},(_,j)=>{
   const k=j+1
   let cost=e.grips.length?Math.min(...e.grips.map(g=>g.cost+3*Math.max(...g.placed.map(p=>outside(p.f,k))))):
    Math.min(...frets.map(f=>3*outside(f,k)+(f ? .08*Math.abs(f-k-1.5):.35)))
   if(e.z!=null)cost+=2*Math.abs(k+1.5-e.z)
   else if(hint!=null)cost+=.5*Math.abs(k-hint)
   else cost+=.09*Math.max(0,k-13)+.012*Math.abs(k-8)
   let prev=null,best=Infinity
   if(gap<2)for(const p of path[i-1]){
    const v=p.cost+Math.min(5,.72*Math.abs(p.k-k))/(1+gap*3)
    if(v<best){prev=p;best=v}
   }
   return {k,cost:cost+(prev?best:0),prev}
  }))
 }
 let step
 for(let i=seq.length-1;i>=0;i--){
  step=step??path[i].reduce((a,b)=>a.cost<=b.cost?a:b)
  const e=seq[i]
  const supported=e.grips.length||rows[Math.round(e.t/.03)]?.[12]!=null||
   seq.slice(Math.max(0,i-4),i+5).some(h=>h!==e&&(h.m!==e.m||h.z!=null)&&Math.max(e.t-h.end,h.t-e.end)<1.2)
  e.planned=supported&&e.lo===0&&e.hi===22&&!e.fixed?step.k:null
  step=step.prev
 }
}

// During a held grip the dominant partial can swap between strings. Join
// short alternations only while both fundamentals remain independently audible.
export function joinStops(ms,rows,protectedAt){
 for(let i=0;i<ms.length;i++){
  if(!ms[i]||ms[i]===ms[i-1]||rows[i][13]!=='stem'||protectedAt(i))continue
  let j=i+1
  while(j<ms.length&&ms[j]===ms[i])j++
  if(j-i<3||j-i>8||!ms[j])continue
  const e={t:i*.03,end:j*.03,m:ms[i]}
  if(!coattacks(e,rows).includes(ms[j])||!grips([ms[i],ms[j]],rows[i][4]??0,rows[i][5]??22).length)continue
  const pair=[ms[i],ms[j]]
  let k=j,last=j-1
  while(k<ms.length&&pair.includes(ms[k])&&rows[k][13]==='stem'&&!protectedAt(k)){
   if(pair.every(m=>rows[k][14]?.some(p=>p[0]===m)))last=k
   if(k-last>1)break
   k++
  }
  if(last>=j+2&&ms.slice(j,last+1).includes(ms[i])){
   // A one-frame tail is below the attack resolution.
   if(k===last+2&&ms[k]!==ms[last+1])last++
   ms.fill(ms[i],j,last+1)
  }
 }
}
