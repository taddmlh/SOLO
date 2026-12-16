import assert from 'node:assert/strict'
import {angled,upperLines,recoverRun} from '../js/angled.js'
function maple(flip,wires){
 const px=new Uint8Array(600*450*4)
 for(let x=240;x<575;x++)for(let h=-35;h<=70;h++){
  const y=Math.round(230-.22*(x-300)+h)
  const u=x-.85*h
  const thumb=Math.abs(x-465)<15
  if(!thumb&&(h<0||h>38))continue
  const dark=wires&&Math.abs(u-250-Math.round((u-250)/16)*16)<1.6
  px.set(dark?[80,38,24,255]:[158,94,65,255],(y*600+(flip?599-x:x))*4)
 }
 return px
}
for(const flip of [0,1]){
 const w=angled(maple(flip,true),flip)
 assert.ok(w&&w.wires.length>8&&Math.abs(w.hand-465)<18)
 assert.equal(angled(maple(flip,false),flip),null)
}
const rows=Array.from({length:18},(_,i)=>{
 const hz=[392,370,330][Math.floor(i/6)]
 return Object.assign([],{15:{angled:true,index:5},16:upperLines([[hz,3],[hz*2,1]],0)})
})
for(const pitch of [0,57,69]){
 const ms=rows.map(()=>pitch)
 recoverRun(ms,rows)
 assert.deepEqual([ms[2],ms[8],ms[14]],pitch===69?[69,69,69]:[67,66,64])
}
assert.equal(recoverRun(Array(6).fill(0),rows.slice(0,6)).size,0)
assert.equal(recoverRun(Array(18).fill(0),rows.map(()=>[])).size,0)
console.log('Angled fret detection and treble recovery passed')
