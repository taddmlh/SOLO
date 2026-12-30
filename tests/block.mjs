import assert from 'node:assert/strict'
import {octaveBlock,blockHand,alignedPitch} from '../js/block.js'
function fixture(flip=false,metal=true){
 const out=new Uint8Array(600*450*4)
 const wire=Array.from({length:23},(_,i)=>{
  const z=(1-2**((11-i)/12))/(1-2**(-1/12))
  return 260-16*z/(1+.018*z)
 })
 for(let x=135;x<599;x++)for(let y=268;y<385;y++){
  const h=y-Math.round(300+.1*(x-260)),u=x+.4*(h-16)
  let rgb=[18,12,10]
  if(h>=0&&h<=31){
   if(u>260&&u<wire[10])rgb=[155,104,56]
   if(metal&&wire.some(w=>Math.abs(u-w)<1))rgb=[150,135,128]
   if(h===3||h===9)rgb=[208,189,179]
  }
  if(h>17&&h<45&&u>380&&u<430)rgb=[190,129,118]
  out.set(rgb,4*(600*y+(flip?599-x:x)))
 }
 return out
}
for(const flip of [false,true]){
 const px=fixture(flip),b=octaveBlock(px,flip)
 assert.ok(b&&Math.abs(b.wires[11]-260)<3)
 assert.ok(Math.abs(b.m-.1)<.015)
 const h=blockHand(b,px,flip)
 assert.ok(h.hand>=380&&h.hand<=430)
 assert.ok(h.index>=3&&h.index<=6)
}
assert.equal(octaveBlock(fixture(false,false)),null)
assert.equal(octaveBlock(new Uint8Array(600*450*4)),null)
const frames=Array.from({length:8},()=>[880,1,[],[],[[880,10],[440,7]]])
const rows=frames.map(()=>Object.assign([],{4:5,5:8,17:{block:true}}))
rows[0][17]=null
frames[7][4]=[[880,10]]
alignedPitch(frames,rows,[64,59,55,50,45,40],0,140)
assert.deepEqual(frames.map(f=>f[0]),[880,440,440,440,440,440,440,880])
import {steadyBlocks} from '../js/block.js'
const indices=[4,4,4,5,4,4,4,4,4,2,2,2,2,2,2,2]
const stable=steadyBlocks(indices.map(index=>({block:true,index})),indices.map((_,i)=>i/60),indices.map(()=>0))
assert.equal(stable[3].index,4)
assert.equal(stable[3].rawIndex,5)
assert.equal(stable.at(-1).index,2)
import {fixedGraphics} from '../js/block.js'
const caption=new Uint8ClampedArray(600*450*4)
caption.fill(240,40000,40200)
const mask=await fixedGraphics(Array.from({length:30},(_,i)=>i),()=>caption)
assert.equal(mask(caption)[40000],32)
assert.equal(caption[40000],240)
assert.equal(mask(caption)[50000],0)
assert.equal(await fixedGraphics([0],()=>caption),null)
