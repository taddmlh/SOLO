// A wide view can guide the next phrase but never supplies finger contact.
// Assign the previous and next observations in two linear passes.
export function anchorTrack(rows){
 const result=Array(rows.length),seen=[]
 for(let i=0;i<rows.length;i++){
  const d=rows[i],close=['seen','review','nut'].includes(d[11])
  const fret=close?d[4]:d[15]?.index
  if(fret!=null)seen[i]={i,fret,close}
 }
 let left,right
 for(let i=0;i<rows.length;i++){left=seen[i]??left;result[i]=left}
 for(let i=rows.length-1;i>=0;i--){
  right=seen[i]??right
  const a=result[i],b=right
  const best=[a,b].filter(Boolean).sort((x,y)=>Math.abs(i-x.i)/(x.close?2:1)-Math.abs(i-y.i)/(y.close?2:1))[0]
  const agrees=a&&b&&Math.abs(a.fret-b.fret)<=2
  const age=best?Math.abs(i-best.i)*.03:Infinity
  const gap=a&&b&&b.i>a.i
  // Use the same position throughout a bracketed gap. Changes of
  // position are resolved by the sequence planner, never interpolated.
  const hold=gap&&agrees
  const fret=hold?(a.close||!b.close?a.fret:b.fret):best?.fret
  result[i]=best&&(hold||age<=(best.close?8:5))?
   {fret,age,hold,weight:hold?Math.max(.35,1-age/30):1/(1+age*.33)}:null
 }
 return result
}

// Require the surrounding attacks to establish a pulse independently
// of the three attacks being tested. Straight eighths alone are ambiguous.
export function triplets(seq){
 for(const e of seq)e.triplet=null
 for(let i=0;i+2<seq.length;i++){
  const [a,b,c,d]=seq.slice(i,i+4)
  const step=(c.t-a.t)/2,beat=3*step
  if(beat<.32||beat>.95||Math.abs(b.t-a.t-step)>.032)continue
  if([a,b,c].some(e=>e.end-e.t<.055||e.ornament))continue
  const boundary=d?.t??c.end
  if(Math.abs(boundary-a.t-beat)>.062&&Math.abs(c.end-a.t-beat)>.045)continue
  let on=0,off=0,halves=0,thirds=0
  const hits=new Set()
  for(const e of seq.slice(Math.max(0,i-22),i+24)){
   const phase=(e.t-a.t)/beat
   if(phase>-.1&&phase<.9||Math.abs(phase)>7.1)continue
   const delta=Math.abs(phase-Math.round(phase))
   if(delta<.1){hits.add(Math.round(phase));on++}
   else if(Math.abs(delta-.5)<.085)halves++
   else if(Math.abs(delta-1/3)<.085)thirds++
   else off++
  }
  if(hits.size<3||off>on||(!halves&&thirds>=on)||(!halves&&hits.size<4))continue
  const group=[a,b,c]
  group.forEach((e,j)=>{e.triplet={slot:j,group}})
  i+=2
 }
}

export function markPhrases(seq,expressive){
 for(const e of seq){
  e.ornament=expressive(e)
  e.arp=null
 }
 // Extend a confirmed triad through repeated chord tones (e.g. a
 // descending return) only if the same physical voicing can be held.
 for(let i=0;i<seq.length;i++){
  const e=seq[i]
  if(!e.phrase||e.phrase.slot!==0||!e.shape||e.arp)continue
  const {group,label}=e.phrase
  if(group.some(n=>!n.shape||n.ornament||n.arp))continue
  const notes=group.slice()
  for(let j=i+3;j<seq.length;j++){
   const n=seq[j]
   if(n.t-notes.at(-1).end>.25||n.t-notes.at(-1).t>.72||n.ornament||n.extra.length||
     n.phrase&&n.phrase.label!==label||!group.some(m=>m.s===n.s&&m.f===n.f))break
   notes.push(n)
  }
  for(const n of notes)n.arp={label,notes}
 }
 // A picked inversion may double one chord tone and omit the root.
 // Only call it partial when the same measured grip supports all attacks.
 for(let i=0;i+2<seq.length;i++){
  const group=seq.slice(i,i+3),a=group[0],grip=a.context?.best
  if(!grip||group[2].t-a.t>1.65||new Set(group.map(e=>e.s)).size<3)continue
  if(group.some((e,j)=>e.arp||e.ornament||e.fixed||e.context?.label!==a.context.label||
   j<2&&e.extra.length||j&&e.t-group[j-1].end>.22||
   !grip.placed.some(p=>p.s===e.s&&p.f===e.f)))continue
  const label=a.context.label+(new Set(group.map(e=>e.m%12)).size<3?' partial':'')
  for(const n of group)n.arp={label,notes:group}
 }
 triplets(seq)
}
