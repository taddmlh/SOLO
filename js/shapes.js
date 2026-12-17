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
export function shapeHints(seq,rows,chordAt,expressive,pins=[],scale=null){
 for(const [idx,e] of seq.entries()){
  e.extra=[];e.shape='';e.grips=[];e.phrase=null;e.window=null
  e.context=null;e.moving=expressive(e)
  if(e.lo===0&&e.hi===22&&!e.fixed){
   e.context=contextFor(e,rows,chordAt,pins,scale)
   const wide=rows[Math.round(e.t/.03)]?.[15]
   e.wideIndex=wide?e.context.near:null
   // A louder upper partial can mask a fretted fundamental. Only
   // reconsider it with concurrent evidence and a compatible voicing.
   const grip=e.context.best
   const near=e.context.near
   if(!e.originalMidi&&!wide&&near!=null&&e.anchor&&e.m>64+near+5&&!expressive(e)&&
      open.some(o=>e.m-12-o>=near-1&&e.m-12-o<=near+4)){
    const frames=rows.slice(Math.max(0,Math.round(e.t/.03)-2),Math.round(e.end/.03)+2)
    const lower=frames.filter(d=>d[14]?.some(p=>p[0]===e.m-12)).length
    if(lower>=Math.max(2,frames.length*.22)&&dictionary.get(chordAt(e.t)?.label)?.includes(e.m%12)){
     e.originalMidi=e.m;e.m-=12
    }
   }
   const scaleTone=scale?.pcs.includes(e.m%12)
   if(!e.originalMidi&&!wide&&grip&&!expressive(e)&&(grip.placed.some(p=>p.m===e.m-12)||
      scaleTone&&open.some(o=>e.m-12-o>=grip.lo&&e.m-12-o<=grip.lo+3))&&
      !open.some(o=>e.m-o>=grip.lo&&e.m-o<=grip.lo+3)){
    const frames=rows.slice(Math.round(e.t/.03),Math.round(e.end/.03))
    const support=m=>frames.filter(d=>d[14]?.some(p=>p[0]===m)).length
    // An upper partial may dominate a passing tone within a held shape.
    const prev=seq[idx-1]
    const passing=scaleTone&&prev?.context?.label===e.context.label&&prev.originalMidi&&
      e.t-prev.end<.18&&Math.abs(prev.m-(e.m-12))<=2&&
      grip.placed.some(p=>p.m===prev.m&&e.m-12-open[p.s]>=grip.lo&&e.m-12-open[p.s]<=grip.lo+3)
    if(support(e.m-12)>=2&&(passing&&support(e.m-12)>=frames.length*.3||
       support(e.m-12)>=frames.length*.45&&support(e.m-12)>support(e.m))){
     e.originalMidi=e.m;e.m-=12
    }
   }
  }
  const chord=chordAt(e.t)?.label
  if(e.fixed||expressive(e))continue
  const candidates=coattacks(e,rows,chord)
  search:for(let n=Math.min(3,candidates.length);n>0;n--)for(const more of combinations(candidates,n)){
   const pitches=[e.m,...more]
   if(n>1&&!identify(pitches,chord))continue
   const fits=grips(pitches,e.lo,e.hi).filter(g=>g.placed.every(p=>{
    const row=rows[Math.round(e.t/.03)]
    if(e.wideIndex!=null&&p.f&&(p.f<e.wideIndex-2||p.f>e.wideIndex+5))return false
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
  const fits=grips(notes,Math.max(...part.map(e=>e.lo)),Math.min(...part.map(e=>e.hi))).filter(g=>g.placed.every((p,j)=>part[j].wideIndex==null||!p.f||Math.abs(p.f-part[j].wideIndex-1.5)<=3.5))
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
  const hint=e.context?.near??rows[Math.round(e.t/.03)]?.[12]
  const gap=i?Math.max(0,e.t-seq[i-1].end):Infinity
  const frets=e.fixed?[e.f]:open.map(o=>e.m-o).filter(f=>f>=e.lo&&f<=e.hi)
  const outside=(f,k)=>f?Math.max(k-f,f-k-3,0):0
  path.push(Array.from({length:19},(_,j)=>{
   const k=j+1
   let cost=e.grips.length?Math.min(...e.grips.map(g=>g.cost+3*Math.max(...g.placed.map(p=>outside(p.f,k))))):
    Math.min(...frets.map(f=>3*outside(f,k)+(f ? .08*Math.abs(f-k-1.5):.35)))
   if(e.z!=null)cost+=2*Math.abs(k+1.5-e.z)
   else if(hint!=null)cost+=.5*Math.max(0,Math.abs(k-hint)-(e.context?.best?2:0))
   else cost+=.09*Math.max(0,k-13)+.012*Math.abs(k-8)
   if(e.wideIndex!=null)cost+=3*Math.abs(k-e.wideIndex)
   const grip=e.context?.best
   if(grip){
    const miss=Math.max(0,k-grip.lo,grip.hi-k-3)
    cost+=Math.min(5,miss*1.55)+.14*Math.abs(k-grip.lo)
   }
   if(e.anchor&&e.wideIndex==null&&e.z==null&&hint===e.anchor.fret)
    cost+=.85*e.anchor.weight*Math.max(0,Math.abs(k-hint)-1)
   const hold=e.anchor?.hold&&!e.fixed&&!e.moving&&e.wideIndex==null&&e.z==null
   if(hold)cost+=e.anchor.weight*Math.min(7,Math.abs(k-e.anchor.fret)*1.35)
   let prev=null,best=Infinity
   if(gap<2||hold&&i)for(const p of path[i-1]){
    const change=e.moving||seq[i-1].moving||e.fixed||e.grips.some(g=>g.placed.length>=3)
    const v=p.cost+Math.min(15,1.08*Math.abs(p.k-k)+(p.k===k?0:1.2))*
      (change?.65:hold?1.6:1)/(1+gap*(hold?.35:3))
    if(v<best){prev=p;best=v}
   }
   return {k,cost:cost+(prev?best:0),prev}
  }))
 }
 let step
 for(let i=seq.length-1;i>=0;i--){
  step=step??path[i].reduce((a,b)=>a.cost<=b.cost?a:b)
  const e=seq[i]
  const supported=e.context?.best||e.context?.near!=null||e.grips.length||rows[Math.round(e.t/.03)]?.[12]!=null||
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

// Chords supply pitch classes. Actual measured octaves decide the voicing.
const dictionary=new Map()
for(const [suffix,...degrees] of forms)roots.forEach((r,i)=>{
 dictionary.set(r+suffix,[0,...degrees].map(n=>(i+n)%12))
})

// Relative keys share their scale tones. Use chord duration and tonic
// resolution to choose the name, withholding a guess on sparse evidence.
export function keyFit(rows,harmony){
 const chords=harmony.filter(c=>dictionary.has(c.label)&&c.end-c.start>=.5)
 if(new Set(chords.map(c=>c.label)).size<3)return null
 const hist=Array(12).fill(0)
 for(const d of rows)if(d[0])hist[d[0]%12]++
 const sum=hist.reduce((a,b)=>a+b,0)
 if(sum<60||hist.filter(n=>n>sum*.02).length<5)return null
 const keys=roots.map((name,r)=>{
  const pcs=[0,2,4,5,7,9,11].map(n=>(n+r)%12)
  const fit=pcs.reduce((v,n)=>v+hist[n],0)/sum
  const rel=(r+9)%12
  let maj=0,min=0,inside=0,total=0
  for(const c of chords){
   const w=Math.min(8,c.end-c.start)*(c.uncertain ? .4:1)
   total+=w
   if(dictionary.get(c.label).every(n=>pcs.includes(n)))inside+=w
   if(c.label===name)maj+=w
   if(c.label===roots[rel]+'m')min+=w
  }
  const minor=min>maj
  return {pcs,fit,root:minor?rel:r,quality:minor?'minor':'major',support:inside/total,
   score:.46*fit+.44*inside/total+.1*Math.max(maj,min)/total}
 }).sort((a,b)=>b.score-a.score)
 const k=keys[0]
 return k.support>=.68&&k.fit>=.74&&k.score-keys[1].score>.035?k:null
}

function contextFor(e,rows,chordAt,pins,scale){
 const chord=chordAt(e.t),pcs=dictionary.get(chord?.label)
 const center=Math.round(e.t/.03)
 const pinned=pins.find(p=>p.start<=e.t&&e.t<p.end)
 const wide=[],locks=[],counts=new Map()
 // Pool short chord passages so the decay of one picked string
 // does not cause a different inversion on the next attack.
 const pool=pcs&&chord.end-chord.start<=5.5
 const start=Math.max(0,pool?Math.round(chord.start/.03):center-50)
 const end=Math.min(rows.length,pool?Math.ceil(chord.end/.03):center+51)
 for(let i=start;i<end;i++){
  const d=rows[i]
  if(d[12]!=null&&Math.abs(i-center)<=50)wide.push(d[12])
  if(['seen','review'].includes(d[11])&&d[4]!=null)locks.push(d[4])
  if(!pcs||i*.03<chord.start||i*.03>=chord.end)continue
  for(const [m] of d[14]||[]){
   if(pcs.includes(m%12))counts.set(m,(counts.get(m)||0)+1)
  }
 }
 const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)]
 const near=pinned?.fret??rows[center]?.[15]?.index??(e.anchor?.hold?e.anchor.fret:null)??(wide.length>=3?median(wide):locks.length>=3?median(locks):e.priorFret??e.anchor?.fret??null)
 const tones=[...counts].filter(([,n])=>n>=5).sort((a,b)=>b[1]-a[1]).slice(0,7)
 if(new Set(tones.map(([m])=>m%12)).size<3)return {near}
 // Score every compact inversion on adjacent strings. Do not insert its
 // notes into the tab. A ringing string only votes for a hand position.
 const options=[]
 const forms=chordForms(chord.label)
 for(const n of [3,4])for(const set of combinations(tones,n)){
  if(new Set(set.map(([m])=>m%12)).size<3)continue
  for(const g of grips(set.map(([m])=>m),1,22)){
   const ss=g.placed.map(p=>p.s)
   if(Math.max(...ss)-Math.min(...ss)!==n-1)continue
   const fs=g.placed.map(p=>p.f),lo=Math.min(...fs),hi=Math.max(...fs)
   const strength=set.reduce((v,[,count])=>v+Math.min(1,count/18)+.7*count/(end-start),0)
   const barre=n-new Set(fs).size
   let score=strength+.22*barre-.14*(hi-lo)
   // In the full mix, bass and keys often double the root below the lead.
   if(rows[center]?.[13]!=='stem')score-=.42*Math.max(0,Math.min(...ss)-1)
   if(near!=null)score-=.36*Math.max(0,Math.abs(lo-near)-2)
   if(scale&&pcs.every(pc=>scale.pcs.includes(pc)))score+=.15
   const match=forms.find(f=>g.placed.filter(p=>f.placed.some(q=>p.s===q.s&&p.f===q.f)).length>=3)
   if(match)score+=.38
   options.push({lo,hi,score,placed:g.placed,form:match?.form})
  }
 }
 const best=options.sort((a,b)=>b.score-a.score)[0]
 if(!best||best.score<1.65)return {near}
 return {near,best,label:chord.label}
}

// Transpose familiar open major and minor forms. A partial shape is
// a prior for candidate scoring, never an instruction to sound a string.
const shapes=[
 ['C',0,[0,1,0,2,3,null]],['A',9,[0,2,2,2,0,null]],['G',7,[3,0,0,0,2,3]],
 ['E',4,[0,0,1,2,2,0]],['D',2,[2,3,2,0,null,null]],
 ['Am',9,[0,1,2,2,0,null]],['Em',4,[0,0,0,2,2,0]],['Dm',2,[1,3,2,0,null,null]]
]
export function chordForms(label){
 const pcs=dictionary.get(label)
 if(!pcs)return []
 const minor=(pcs[1]-pcs[0]+12)%12===3
 const result=[]
 for(const [form,root,pattern] of shapes){
  if(minor!==form.endsWith('m'))continue
  for(let base=(pcs[0]-root+12)%12;base<=22;base+=12){
   const placed=[]
   pattern.forEach((offset,s)=>{
    if(offset!=null&&base+offset<=22)placed.push({s,f:base+offset,m:open[s]+base+offset})
   })
   if(placed.length>=3)result.push({form,placed})
  }
 }
 return result
}

// Re-register a short slide as a unit. Both endpoints must fit the
// same string, the measured hand area and the sounding chord.
export function slideRegister(slide,a,b,rows,chord){
 if(!a||!b||a.fixed||b.fixed||a.lo||b.lo||!a.anchor||!b.anchor||
    a.anchor.age>2||b.anchor.age>2||Math.abs(a.anchor.fret-b.anchor.fret)>2)return false
 const pcs=dictionary.get(chord)
 if(!pcs||![a,b].every(e=>pcs.includes(e.m%12)&&e.m>64+e.anchor.fret+5))return false
 if(!open.some(o=>[a,b].every(e=>{
  const f=e.m-12-o
  return f>0&&f>=e.anchor.fret-1&&f<=e.anchor.fret+4
 })))return false
 const evidence=rows.slice(Math.max(0,Math.round(slide.t/.03)-6),Math.round(slide.end/.03)+6)
 if(![a,b].every(e=>evidence.filter(r=>r[14]?.some(p=>p[0]===e.m-12)).length>=2))return false
 for(const e of [a,b]){e.originalMidi=e.m;e.m-=12}
 return true
}

// Select a playable backing grip for display only. Never add its notes
// to the transcription. Avoid guessing an inversion from a lone pitch.
export function mapGrip(seq,i,chordAt){
 const e=seq[i],lo=e.window??e.lo
 if(!lo||!e.f||e.f<lo||e.f>lo+3)return null
 const chord=chordAt(e.t),label=chord?.label
 if(!label)return null
 const local=seq.slice(Math.max(0,i-5),i+6).filter(n=>n.t>=chord.start&&n.t<chord.end&&
  Math.abs(e.t-n.t)<1.8&&n.f>=lo&&n.f<=lo+3)
 const played=local.flatMap(n=>[n,...n.extra])
 const grip=e.context?.best
 const options=chordForms(label).filter(g=>g.placed.every(p=>p.f>=lo&&p.f<=lo+3))
 if(grip&&grip.lo>=lo&&grip.hi<=lo+3)options.push(grip)
 let best=null,score=0
 for(const g of options){
  const matches=notes=>g.placed.filter(p=>notes.some(n=>n.f===p.f&&n.s===p.s)).length
  const heard=matches(played),pooled=matches(grip?.placed||[])
  if(heard<2&&pooled<3)continue
  const value=heard+pooled*.55+(g.form? .15:0)
  if(value>score){score=value;best={label,form:g.form,placed:g.placed,lo}}
 }
 return best
}

// A picked chord can ring across successive attacks. Prefer a compact
// inversion on separate strings if a neighbouring shape supports it.
export function ringingGrip(seq,i){
 const part=seq.slice(i,i+3),a=part[0],label=a.context?.label
 if(!label||part.length!==3||part[2].t-a.t>1.65||
    part.some(e=>e.context?.label!==label||e.fixed||e.moving||e.lo||e.wideIndex!=null)||
    !part.every(e=>dictionary.get(label)?.includes(e.m%12))||
    new Set(part.map(e=>e.m)).size!==3)return
 const grip=a.context.best.placed
 return grips(part.map(e=>e.m),1,22).find(g=>g.placed.slice(1).every(p=>
  grip.some(q=>q.f===p.f&&q.s===p.s))&&g.placed[0].s===g.placed[1].s+1)
}

// A solitary jump and immediate return is weak evidence of a shift.
// Retain the higher octave unless the lower tone was also measured.
export function bridgePitch(a,e,b,rows){
 if(!a?.f||!b?.f||!e.f||e.fixed||e.moving||e.lo||e.originalMidi||e.shape||
    e.wideIndex!=null||a.moving||b.moving||e.t-a.end>.32||b.t-e.end>.32||
    Math.abs(a.f-b.f)>3||e.f-Math.max(a.f,b.f)<5)return
 const near=f=>f>0&&f<=22&&Math.max(a.f,b.f,f)-Math.min(a.f,b.f,f)<=3
 if(open.some(o=>near(e.m-o)))return
 const frames=rows.slice(Math.round(e.t/.03),Math.round(e.end/.03))
 const lower=frames.filter(d=>d[14]?.some(p=>p[0]===e.m-12))
 if(lower.length<Math.max(2,.3*frames.length))return
 return open.map((o,s)=>({s,f:e.m-12-o})).filter(p=>near(p.f))
  .sort((x,y)=>Math.abs(x.s-a.s)+Math.abs(x.s-b.s)-Math.abs(y.s-a.s)-Math.abs(y.s-b.s))[0]
}

// Look below the lead filter only during a rest. A thumb over the edge
// alone is common and cannot identify a pluck.
export function thumbBass(ms,rows){
 const hits=new Map()
 for(let i=0;i<ms.length;i++){
  const peak=rows[i][14]?.[0]
  if(ms[i]||!peak||peak[0]<41||peak[0]>55||peak[1]<300)continue
  const [m,level]=peak,f=m-40
  if(rows.slice(Math.max(0,i-4),i).some(r=>r[14]?.some(p=>p[0]===m&&p[1]>level*.32)))continue
  let j=i,partials=0
  while(j<ms.length&&!ms[j]&&j-i<24){
   const r=rows[j],p=r[14]?.[0]
   if(p?.[0]!==m||p[1]<level*.09||(!r[6]&&r[4]!=null&&(f<r[4]||f>r[5])))break
   if(p[2])partials++
   j++
  }
  if(j-i<5||partials<3)continue
  const support=rows.slice(Math.max(0,i-5),Math.min(i+16,j+5)).filter(r=>{
   const b=r[15]
   if(!b?.maple||b.heldGrid||b.thumb==null||f<b.index||f>b.index+3)return false
   const right=b.wires[f-2]??b.nut,left=b.wires[f-1]
   return Math.abs(b.thumb-(right+left)/2)<1.65*(right-left)
  })
  if(support.length<3)continue
  const lo=support[0][15].index
  for(let k=i;k<j;k++){ms[k]=m;hits.set(k,lo)}
  i=j-1
 }
 return hits
}
