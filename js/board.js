// Board coordinates are canonical (nut on the right). All samples in a
// consensus window must belong to one contiguous shot, excluding fades.
const median=a=>a.sort((x,y)=>x-y)[a.length>>1]
const mix=(a,b,t)=>a+(b-a)*t
function compatible(a,b){
 return a&&b&&a.perspective===b.perspective&&Math.abs(a.m-b.m)<.105&&
  Math.abs(a.width-b.width)<10&&Math.abs(a.nut-b.nut)<30&&
  Math.abs(a.heel-b.heel)<24&&Math.abs((a.c-b.c)+350*(a.m-b.m))<22
}
function between(a,b,t){
 const w={...a,heldGrid:true}
 for(const key of ['m','c','width','heel','nut','lean'])w[key]=mix(a[key],b[key],t)
 w.tip=w.nut
 w.wires=a.wires.slice(0,b.wires.length).map((x,i)=>mix(x,b.wires[i],t))
 return w
}
export function boardTrack(raw,shots,mixed){
 const boards=raw.map(()=>null)
 for(let i=0;i<raw.length;i++){
  if(mixed.has(i))continue
  const group=[]
  for(const sign of [-1,1])for(let step=1;step<=6;step++){
   const j=i+sign*step
   if(j<0||j>=raw.length||shots[j]!==shots[i]||mixed.has(j))break
   if(raw[j])group.push(raw[j])
  }
  const a=raw[i],near=group.filter(b=>compatible(a,b))
  if(!a||near.length<2)continue
  // Retain the current pose. Stabilise the dimensionless wire spacing
  // against the other views to avoid camera motion smearing the grid.
  const peers=[a,...near]
  const wires=a.wires.map((x,k)=>{
   const ratios=peers.filter(b=>b.wires[k]!=null).map(b=>(b.nut-b.wires[k])/(b.nut-b.heel))
   return mix(x,a.nut-median(ratios)*(a.nut-a.heel),.75)
  })
  boards[i]={...a,wires,support:peers.length}
 }
 // Only interpolate short gaps that have compatible evidence on both sides.
 for(let i=0;i<boards.length;){
  if(boards[i]){i++;continue}
  let j=i+1
  while(j<boards.length&&!boards[j])j++
  if(i&&j-i<=5&&shots[i-1]===shots[j]&&compatible(boards[i-1],boards[j])&&
     !boards.slice(i,j).some((_,k)=>mixed.has(i+k)||shots[i+k]!==shots[j])){
   for(let k=i;k<j;k++)boards[k]=between(boards[i-1],boards[j],(k-i+1)/(j-i+1))
  }
  i=j
 }
 return boards
}

// Only this pass sees fingers. Project colour samples along the fret
// wires, separating the thumb above the bass edge from treble-side contact.
export function handOnBoard(px,flip,board){
 const {heel,nut,width,m,c,lean,wires}=board
 const skin=(x,h)=>{
  const u=Math.round(x+lean*h),y=Math.round(u*m+c-width/2+h)
  if(u<0||u>=600||y<0||y>=450)return false
  const i=4*(600*y+(flip?599-u:u)),r=px[i],g=px[i+1],b=px[i+2]
  return r>72&&r>g*1.22&&b>g*.67&&b>37
 }
 const profile=[]
 for(let x=Math.round(heel)+4;x<nut-2;x++){
  let thumb=0,fingers=0,palm=0
  for(let h=3;h<=width*.56;h+=2){
   if(skin(x,-h))thumb++
   if(skin(x,width+h))palm++
   if(skin(x,width*.94-h))fingers++
  }
  profile.push({x,thumb,fingers,palm})
 }
 const radius=Math.round(width*.56)
 let peak=0,center
 for(const p of profile){
  let t=0,f=0,b=0
  for(const q of profile)if(Math.abs(q.x-p.x)<=radius){
   t+=q.thumb;f+=q.fingers;b+=q.palm
  }
  const score=f+Math.min(b,f*2)+Math.min(t,f)
  if(b>width*.55&&f>width*.48&&score>peak){peak=score;center=p.x}
 }
 if(!center)return null
 const area=profile.filter(p=>Math.abs(p.x-center)<width*1.45)
 function quantile(key,q){
  const total=area.reduce((n,p)=>n+p[key],0)
  if(total<width*.45)return null
  let target=total*q
  return area.find(p=>(target-=p[key])<=0)?.x
 }
 const thumb=quantile('thumb',.5),edge=quantile('fingers',.90)
 if(edge==null)return null
 const contact=quantile('fingers',.5)
 const hand=contact+lean*width*.5
 const boundary=thumb!=null&&Math.abs(thumb-edge)<width*1.15?mix(edge,thumb,.38):edge
 // A fingertip can sit on the body side of the wire in projection.
 // Allow a small margin measured in local fret widths, not pixels.
 const slot=wires.findIndex((x,i)=>x<=boundary+.18*((wires[i-1]??nut)-x))
 if(slot<0)return null
 const index=Math.max(1,Math.min(19,slot+1))
 return {...board,hand,index,thumb,edge}
}

// Keep only repeated instrument detections when a hand cannot be located.
// Partial or distant necks must never acquire synthetic fret numbers.
export function instrumentOnly(classic,other,shots,mixed,wire){
 return other.map((observation,i)=>{
  if(mixed.has(i))return null
  const adjacent=[]
  for(let j=i-2;j<=i+2;j++)if(j!==i&&shots[i]===shots[j]&&!mixed.has(j))adjacent.push(j)
  const a=classic[i]
  if(a?.fit>=220&&a.score>=6&&a.D>=7&&adjacent.filter(j=>{
   const b=classic[j]
   return b?.fit>=220&&Math.abs(a.F-b.F)<18&&Math.abs(a.D-b.D)<1.4&&Math.abs(a.S-b.S)<.1&&Math.abs(a.Y-b.Y)<18
  }).length>=2){
   const {F,D,K,Y,S,nut}=a
   const width=4.35*D*(1-S*K)
   if(width>0){
    const x=f=>wire(F,D,nut,22-f)-19*K
    return {heel:x(22),nut:x(0),width,lean:K/(1-S*K),m:S,c:Y-300*S+19*S*K+width/2,
     wires:Array.from({length:22},(_,k)=>x(k+1)),partial:!nut}
   }
  }
  for(const key of ['nut','angle','outline']){
   const b=observation[key]
   if(!b)continue
   if(adjacent.filter(j=>compatible(b,other[j][key])).length>=2)
    return {...b,partial:true}
  }
  return null
 })
}
