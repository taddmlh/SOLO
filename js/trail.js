// Reconstruct from media time so pausing, seeking and looping need no history.
export function noteTrail(events,index,t){
 const fade=.95, links=[]
 let i=index<0?events.length:index
 if(events[i]?.t<=t)i++
 while(i<events.length&&!events[i].m)i++
 // Include just one upcoming attack. The travelling tip lands on its onset.
 let target=events[i]
 while(i>0){
  const source=events[--i]
  if(!source.m)continue
  if(target){
   const age=Math.max(0,t-target.end)
   if(age>=fade)break
   const interval=target.t-source.t
   if(interval>0&&target.t-source.end<=.55&&source.s>=0&&target.s>=0){
    const travel=Math.min(.20,interval*.7)
    const p=Math.min(1,1+(t-target.t)/travel)
    if(p>0)links.push({source,target,progress:p*p*(3-2*p),alpha:(1-age/fade)**2})
   }
  }
  target=source
 }
 return links.reverse()
}
