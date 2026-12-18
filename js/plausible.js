// Checks every board map must pass before it is shown or used as a
// reference, whichever detector or tracker produced it. A grid that runs
// on over the body, the pickups, the headstock or the wall fails.
import {overlayPoint,numberedBoard} from './board.js'

// Fret numbers above 24 cannot exist.
export function possibleFrets(b){
 if(!numberedBoard(b))return true
 const top=b.anchor!=null?11+b.wires.length-1-b.anchor:b.wires.length
 return top<=24
}

// Do the wires of a map sit on real wires? Compare the cross-neck ridge
// strength on each wire with the strength half way between wires. Hands
// and glare hide some wires; a misplaced grid shows no difference at all.
export function wireSupport(b,px,flip=0){
 const flat={...b,flip:0},wires=[...b.wires].sort((a,c)=>c-a)
 const lum=(u,v)=>{u=Math.round(u);v=Math.round(v);if(u<1||u>598||v<0||v>449)return NaN;const i=4*(600*v+(flip?599-u:u));return px[i]+2*px[i+1]+px[i+2]}
 // Ridge across the neck at board x, averaged over the middle of the board.
 const ridge=x=>{
  let s=0,n=0
  for(const f of [.2,.3,.4,.5,.6,.7,.8]){
   const [u,v]=overlayPoint(flat,x,b.width*f)
   const c=lum(u,v),l=lum(u-2,v),r=lum(u+2,v)
   if(c===c&&l===l&&r===r){s+=Math.abs(2*c-l-r);n++}
  }
  return n>=4?s/n:NaN
 }
 let on=0,off=0,n=0,wins=0
 for(let k=0;k+1<wires.length;k++){
  const a=Math.max(ridge(wires[k]-1),ridge(wires[k]),ridge(wires[k]+1)),m=ridge((wires[k]+wires[k+1])/2)
  if(a!==a||m!==m)continue
  n++;on+=a;off+=m;if(a>m*1.3)wins++
 }
 return n?{wins:wins/n,ratio:on/Math.max(1,off),n}:null
}

// Most wires seen, or wires clearly stronger than the gaps between them.
export function supported(b,px,flip=0){
 if(!b?.wires?.length||b.outline)return true
 if(!possibleFrets(b))return false
 if(b.wires.length<4)return true
 const s=wireSupport(b,px,flip)
 return !s||s.n<3||s.wins>=.6||s.ratio>=1.6
}
