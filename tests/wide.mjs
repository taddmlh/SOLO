import assert from 'node:assert/strict'
import {wideNeck,stableNecks,constrainWide} from '../js/wide.js'
const frame=(slope,flip,hand=true)=>{
 const a=new Uint8Array(600*450*4)
 for(let x=290;x<530;x++){
  const y=Math.round(250+slope*(x-410))
  const r=hand&&Math.abs(x-427)<10?13:6
  for(let h=y-r;h<=y+r;h++)a.set([153,87,42,255],4*(600*h+(flip?599-x:x)))
 }
 return a
}
for(const flip of [0,1])for(const m of [-.62,-.22,.14]){
 const w=wideNeck(frame(m,flip),flip)
 assert.ok(w&&Math.abs(w.hand-427)<10)
 assert.ok(w.index<=5)
 assert.equal(wideNeck(frame(m,flip,false),flip),null)
}
const w=wideNeck(frame(-.3,0),0)
const raw=Array(7).fill(w),shots=Array(7).fill(1)
assert.ok(stableNecks(raw,shots,new Set())[3])
assert.equal(stableNecks(raw,shots,new Set([3]))[3],null)
assert.equal(stableNecks(raw,[0,0,1,1,1,2,2],new Set())[3],null)
const rows=raw.map(()=>Object.assign([],{14:[[67,100,true]],15:w}))
const ms=[67,67,79,79,79,85,85]
constrainWide(ms,rows,[64,59,55,50,45,40])
assert.deepEqual(ms,[67,67,67,67,67,0,0])
console.log('Angled and mirrored necks, missing hand, cuts, fades and pitch constraints passed')
import {bridgeHints} from '../js/wide.js'
assert.equal(bridgeHints([w,null,w],[0,0,0],new Set())[1],w.index)
assert.equal(bridgeHints([w,null,w],[0,1,1],new Set())[1],null)
assert.equal(bridgeHints([w,null,w],[0,0,0],new Set([1]))[1],null)
import {roughHints} from '../js/wide.js'
const gap=[null,null,null]
assert.equal(roughHints([w,null,w],gap,[0,0,0],new Set())[1],w.index)
assert.equal(roughHints([w,null,w],gap,[0,1,1],new Set())[1],null)
assert.equal(roughHints([w,null,w],gap,[0,0,0],new Set([1]))[1],null)

// A narrow warm patch near the nut competes with a wrist below the neck.
// The wrist is connected to a diagonally moving forearm against a light shirt.
for(const flip of [0,1]){
 const sequence=[]
 for(let step=0;step<7;step++){
  const px=frame(-.6,flip)
  const actual=350+2*step
  for(let x=300;x<440;x++)for(let d=14;d<70;d++){
   const y=Math.round(250-.6*(x-410))+d
   const forearm=Math.abs(x-actual-.45*(d-13))<15
   px.set(forearm?[27,22,23,255]:[222,193,201,255],4*(y*600+(flip?599-x:x)))
  }
  const neck=wideNeck(px,flip)
  assert.ok(neck?.arm&&Math.abs(neck.hand-actual)<8)
  sequence.push(neck)
 }
 const track=stableNecks(sequence,shots,new Set())
 assert.ok(track.every(q=>q?.arm&&q.hand<390))
 assert.ok(track[6].hand>track[0].hand)
}
console.log('Moving wrist beats a false near-nut highlight in both orientations')

import {followWrist,calibrateMotion} from '../js/wide.js'
const zoom=Array.from({length:6},(_,i)=>({...w,arm:{x:427},index:i<4?8:2,width:i<4?12:18}))
assert.equal(calibrateMotion(zoom,shots,new Set())[5].index,8)
assert.equal(calibrateMotion(zoom,[0,0,0,0,1,1],new Set())[5].index,2)
assert.equal(calibrateMotion(zoom,shots,new Set([4]))[5].index,2)
zoom[4].travel=1.6
assert.equal(calibrateMotion(zoom,shots,new Set())[4].index,6)
for(const flip of [0,1]){
 const a=frame(-.3,flip), b=new Uint8Array(a.length)
 const raw=wideNeck(a,flip)
 const wrist={...raw,arm:{x:raw.hand,slope:0}}
 for(let y=0;y<450;y++)for(let x=0;x<594;x++){
  const from=(600*y+(flip?599-x:x))*4
  b.set(a.subarray(from,from+4),from+(flip?-24:24))
 }
 const moved=followWrist(a,b,wrist,null,flip)
 assert.ok(moved&&Math.abs(moved.hand-wrist.hand-6)<=2)
 assert.equal(moved.index,wrist.index)
 assert.equal(followWrist(a,new Uint8Array(a.length),wrist,null,flip),null)
}
console.log('Motion, zoom, shift and lost wrist checks passed')
